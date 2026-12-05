// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// sendInterval is how often one person's Trakt is sent anything: Trakt takes a write a second
// from each person (trakt-support-2026-12-02.md, rate limits).
const sendInterval = time.Second

// sendsPerTick bounds how many scrobbles a tick sends, everyone's together, so a household's
// backlog after an outage drains over ticks and never holds the tick for long.
const sendsPerTick = 8

// queuedPerPerson bounds the starts and pauses held for one person: more than that within a
// second or two is someone seeking about, and the newest are dropped.
const queuedPerPerson = 16

// eventsPerRead and watchedPerRead bound each tick's reads of the play log and the watched marks.
const (
	eventsPerRead  = 256
	watchedPerRead = 256
)

// firstBackoff and longestBackoff bound how long a person's Trakt is left after a failed send:
// the wait doubles from the first to the longest, and a send that works ends it.
const (
	firstBackoff   = time.Minute
	longestBackoff = time.Hour
)

// stopProgressLeast is the least progress a stop is sent with: a title is sent a stop once it became
// watched here, whatever Orpheum's own point was (D615 §3), with the person's real progress in it,
// and Trakt counts a stop of 80 or more a play (the owner, 2026-12-04: "give the real progress (at
// least 80)").
const stopProgressLeast = 80.0

// pauseProgressLeast is the least progress a pause is sent with: Trakt ignores one under 1 % with a
// 422, so none is sent, and Trakt's own watching status of the start runs out by itself.
const pauseProgressLeast = 1.0

// sending is what is still to send of what was played: the play log read so far, the starts and
// pauses not yet sent, and when each person's Trakt may next be sent anything. Only the watched
// marks outlast a restart (trakt_sent); a start or a pause is sent once, as it happens, or not at
// all.
type sending struct {
	hasCursor    bool
	afterEventID int64
	queued       map[int64][]scrobble
	nextAt       map[int64]time.Time
	backoff      map[int64]time.Duration
}

func newSending() *sending {
	return &sending{queued: map[int64][]scrobble{}, nextAt: map[int64]time.Time{}, backoff: map[int64]time.Duration{}}
}

// scrobble is one start or pause still to send.
type scrobble struct {
	action   ScrobbleAction
	titleID  int64
	title    Title
	progress float64
}

// passOver forgets what was played while Trakt is off, and marks every watched mark still to send
// as passed over: turned back on, Trakt is sent only what happens from then (plans/trakt.md, the
// owner's answer 1).
func (links *Links) passOver(ctx context.Context) {
	links.sending.hasCursor = false
	clear(links.sending.queued)
	clear(links.importing.reads)
	rows, err := links.database.Read().ListTraktWatchedToSend(ctx, watchedPerRead)
	if err != nil {
		links.logger.ErrorContext(ctx, "the watched marks to pass over cannot be read",
			slogx.EventKey, "traktPassOverReadFailed", "err", err)
		return
	}
	if len(rows) == 0 {
		return
	}
	err = links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		for _, row := range rows {
			if keepErr := keepSent(ctx, queries, row); keepErr != nil {
				return keepErr
			}
		}
		return nil
	})
	if err != nil {
		links.logger.ErrorContext(ctx, "the watched marks to pass over cannot be kept",
			slogx.EventKey, "traktPassOverFailed", "err", err)
	}
}

// scrobbleDue reads what was played since the last tick into each person's starts and pauses, and
// sends each person whose Trakt is due its next: a start or a pause first, else a stop for the
// oldest title that became watched by playing since they linked (D615 §3).
func (links *Links) scrobbleDue(ctx context.Context) {
	links.readPlays(ctx)
	stops, err := links.database.Read().ListTraktWatchedToSend(ctx, watchedPerRead)
	if err != nil {
		links.logger.ErrorContext(ctx, "the watched marks to send Trakt cannot be read",
			slogx.EventKey, "traktWatchedReadFailed", "err", err)
		stops = nil
	}
	stopOf := map[int64]sqlcgen.ListTraktWatchedToSendRow{}
	for _, row := range stops {
		if _, has := stopOf[row.UserID]; !has {
			stopOf[row.UserID] = row
		}
	}
	people := make([]int64, 0, len(stopOf)+len(links.sending.queued))
	for userID := range stopOf {
		people = append(people, userID)
	}
	for userID := range links.sending.queued {
		people = append(people, userID)
	}
	slices.Sort(people)
	people = slices.Compact(people)
	now := links.clock.Now()
	sent := 0
	for _, userID := range people {
		if sent >= sendsPerTick || links.problem() != ProblemNone {
			return
		}
		if now.Before(links.sending.nextAt[userID]) {
			continue
		}
		stop, hasStop := stopOf[userID]
		if links.sendNext(ctx, userID, stop, hasStop) {
			sent++
		}
	}
}

