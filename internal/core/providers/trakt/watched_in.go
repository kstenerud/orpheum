// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// checkInterval is how often a person's Trakt is asked whether their watching changed: what they
// mark watched at Trakt is watched here within the hour (plans/trakt.md, "What a person meets" 3).
const checkInterval = time.Hour

// matchInterval is how often every linked person's history kept here is matched to the library's
// titles again, so a title added later is watched within it, with no request to Trakt (finding 9).
const matchInterval = 15 * time.Minute

// readsPerTick bounds how many requests a tick's import makes, everyone's together.
const readsPerTick = 4

// historyPagesMost bounds a read of one kind of a person's history, should Trakt answer every page
// alike: 2,000 pages of 100 plays.
const historyPagesMost = 2000

// importing is what the import holds between ticks, under ticking: when each person's Trakt is
// next asked whether anything changed, each history being read, and when everyone's is next
// matched. A restart forgets it, and each linked person's Trakt is asked again at once.
type importing struct {
	checks  map[int64]check
	reads   map[int64]*historyRead
	matchAt time.Time
}

// check is when a person's Trakt is next asked, for the link made at linkedAt: a new link is asked
// at once.
type check struct {
	linkedAt int64
	at       time.Time
}

// historyRead is a person's history read so far, a page a request: films, then episodes, then their
// resume points, each to its last page (rule 8). Kept whole only once read whole.
type historyRead struct {
	linkedAt   int64
	stamp      string
	isEpisode  bool
	isPaused   bool
	page       int
	seen       map[int64]bool
	plays      []Play
	seenPaused map[int64]bool
	pauses     []Pause
}

func newImporting() *importing {
	return &importing{checks: map[int64]check{}, reads: map[int64]*historyRead{}}
}

// importDue matches every linked person's history kept here once matchInterval has passed, and
// makes the next request of each person whose Trakt is due one: whether their watching changed,
// within the hour, and once it did, their history, a page at a time, paced with what is sent to
// them (scrobble.go).
func (links *Links) importDue(ctx context.Context) {
	now := links.clock.Now()
	if !now.Before(links.importing.matchAt) {
		links.importing.matchAt = now.Add(matchInterval)
		links.matchAll(ctx)
	}
	rows, err := links.database.Read().ListTraktLinksToRead(ctx, now.UnixMilli())
	if err != nil {
		links.logger.ErrorContext(ctx, "the Trakt links to read cannot be read",
			slogx.EventKey, "traktLinksReadFailed", "err", err)
		return
	}
	linked := map[int64]bool{}
	made := 0
	for _, row := range rows {
		linked[row.UserID] = true
		if made >= readsPerTick || now.Before(links.sending.nextAt[row.UserID]) {
			continue
		}
		read := links.importing.reads[row.UserID]
		if read != nil && read.linkedAt != row.LinkedAt {
			read = nil // linked anew since: its history is read afresh
			delete(links.importing.reads, row.UserID)
		}
		last := links.importing.checks[row.UserID]
		if read == nil && last.linkedAt == row.LinkedAt && now.Before(last.at) {
			continue
		}
		links.readNext(ctx, row, read)
		made++
	}
	for userID := range links.importing.reads {
		if !linked[userID] {
			delete(links.importing.reads, userID) // unlinked, broken or expired: dropped
		}
	}
}

// readNext makes a person's next request: whether their watching changed, else the next page of
// the history being read, which is kept once read whole.
func (links *Links) readNext(ctx context.Context, row sqlcgen.ListTraktLinksToReadRow, read *historyRead) {
	userID := row.UserID
	link, err := store.OrNotFound(links.database.Read().GetTraktLink(ctx, userID))
	if err != nil {
		return // unlinked since the list was read
	}
	access, err := links.sealer.OpenBoundValue(identity(userID, "access"), link.AccessToken)
	if err != nil {
		links.afterRead(ctx, userID, err)
		return
	}
	if read == nil {
		stamp, askErr := links.client.WatchedChanges(ctx, access)
		links.afterRead(ctx, userID, askErr)
		if askErr != nil {
			return
		}
		links.importing.checks[userID] = check{linkedAt: row.LinkedAt, at: links.clock.Now().Add(checkInterval)}
		if row.WatchedStamp != nil && *row.WatchedStamp == stamp {
			return
		}
		links.importing.reads[userID] = &historyRead{
			linkedAt: row.LinkedAt, stamp: stamp, page: 1, seen: map[int64]bool{}, seenPaused: map[int64]bool{},
		}
		return
	}
	isNew, hasMore, err := links.readPage(ctx, access, read)
	links.afterRead(ctx, userID, err)
	if err != nil {
		return
	}
	// A page of what was already read is Trakt answering every page alike: the list's end.
	if hasMore && isNew && read.page < historyPagesMost {
		read.page++
		return
	}
	switch {
	case !read.isEpisode:
		read.isEpisode, read.page = true, 1
		return
	case !read.isPaused:
		read.isPaused, read.page = true, 1
		return
	}
	delete(links.importing.reads, userID)
	links.keepHistory(ctx, userID, read)
}

