// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// The queue to a person's own Trakt (D622 §8) is sent from here, a write a second for each person,
// through the playback package's functions, which alone write the plays and the queue. An add
// ends with its play referencing the entry at Trakt that holds it (D622 §4), learnt from Trakt's
// own answers and its entries read back, never from Orpheum's clock.

// errNotAtTrakt is a title Trakt found by none of its ids: refused for good, as a 404 is.
var errNotAtTrakt = errors.New("trakt finds no such title")

// tried is how far a write got before it failed: not sent, sent and refused (its outcome known),
// or sent with no answer (its outcome unknown, so the title's entries are read before a resend).
type tried int

const (
	triedNot tried = iota
	triedFailed
	triedUnknown
)

// entryBefore is one entry of a title at Trakt as read before an add's first try: its history id
// and Trakt's time for it, in milliseconds.
type entryBefore [2]int64

// writeNext sends userID's oldest write waiting in the queue, as access's person, and is whether it
// sent a request.
func (links *Links) writeNext(ctx context.Context, userID int64, access secrets.Value) bool {
	write, err := store.OrNotFound(links.database.Read().GetNextTraktWrite(ctx, userID))
	if errors.Is(err, store.ErrNotFound) {
		return false
	}
	if err != nil {
		links.logger.ErrorContext(ctx, "the queue to Trakt cannot be read",
			slogx.EventKey, "traktQueueReadFailed", "userId", userID, "err", err)
		return false
	}
	var how tried
	if write.Action == playback.TraktRemove {
		err = links.sendRemove(ctx, userID, access, write)
	} else {
		how, err = links.sendAdd(ctx, userID, access, write)
	}
	links.afterWrite(ctx, userID, write, how, err)
	return true
}

// sendAdd sends an add and ties its play to the entry Trakt holds it in. The title's entries are
// read before the first try and kept; a write whose last try had no answer has them read again,
// and an entry new since then that no play references is its own, so it is not sent twice. A first
// try of a finished play is a stop, which Trakt dates itself; any other is a history add at the
// play's time here.
func (links *Links) sendAdd(
	ctx context.Context, userID int64, access secrets.Value, write sqlcgen.GetNextTraktWriteRow,
) (tried, error) {
	title, traktID, err := links.titleAtTrakt(ctx, userID, access, write)
	if err != nil {
		return triedNot, err
	}
	before, isTaken, err := links.readBefore(ctx, userID, access, write, title, traktID)
	if err != nil || isTaken {
		return triedNot, err
	}
	stopped, err := links.tryAdd(ctx, access, write, title)
	if err != nil {
		if isOutage(err) {
			return triedUnknown, err
		}
		return triedFailed, err
	}
	return links.readBack(ctx, userID, access, write, entriesAt{title: title, traktID: traktID, before: before},
		stopped)
}

// entriesAt is where an add's title's entries are read at Trakt, and those read before its first
// try.
type entriesAt struct {
	title   Title
	traktID int64
	before  []entryBefore
}

// readBefore reads the title's entries before an add is tried, keeping them before its first try,
// and is whether the write was found taken already: one whose last try had no answer, with an entry
// new since its first try that no play references, which its play now references.
func (links *Links) readBefore(
	ctx context.Context, userID int64, access secrets.Value, write sqlcgen.GetNextTraktWriteRow, title Title,
	traktID int64,
) ([]entryBefore, bool, error) {
	entries, err := links.client.TitleEntries(ctx, access, entriesOf(title), traktID)
	if err != nil {
		return nil, false, err
	}
	before, err := links.entriesBefore(ctx, write, entries)
	if err != nil || write.IsUncertain == 0 {
		return before, false, err
	}
	entry, isOwn, err := links.ownEntry(ctx, userID, write, before, entries)
	if err != nil || !isOwn {
		return before, false, err
	}
	return before, true, links.referenceEntry(ctx, userID, write, &entry)
}