// readPlays turns the play log's new starts, pauses and ends into each person's scrobbles. The
// first read starts from the log's end, so nothing played before the server started is sent.
func (links *Links) readPlays(ctx context.Context) {
	reader := links.database.Read()
	through, err := reader.GetTraktLastPlayEventID(ctx)
	if err != nil {
		links.logger.ErrorContext(ctx, "the play log cannot be read for Trakt",
			slogx.EventKey, "traktPlaysReadFailed", "err", err)
		return
	}
	if !links.sending.hasCursor {
		links.sending.hasCursor, links.sending.afterEventID = true, through
		return
	}
	events, err := reader.ListTraktPlayEvents(ctx, sqlcgen.ListTraktPlayEventsParams{
		AfterID: links.sending.afterEventID, ThroughID: through, LimitCount: eventsPerRead,
	})
	if err != nil {
		links.logger.ErrorContext(ctx, "the play log cannot be read for Trakt",
			slogx.EventKey, "traktPlaysReadFailed", "err", err)
		return
	}
	if len(events) < eventsPerRead {
		links.sending.afterEventID = through
	}
	now := links.clock.Now()
	for _, event := range events {
		links.sending.afterEventID = max(links.sending.afterEventID, event.ID)
		if links.sending.backoff[event.UserID] > 0 && now.Before(links.sending.nextAt[event.UserID]) {
			continue // Trakt is failing for them: a start or a pause is not held for later
		}
		next, isSent, err := links.scrobbleOf(ctx, event)
		if err != nil {
			links.logger.ErrorContext(ctx, "a play cannot be read for Trakt",
				slogx.EventKey, "traktPlayReadFailed", "userId", event.UserID, "fileId", event.FileID, "err", err)
			continue
		}
		if isSent && len(links.sending.queued[event.UserID]) < queuedPerPerson {
			links.sending.queued[event.UserID] = append(links.sending.queued[event.UserID], next)
		}
	}
}

// scrobbleOf is what event sends: a start for a start, else a pause, for the one film or episode
// its file is, at its position's share of the file's length; a pause under pauseProgressLeast
// sends nothing. A file of several titles, of another
// kind or of unknown length sends nothing. A rewatch is sent as any play: with the play count, its
// finish here is another watch, sent as another stop (the owner, 2026-12-04).
func (links *Links) scrobbleOf(
	ctx context.Context, event sqlcgen.ListTraktPlayEventsRow,
) (scrobble, bool, error) {
	reader := links.database.Read()
	titles, err := reader.ListTraktFileTitles(ctx, event.FileID)
	if err != nil {
		return scrobble{}, false, fmt.Errorf("read file %d's titles: %w", event.FileID, err)
	}
	if len(titles) != 1 || !isSentKind(titles[0].Kind) || titles[0].DurationMs <= 0 {
		return scrobble{}, false, nil
	}
	titleID := titles[0].WorkID
	title, err := links.titleOf(ctx, reader, event.UserID, titleID, titles[0].Kind)
	if err != nil || !title.HasID() {
		return scrobble{}, false, err
	}
	action := ScrobblePause
	if event.Kind == "started" {
		action = ScrobbleStart
	}
	progress := min(max(float64(event.PositionMs)*100/float64(titles[0].DurationMs), 0), 100)
	if action == ScrobblePause && progress < pauseProgressLeast {
		return scrobble{}, false, nil
	}
	return scrobble{action: action, titleID: titleID, title: title, progress: progress}, true, nil
}