// readPage reads the next page of the list being read, keeping what it had not read before, and
// answers whether the page had any such or was empty, and whether it had anything.
func (links *Links) readPage(
	ctx context.Context, access secrets.Value, read *historyRead,
) (isNew, hasMore bool, err error) {
	if read.isPaused {
		var pauses []Pause
		pauses, hasMore, err = links.client.PausedPage(ctx, access, read.page)
		isNew = len(pauses) == 0
		for _, pause := range pauses {
			if !read.seenPaused[pause.PlaybackID] {
				read.seenPaused[pause.PlaybackID], isNew = true, true
				read.pauses = append(read.pauses, pause)
			}
		}
		return isNew, hasMore, err
	}
	plays, hasMore, err := links.client.HistoryPage(ctx, access, read.isEpisode, read.page)
	isNew = len(plays) == 0
	for _, play := range plays {
		if !read.seen[play.HistoryID] {
			read.seen[play.HistoryID], isNew = true, true
			read.plays = append(read.plays, play)
		}
	}
	return isNew, hasMore, err
}

// keepPlays keeps plays as userID's history read from Trakt, in place of the last, and answers how
// many it kept: those naming a title by an id.
func keepPlays(ctx context.Context, queries *sqlcgen.Queries, userID int64, plays []Play) (int, error) {
	if err := queries.DeleteTraktPlays(ctx, userID); err != nil {
		return 0, fmt.Errorf("forget the history last read: %w", err)
	}
	kept := 0
	for _, play := range plays {
		if !play.HasID() {
			continue
		}
		kind := kindMovie
		if play.IsEpisode {
			kind = kindEpisode
		}
		if err := queries.InsertTraktPlay(ctx, sqlcgen.InsertTraktPlayParams{
			UserID: userID, HistoryID: play.HistoryID, Kind: kind, WatchedAt: play.WatchedAt.UnixMilli(),
			Tmdb: orNil(play.TMDB), Imdb: orNil(play.IMDb), Tvdb: orNil(play.TVDB),
		}); err != nil {
			return 0, fmt.Errorf("keep a play of the history: %w", err)
		}
		kept++
	}
	return kept, nil
}

// keepHistory keeps a person's history read whole in place of the last, with the stamp it was read
// for, marks what it matches watched and takes their resume points, in one transaction; unless the
// person unlinked or linked anew while it was read. The resume points are not kept: a title added
// later takes none.
func (links *Links) keepHistory(ctx context.Context, userID int64, read *historyRead) {
	now := links.clock.Now().UnixMilli()
	kept, taken := 0, 0
	err := links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		link, err := store.OrNotFound(queries.GetTraktLink(ctx, userID))
		if errors.Is(err, store.ErrNotFound) || (err == nil && link.LinkedAt != read.linkedAt) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("read the link: %w", err)
		}
		if kept, err = keepPlays(ctx, queries, userID, read.plays); err != nil {
			return err
		}
		stamp := read.stamp
		if err = queries.SetTraktWatchedStamp(ctx, sqlcgen.SetTraktWatchedStampParams{
			WatchedStamp: &stamp, UserID: userID,
		}); err != nil {
			return fmt.Errorf("keep when the history changed: %w", err)
		}
		err = keepWatchedFromTrakt(ctx, queries, userID, now)
		if err == nil {
			taken, err = takeResumePoints(ctx, queries, userID, read.pauses, now)
		}
		return err
	})
	if err != nil {
		links.logger.ErrorContext(ctx, "a history read from Trakt cannot be kept",
			slogx.EventKey, "traktHistoryKeepFailed", "userId", userID, "err", err)
		return
	}
	links.logger.InfoContext(ctx, "a person's watching was read from their Trakt",
		slogx.EventKey, "traktHistoryRead", "userId", userID, "playCount", kept,
		"resumePointsTaken", taken)
}

// matchAll marks watched, for every linked person, the titles their history kept here matches,
// those added since it was read included (rule 3, finding 9).
func (links *Links) matchAll(ctx context.Context) {
	people, err := links.database.Read().ListTraktLinkedPeople(ctx)
	if err != nil {
		links.logger.ErrorContext(ctx, "the people linked to Trakt cannot be read",
			slogx.EventKey, "traktLinksReadFailed", "err", err)
		return
	}
	now := links.clock.Now().UnixMilli()
	for _, userID := range people {
		err := links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
			return keepWatchedFromTrakt(ctx, queries, userID, now)
		})
		if err != nil {
			links.logger.ErrorContext(ctx, "a history read from Trakt cannot be matched",
				slogx.EventKey, "traktHistoryMatchFailed", "userId", userID, "err", err)
		}
	}
}

// afterRead acts on Trakt's answer to a person's request as afterSend does: the next a second on,
// the link ended for a refused token, Trakt's own wait for a 429, and a doubling wait for any other
// failure. A history being read is kept, to go on from its page.
func (links *Links) afterRead(ctx context.Context, userID int64, err error) {
	now := links.clock.Now()
	var limited *outbound.RateLimitedError
	switch {
	case err == nil:
		delete(links.sending.backoff, userID)
		links.sending.nextAt[userID] = now.Add(sendInterval)
	case errors.Is(err, ErrRefused), errors.Is(err, secrets.ErrBoundUnopened):
		delete(links.importing.reads, userID)
		links.markNeedsLinkingAgain(ctx, userID, err)
	case errors.As(err, &limited):
		links.sending.nextAt[userID] = now.Add(max(limited.RetryAfter, sendInterval))
	default:
		wait := min(max(2*links.sending.backoff[userID], firstBackoff), longestBackoff)
		links.sending.backoff[userID] = wait
		links.sending.nextAt[userID] = now.Add(wait)
		links.logger.WarnContext(ctx, "a read from Trakt failed",
			slogx.EventKey, "traktReadFailed", "userId", userID, "retryIn", wait.String(), "err", err)
	}
}

func orNil(id string) *string {
	if id == "" {
		return nil
	}
	return &id
}