// tryAdd sends an add: a finished play's first try as a stop, which Trakt dates itself and whose
// answer names its entry; any other as a history add at Orpheum's time for the play.
func (links *Links) tryAdd(
	ctx context.Context, access secrets.Value, write sqlcgen.GetNextTraktWriteRow, title Title,
) (Scrobbled, error) {
	if write.Via == playback.TraktViaScrobble && write.IsUncertain == 0 {
		progress := stopProgressLeast
		if write.Progress != nil {
			progress = *write.Progress
		}
		return links.client.Scrobble(ctx, access, ScrobbleStop, title, progress)
	}
	added, err := links.client.AddToHistory(ctx, access,
		[]HistoryAdd{{Title: title, WatchedAt: time.UnixMilli(write.PlayedAt)}})
	if err == nil && len(added.NotFound) > 0 {
		err = errNotAtTrakt
	}
	return Scrobbled{}, err
}

// readBack reads the title's entries after Trakt took an add, and takes the write off the queue,
// its play referencing the entry that holds it: the one a held stop names, else its own (ownEntry),
// else the newest. A failed read leaves the outcome unknown.
func (links *Links) readBack(
	ctx context.Context, userID int64, access secrets.Value, write sqlcgen.GetNextTraktWriteRow, read entriesAt,
	stopped Scrobbled,
) (tried, error) {
	after, err := links.client.TitleEntries(ctx, access, entriesOf(read.title), read.traktID)
	if err != nil {
		return triedUnknown, err
	}
	entry, isOwn := heldEntry(stopped, after)
	if !isOwn {
		entry, isOwn, err = links.ownEntry(ctx, userID, write, read.before, after)
		if err != nil {
			return triedUnknown, err
		}
	}
	if !isOwn {
		// Trakt took the add and no entry is new: an account holding one play a title moved its
		// entry to a time it had, or the entry is not yet read back. The newest by Trakt's times
		// holds it.
		entry, isOwn = newestEntry(after)
	}
	if !isOwn {
		return triedNot, links.referenceEntry(ctx, userID, write, nil)
	}
	return triedNot, links.referenceEntry(ctx, userID, write, &entry)
}

// heldEntry is the entry a stop's answer names: by its history id, or, for a stop Trakt held
// within its window, the entry watched at the time Trakt named (D622 settled list).
func heldEntry(stopped Scrobbled, after []Play) (Play, bool) {
	for _, entry := range after {
		if (stopped.HistoryID > 0 && entry.HistoryID == stopped.HistoryID) ||
			(stopped.Held && entry.WatchedAt.Equal(stopped.WatchedAt)) {
			return entry, true
		}
	}
	return Play{}, false
}

// newestEntry is the newest of entries by Trakt's own times, and whether there is one.
func newestEntry(entries []Play) (Play, bool) {
	var newest Play
	for _, entry := range entries {
		if newest.HistoryID == 0 || entry.WatchedAt.After(newest.WatchedAt) {
			newest = entry
		}
	}
	return newest, newest.HistoryID != 0
}

// ownEntry is the entry of after that write's add made, and whether one is: one not among before
// that no other play references, else one among before whose time Trakt moved (an account holding
// one play a title moves its entry), the newest by Trakt's times.
func (links *Links) ownEntry(
	ctx context.Context, userID int64, write sqlcgen.GetNextTraktWriteRow, before []entryBefore, after []Play,
) (Play, bool, error) {
	isNew, isMoved, err := links.changedEntries(ctx, userID, write, before, after)
	if err != nil {
		return Play{}, false, err
	}
	if entry, has := newestEntry(isNew); has {
		return entry, true, nil
	}
	entry, has := newestEntry(isMoved)
	return entry, has, nil
}

// changedEntries are the entries of after not among before that no play references but write's
// own, and those among before whose time Trakt moved.
func (links *Links) changedEntries(
	ctx context.Context, userID int64, write sqlcgen.GetNextTraktWriteRow, before []entryBefore, after []Play,
) (isNew, isMoved []Play, err error) {
	for _, entry := range after {
		was, isBefore := beforeOf(before, entry.HistoryID)
		if isBefore {
			if was != entry.WatchedAt.UnixMilli() {
				isMoved = append(isMoved, entry)
			}
			continue
		}
		play, readErr := store.OrNotFound(links.database.Read().GetWorkPlayByTraktHistoryID(ctx,
			sqlcgen.GetWorkPlayByTraktHistoryIDParams{UserID: userID, TraktHistoryID: &entry.HistoryID}))
		if readErr != nil && !errors.Is(readErr, store.ErrNotFound) {
			return nil, nil, fmt.Errorf("read user %d's play of entry %d at Trakt: %w", userID, entry.HistoryID,
				readErr)
		}
		if readErr != nil || (write.PlayID != nil && play.ID == *write.PlayID) {
			isNew = append(isNew, entry)
		}
	}
	return isNew, isMoved, nil
}