// isSentKind is whether a title of kind is sent at all: films and episodes, never an extra or
// another video (plans/trakt.md, the owner's answer 2).
func isSentKind(kind string) bool {
	return kind == kindMovie || kind == kindEpisode
}

// titleOf is a title as Trakt is told it, by the ids it has at TMDB, IMDb and TVDB. One with none
// is not sent, and says so at DEBUG by its id (rule 4).
func (links *Links) titleOf(
	ctx context.Context, reader *sqlcgen.Queries, userID, titleID int64, kind string,
) (Title, error) {
	rows, err := reader.ListTraktTitleIDs(ctx, titleID)
	if err != nil {
		return Title{}, fmt.Errorf("read title %d's ids: %w", titleID, err)
	}
	title := Title{IsEpisode: kind == kindEpisode}
	for _, row := range rows {
		switch row.Provider {
		case "tmdb":
			if id, err := strconv.ParseInt(row.ProviderID, 10, 64); err == nil && id > 0 {
				title.TMDB = id
			}
		case "tvdb":
			if id, err := strconv.ParseInt(row.ProviderID, 10, 64); err == nil && id > 0 {
				title.TVDB = id
			}
		case "imdb":
			if strings.HasPrefix(row.ProviderID, "tt") {
				title.IMDb = row.ProviderID
			}
		}
	}
	if !title.HasID() {
		links.logger.DebugContext(ctx, "a title with no id Trakt accepts is not sent",
			slogx.EventKey, "traktTitleWithoutIDs", "userId", userID, "titleId", titleID)
	}
	return title, nil
}

// sendNext sends a person's next scrobble, a start or a pause before a stop, and is whether it
// sent one. A stop sent, or one for a title Trakt does not know or that has no id, is kept as told
// (trakt_sent). A refused token ends the link until the person links again; any other failure
// leaves their Trakt for a while that doubles, and drops their starts and pauses.
func (links *Links) sendNext(
	ctx context.Context, userID int64, stop sqlcgen.ListTraktWatchedToSendRow, hasStop bool,
) bool {
	queue := links.sending.queued[userID]
	if len(queue) == 0 && !hasStop {
		delete(links.sending.queued, userID)
		return false
	}
	link, err := store.OrNotFound(links.database.Read().GetTraktLink(ctx, userID))
	if err != nil || link.NeedsLinkAgain != 0 || link.ExpiresAt <= links.clock.Now().UnixMilli() {
		// Unlinked, broken, or expired until refreshDue renews it: nothing goes, and no start or
		// pause is held for it.
		delete(links.sending.queued, userID)
		return false
	}
	progress := min(max(stop.Progress, stopProgressLeast), 100)
	next := scrobble{action: ScrobbleStop, titleID: stop.WorkID, progress: progress}
	if len(queue) > 0 {
		next = queue[0]
	} else {
		next.title, err = links.titleOf(ctx, links.database.Read(), userID, stop.WorkID, stop.Kind)
		if err != nil {
			links.logger.ErrorContext(ctx, "a watched title cannot be read for Trakt",
				slogx.EventKey, "traktWatchedReadFailed", "userId", userID, "titleId", stop.WorkID, "err", err)
			return false
		}
		if !next.title.HasID() {
			links.keepStopSent(ctx, stop)
			return false
		}
	}
	access, err := links.sealer.OpenBoundValue(identity(userID, "access"), link.AccessToken)
	if err == nil {
		_, err = links.client.Scrobble(ctx, access, next.action, next.title, next.progress)
	}
	links.afterSend(ctx, userID, next, stop, err)
	return true
}