func beforeOf(before []entryBefore, historyID int64) (int64, bool) {
	for _, entry := range before {
		if entry[0] == historyID {
			return entry[1], true
		}
	}
	return 0, false
}

// entriesBefore is the title's entries as read before write's first try: those kept, else entries,
// kept now.
func (links *Links) entriesBefore(
	ctx context.Context, write sqlcgen.GetNextTraktWriteRow, entries []Play,
) ([]entryBefore, error) {
	var before []entryBefore
	if write.EntriesBefore != nil {
		if err := strictjson.Unmarshal([]byte(*write.EntriesBefore), &before); err != nil {
			return nil, fmt.Errorf("read the entries at Trakt before write %d: %w", write.ID, err)
		}
		return before, nil
	}
	before = make([]entryBefore, 0, len(entries))
	for _, entry := range entries {
		before = append(before, entryBefore{entry.HistoryID, entry.WatchedAt.UnixMilli()})
	}
	encoded, err := json.Marshal(before)
	if err != nil {
		return nil, fmt.Errorf("encode the entries at Trakt before write %d: %w", write.ID, err)
	}
	err = links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return playback.KeepTraktEntriesBefore(ctx, queries, write.ID, string(encoded))
	})
	if err != nil {
		return nil, fmt.Errorf("keep the entries at Trakt before write %d: %w", write.ID, err)
	}
	return before, nil
}

// referenceEntry takes write off the queue, its play referencing entry, if any, in the same
// transaction.
func (links *Links) referenceEntry(
	ctx context.Context, userID int64, write sqlcgen.GetNextTraktWriteRow, entry *Play,
) error {
	err := links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		if entry != nil && write.PlayID != nil {
			err := playback.ReferenceTraktEntry(ctx, queries, userID, *write.PlayID, playback.TraktEntryHeld{
				HistoryID: entry.HistoryID, WatchedAt: entry.WatchedAt.UnixMilli(),
			}, links.clock.Now().UnixMilli())
			if err != nil {
				return fmt.Errorf("reference entry %d at Trakt: %w", entry.HistoryID, err)
			}
		}
		return playback.TraktWriteDone(ctx, queries, write.ID)
	})
	if err != nil {
		return fmt.Errorf("take write %d to Trakt off the queue: %w", write.ID, err)
	}
	return nil
}

// sendRemove removes one entry, by its history id; what an add left at Trakt when its outcome was
// unknown, which the removal carries the entries from before of; or every entry of a title. One
// Trakt has none of is removed already.
func (links *Links) sendRemove(
	ctx context.Context, userID int64, access secrets.Value, write sqlcgen.GetNextTraktWriteRow,
) error {
	var err error
	switch {
	case write.TraktHistoryID != nil:
		_, err = links.client.RemoveFromHistory(ctx, access, []int64{*write.TraktHistoryID}, nil)
	case write.EntriesBefore != nil:
		err = links.removeTaken(ctx, userID, access, write)
	default:
		var title Title
		title, err = links.titleOf(ctx, links.database.Read(), userID, write.WorkID, write.Kind)
		if err == nil && !title.HasID() {
			err = errNotAtTrakt
		}
		if err == nil {
			_, err = links.client.RemoveFromHistory(ctx, access, nil, []Title{title})
		}
	}
	if err != nil {
		return err
	}
	return links.referenceEntry(ctx, userID, write, nil)
}

// removeTaken removes the entry an add whose outcome was unknown may have left at Trakt, its play
// since undone (D622, an Undo of a mark): the newest of the title's entries not among those before
// the add's first try that no play here references; none there, nothing is removed.
func (links *Links) removeTaken(
	ctx context.Context, userID int64, access secrets.Value, write sqlcgen.GetNextTraktWriteRow,
) error {
	title, traktID, err := links.titleAtTrakt(ctx, userID, access, write)
	if err != nil {
		return err
	}
	entries, err := links.client.TitleEntries(ctx, access, entriesOf(title), traktID)
	if err != nil {
		return err
	}
	before, err := links.entriesBefore(ctx, write, entries)
	if err != nil {
		return err
	}
	isNew, _, err := links.changedEntries(ctx, userID, write, before, entries)
	if err != nil {
		return err
	}
	taken, isTaken := newestEntry(isNew)
	if !isTaken {
		return nil
	}
	_, err = links.client.RemoveFromHistory(ctx, access, []int64{taken.HistoryID}, nil)
	return err
}

// titleAtTrakt is write's title as Trakt is told it, and Trakt's own id of it, which its entries
// are read by: kept in trakt_work once learnt; else from the history last read of the person's
// Trakt; else found by a search of its ids, the one request it costs (D622 §8).
func (links *Links) titleAtTrakt(
	ctx context.Context, userID int64, access secrets.Value, write sqlcgen.GetNextTraktWriteRow,
) (Title, int64, error) {
	reader := links.database.Read()
	title, err := links.titleOf(ctx, reader, userID, write.WorkID, write.Kind)
	if err != nil {
		return Title{}, 0, err
	}
	if !title.HasID() {
		return Title{}, 0, errNotAtTrakt
	}
	kept, err := store.OrNotFound(reader.GetTraktWork(ctx,
		sqlcgen.GetTraktWorkParams{UserID: userID, WorkID: write.WorkID}))
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		return Title{}, 0, fmt.Errorf("read what is kept of title %d at Trakt: %w", write.WorkID, err)
	}
	if kept.TraktItemID != nil && *kept.TraktItemID > 0 {
		return title, *kept.TraktItemID, nil
	}
	traktID, err := store.OrNotFound(reader.GetTraktPlayItemID(ctx, playItemOf(userID, write.Kind, title)))
	if errors.Is(err, store.ErrNotFound) {
		traktID, err = links.client.FindTitle(ctx, access, title)
	}
	if err != nil {
		return Title{}, 0, err
	}
	kept.TraktItemID = &traktID
	err = links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return queries.UpsertTraktWork(ctx, sqlcgen.UpsertTraktWorkParams{
			UserID: userID, WorkID: write.WorkID, TraktItemID: kept.TraktItemID, Line: kept.Line,
			SentTraktAt: kept.SentTraktAt, IsRefused: kept.IsRefused,
		})
	})
	if err != nil {
		return Title{}, 0, fmt.Errorf("keep Trakt's id of title %d: %w", write.WorkID, err)
	}
	return title, traktID, nil
}

// playItemOf is the search of the history last read for title, by each id it has.
func playItemOf(userID int64, kind string, title Title) sqlcgen.GetTraktPlayItemIDParams {
	search := sqlcgen.GetTraktPlayItemIDParams{UserID: userID, Kind: kind}
	if title.TMDB > 0 {
		tmdb := strconv.FormatInt(title.TMDB, 10)
		search.Tmdb = &tmdb
	}
	if title.TVDB > 0 {
		tvdb := strconv.FormatInt(title.TVDB, 10)
		search.Tvdb = &tvdb
	}
	if title.IMDb != "" {
		search.Imdb = &title.IMDb
	}
	return search
}

func entriesOf(title Title) EntriesOf {
	if title.IsEpisode {
		return EntriesOfEpisode
	}
	return EntriesOfFilm
}