// afterSend acts on Trakt's answer to a person's scrobble next: the next one a second on, the
// link ended for a refused token, Trakt's own wait for a 429, and a doubling wait for any other
// failure, which drops the person's starts and pauses.
func (links *Links) afterSend(
	ctx context.Context, userID int64, next scrobble, stop sqlcgen.ListTraktWatchedToSendRow, err error,
) {
	queue := links.sending.queued[userID]
	if links.noteAnswer(ctx, err) {
		// Trakt down for everyone: the stop waits in the database, the starts and pauses go.
		delete(links.sending.queued, userID)
		return
	}
	switch {
	case err == nil || errors.Is(err, ErrUnknownTitle) || errors.Is(err, ErrScrobbleIgnored):
		switch {
		case errors.Is(err, ErrUnknownTitle):
			links.logger.DebugContext(ctx, "Trakt knows no title by its ids",
				slogx.EventKey, "traktTitleUnknown", "userId", userID, "titleId", next.titleID)
		case err != nil:
			links.logger.InfoContext(ctx, "Trakt ignored a scrobble; the next is sent as any",
				slogx.EventKey, "traktScrobbleIgnored", "userId", userID, "titleId", next.titleID,
				"action", string(next.action))
		default:
			links.logger.DebugContext(ctx, "Trakt took a scrobble",
				slogx.EventKey, "traktScrobbleSent", "userId", userID, "titleId", next.titleID,
				"action", string(next.action), "progress", int(next.progress))
		}
		links.answered(ctx, userID)
		if len(queue) > 0 {
			links.sending.queued[userID] = queue[1:]
		} else {
			links.keepStopSent(ctx, stop)
		}
	case errors.Is(err, ErrRefused), errors.Is(err, secrets.ErrBoundUnopened):
		delete(links.sending.queued, userID)
		links.markNeedsLinkingAgain(ctx, userID, err)
	default:
		delete(links.sending.queued, userID)
		if wait, isFirst := links.failed(userID, err); isFirst {
			links.logger.WarnContext(ctx, "a scrobble to Trakt failed",
				slogx.EventKey, "traktScrobbleFailed", "userId", userID, "titleId", next.titleID,
				"action", string(next.action), "retryIn", wait.String(), "err", err)
		}
	}
}

// answered ends a person's run of failures at Trakt, said once if there was one; their next
// request a second on.
func (links *Links) answered(ctx context.Context, userID int64) {
	if links.sending.backoff[userID] > 0 {
		links.logger.InfoContext(ctx, "Trakt takes a person's requests again",
			slogx.EventKey, "traktPersonAnswered", "userId", userID)
	}
	delete(links.sending.backoff, userID)
	links.sending.nextAt[userID] = links.clock.Now().Add(sendInterval)
}

// failed leaves a person's Trakt for a wait that doubles to longestBackoff: from sendInterval for a
// 429, and at least its Retry-After; from firstBackoff for any other failure. It is the wait, and
// whether it began a run of failures, the one that is logged.
func (links *Links) failed(userID int64, err error) (time.Duration, bool) {
	last := links.sending.backoff[userID]
	least := firstBackoff
	var limited *outbound.RateLimitedError
	isLimited := errors.As(err, &limited)
	if isLimited {
		least = sendInterval
	}
	wait := min(max(2*last, least), longestBackoff)
	links.sending.backoff[userID] = wait
	if isLimited {
		wait = max(wait, limited.RetryAfter)
	}
	links.sending.nextAt[userID] = links.clock.Now().Add(wait)
	return wait, last == 0
}

// keepStopSent keeps a watched mark as told, so it is not sent again.
func (links *Links) keepStopSent(ctx context.Context, stop sqlcgen.ListTraktWatchedToSendRow) {
	if err := links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return keepSent(ctx, queries, stop)
	}); err != nil {
		links.logger.ErrorContext(ctx, "a stop sent to Trakt cannot be kept",
			slogx.EventKey, "traktSentKeepFailed", "userId", stop.UserID, "titleId", stop.WorkID, "err", err)
	}
}

func keepSent(ctx context.Context, queries *sqlcgen.Queries, row sqlcgen.ListTraktWatchedToSendRow) error {
	if err := queries.KeepTraktSent(ctx, sqlcgen.KeepTraktSentParams{
		UserID: row.UserID, WorkID: row.WorkID, WatchedAt: row.WatchedAt,
	}); err != nil {
		return fmt.Errorf("keep title %d as sent to user %d's Trakt: %w", row.WorkID, row.UserID, err)
	}
	return nil
}