// afterWrite acts on how a person's write went: the next a second on; a write tried and not
// answered as done kept as tried, with whether its outcome is unknown; a title Trakt refuses left
// for good; the link ended for a refused token; else a doubling wait, the write staying first.
func (links *Links) afterWrite(
	ctx context.Context, userID int64, write sqlcgen.GetNextTraktWriteRow, how tried, err error,
) {
	isRefusedTitle := errors.Is(err, ErrUnknownTitle) || errors.Is(err, errNotAtTrakt)
	if err == nil || how != triedNot {
		links.dropPass(userID) // read before Trakt took the write: it would retire the play just sent
	}
	if err != nil && how != triedNot && !isRefusedTitle {
		if keepErr := links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
			return playback.TraktWriteTried(ctx, queries, write.ID, how == triedUnknown)
		}); keepErr != nil {
			links.logger.ErrorContext(ctx, "a write to Trakt cannot be kept as tried",
				slogx.EventKey, "traktWriteKeepFailed", "userId", userID, "writeId", write.ID, "err", keepErr)
		}
	}
	if links.noteAnswer(ctx, err) {
		delete(links.sending.queued, userID)
		return
	}
	switch {
	case err == nil:
		links.logger.DebugContext(ctx, "Trakt took a write",
			slogx.EventKey, "traktWriteSent", "userId", userID, "titleId", write.WorkID, "writeId", write.ID)
		links.answered(ctx, userID)
		links.afterBackfill(ctx, userID, write)
	case isRefusedTitle:
		links.refuseTitle(ctx, userID, write.WorkID)
		links.answered(ctx, userID)
		links.afterBackfill(ctx, userID, write)
	case errors.Is(err, ErrRefused), errors.Is(err, secrets.ErrBoundUnopened):
		delete(links.sending.queued, userID)
		links.markNeedsLinkingAgain(ctx, userID, err)
	default:
		delete(links.sending.queued, userID)
		if wait, isFirst := links.failed(userID, err); isFirst {
			links.logger.WarnContext(ctx, "a write to Trakt failed",
				slogx.EventKey, "traktWriteFailed", "userId", userID, "titleId", write.WorkID,
				"writeId", write.ID, "retryIn", wait.String(), "err", err)
		}
	}
}

// refuseTitle keeps that Trakt refuses a person's title, so none of it is queued again, and drops
// what of it waits; said once, by the title's id alone (D622 §8).
func (links *Links) refuseTitle(ctx context.Context, userID, titleID int64) {
	links.logger.InfoContext(ctx, "Trakt refuses a title; nothing of it is sent again",
		slogx.EventKey, "traktTitleRefused", "workId", titleID)
	err := links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		kept, err := store.OrNotFound(queries.GetTraktWork(ctx,
			sqlcgen.GetTraktWorkParams{UserID: userID, WorkID: titleID}))
		if err != nil && !errors.Is(err, store.ErrNotFound) {
			return fmt.Errorf("read what is kept of title %d at Trakt: %w", titleID, err)
		}
		err = queries.UpsertTraktWork(ctx, sqlcgen.UpsertTraktWorkParams{
			UserID: userID, WorkID: titleID, TraktItemID: kept.TraktItemID, Line: kept.Line,
			SentTraktAt: kept.SentTraktAt, IsRefused: 1,
		})
		if err != nil {
			return fmt.Errorf("keep title %d as refused at Trakt: %w", titleID, err)
		}
		return playback.DropTraktWritesOfTitle(ctx, queries, userID, titleID)
	})
	if err != nil {
		links.logger.ErrorContext(ctx, "a title Trakt refuses cannot be kept so",
			slogx.EventKey, "traktRefusedKeepFailed", "workId", titleID, "err", err)
	}
}

// emptyQueue drops every write waiting for anyone's Trakt, once each time Trakt is turned off: off,
// nothing is queued, and turned on again only what happens from then is sent (D622 settled list).
func (links *Links) emptyQueue(ctx context.Context) {
	links.sending.hasCursor = false
	clear(links.sending.queued)
	clear(links.importing.passes)
	if links.sending.isEmptied {
		return
	}
	if err := links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		if err := playback.EmptyTraktQueue(ctx, queries); err != nil {
			return fmt.Errorf("empty the queue to Trakt: %w", err)
		}
		// Nothing more of an offer at linking being sent will be: it is done.
		if err := queries.EndEveryTraktHistoryOffer(ctx); err != nil {
			return fmt.Errorf("end the offers at linking being sent: %w", err)
		}
		return nil
	}); err != nil {
		links.logger.ErrorContext(ctx, "the queue to Trakt cannot be emptied",
			slogx.EventKey, "traktQueueEmptyFailed", "err", err)
		return
	}
	links.sending.isEmptied = true
}
