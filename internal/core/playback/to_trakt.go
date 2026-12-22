// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// The queue to a person's own Trakt (D622 §8): what a linked person does here is written to it in
// the transaction of the play it sends, and the trakt package sends it, through the functions here,
// so the playback package is the one writer of the plays and of the queue.

// How a write is sent: a stop of a finished play, which Trakt dates itself, or a history add or
// removal, which carries Orpheum's time for a play.
const (
	TraktViaScrobble = "scrobble"
	TraktViaHistory  = "history"
)

// What a write asks of Trakt.
const (
	TraktAdd    = "add"
	TraktRemove = "remove"
)

// traktStopProgressLeast is the least progress a stop is sent at: Trakt counts a stop as a play
// from 80 % (the owner, 2026-12-04: "give the real progress (at least 80)").
const traktStopProgressLeast = 80.0

// TraktProgress is the progress a finished play's stop carries: where the person was in the file,
// as a percentage of its length, and never under 80 nor over 100; 80 where the length is not known.
func TraktProgress(positionMs, lengthMs int64) float64 {
	if lengthMs <= 0 {
		return traktStopProgressLeast
	}
	return min(100, max(traktStopProgressLeast, float64(positionMs)*100/float64(lengthMs)))
}

// isTraktOn is whether the admin's switch has Trakt on: off, nothing is queued (D622 settled list).
func (service *Service) isTraktOn(ctx context.Context) (bool, error) {
	if service.settings == nil {
		return false, nil
	}
	on, err := service.settings.Bool(ctx, settings.ShouldUseTrakt)
	if err != nil {
		return false, fmt.Errorf("read whether Trakt is on: %w", err)
	}
	return on, nil
}

// isTraktWriteDue is whether a change of titleID by userID is written to their Trakt: they are
// linked, the title is one Trakt can be told of, and Trakt has not refused it for good.
func isTraktWriteDue(ctx context.Context, queries *sqlcgen.Queries, userID, titleID int64) (bool, error) {
	due, err := queries.GetTraktWriteDue(ctx, sqlcgen.GetTraktWriteDueParams{UserID: userID, WorkID: titleID})
	if err != nil {
		return false, fmt.Errorf("read whether user %d's title %d is written to Trakt: %w", userID, titleID, err)
	}
	return due == 1, nil
}

// queueTraktWrite queues write for its person's Trakt when it is due (isTraktWriteDue).
func queueTraktWrite(ctx context.Context, queries *sqlcgen.Queries, write sqlcgen.InsertTraktWriteParams) error {
	due, err := isTraktWriteDue(ctx, queries, write.UserID, write.WorkID)
	if err != nil || !due {
		return err
	}
	if _, err := queries.InsertTraktWrite(ctx, write); err != nil {
		return fmt.Errorf("queue user %d's %s of title %d for Trakt: %w", write.UserID, write.Action, write.WorkID,
			err)
	}
	return nil
}

// queueTraktTitleRemoves queues, for each title of titleIDs due, the removal of every play of it at
// the person's Trakt: a mark unwatched (D622 §3).
func queueTraktTitleRemoves(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, titleIDs []int64, when int64,
) error {
	for _, titleID := range titleIDs {
		due, err := isTraktWriteDue(ctx, queries, userID, titleID)
		if err != nil {
			return err
		}
		if !due {
			continue
		}
		err = queries.InsertTraktTitleRemove(ctx, sqlcgen.InsertTraktTitleRemoveParams{
			UserID: userID, WorkID: titleID, MadeAtMs: when,
		})
		if err != nil {
			return fmt.Errorf("queue the removal of user %d's title %d at Trakt: %w", userID, titleID, err)
		}
	}
	return nil
}

// queueTraktRemoveOfUncertainAdd queues, for a play an Undo removes whose add waits with its outcome
// unknown, the removal of what that add may have left at Trakt: the play's going takes the add with
// it (the cascade), and Trakt may hold its entry, which the next read would bring back as watched.
func queueTraktRemoveOfUncertainAdd(ctx context.Context, queries *sqlcgen.Queries, playID, when int64) error {
	err := queries.InsertTraktRemoveOfUncertainAdd(ctx, sqlcgen.InsertTraktRemoveOfUncertainAddParams{
		PlayID: playID, MadeAtMs: when,
	})
	if err != nil {
		return fmt.Errorf("queue the removal at Trakt of play %d's uncertain add: %w", playID, err)
	}
	return nil
}

// TraktWriteDone takes a write Trakt answered, or one it refused for good, off its queue.
func TraktWriteDone(ctx context.Context, queries *sqlcgen.Queries, writeID int64) error {
	if err := queries.DeleteTraktWrite(ctx, writeID); err != nil {
		return fmt.Errorf("take write %d off the queue to Trakt: %w", writeID, err)
	}
	return nil
}

// TraktWriteTried keeps that a write was tried and not answered as done: a later try of an add is a
// history add, and one whose outcome is not known (isUncertain) is read back before it is sent again.
func TraktWriteTried(ctx context.Context, queries *sqlcgen.Queries, writeID int64, isUncertain bool) error {
	uncertain := int64(0)
	if isUncertain {
		uncertain = 1
	}
	err := queries.UpdateTraktWriteTried(ctx,
		sqlcgen.UpdateTraktWriteTriedParams{ID: writeID, IsUncertain: uncertain})
	if err != nil {
		return fmt.Errorf("keep write %d to Trakt as tried: %w", writeID, err)
	}
	return nil
}

// KeepTraktEntriesBefore keeps the title's entries at Trakt as read before an add's first try:
// encoded, as the trakt package encodes them.
func KeepTraktEntriesBefore(ctx context.Context, queries *sqlcgen.Queries, writeID int64, encoded string) error {
	err := queries.UpdateTraktWriteEntriesBefore(ctx, sqlcgen.UpdateTraktWriteEntriesBeforeParams{
		ID: writeID, EntriesBefore: &encoded,
	})
	if err != nil {
		return fmt.Errorf("keep the entries at Trakt before write %d: %w", writeID, err)
	}
	return nil
}

// TraktEntryHeld is an entry at a person's Trakt that holds one of their plays: its history id, and
// Trakt's time for it.
type TraktEntryHeld struct {
	HistoryID int64
	WatchedAt int64
}

// ReferenceTraktEntry makes userID's play playID reference entry at their Trakt (D622 §4). Where
// another of their live plays references the entry already, Trakt holds one entry for the two (a
// one-play account moves its entry's date): the older play is retired as superseded at retiredAt,
// by Orpheum's clock, keeping the entry that replaced it, and the newer holds the reference (the
// supersede, D622 settled list).
func ReferenceTraktEntry(
	ctx context.Context, queries *sqlcgen.Queries, userID, playID int64, entry TraktEntryHeld, retiredAt int64,
) error {
	historyID, traktWatchedAt := entry.HistoryID, entry.WatchedAt
	other, err := store.OrNotFound(queries.GetWorkPlayByTraktHistoryID(ctx,
		sqlcgen.GetWorkPlayByTraktHistoryIDParams{UserID: userID, TraktHistoryID: &historyID}))
	switch {
	case errors.Is(err, store.ErrNotFound):
	case err != nil:
		return fmt.Errorf("read user %d's play of entry %d at Trakt: %w", userID, historyID, err)
	case other.ID == playID:
	default:
		newer, supersedeErr := supersede(ctx, queries, userID, playID, other, retiredAt)
		if supersedeErr != nil {
			return supersedeErr
		}
		// Their Trakt holds one entry a title: of the plays from before linking still waiting,
		// only the last of each title is worth sending (D622 §9).
		if dropErr := queries.DeleteTraktBackfillsBeforeTheLast(ctx, userID); dropErr != nil {
			return fmt.Errorf("drop user %d's earlier plays of a title waiting for Trakt: %w", userID, dropErr)
		}
		if newer != playID {
			// The play sent is the older: retired, it keeps the entry that replaced it.
			if referErr := referenceEntry(ctx, queries, userID, playID, historyID, traktWatchedAt); referErr != nil {
				return referErr
			}
		}
		playID = newer
	}
	return referenceEntry(ctx, queries, userID, playID, historyID, traktWatchedAt)
}

// supersede retires as superseded, at retiredAt, the older of playID and other, two live plays of
// userID an entry at Trakt holds as one, by their own times, and returns the newer's id.
func supersede(
	ctx context.Context, queries *sqlcgen.Queries, userID, playID int64,
	other sqlcgen.GetWorkPlayByTraktHistoryIDRow, retiredAt int64,
) (int64, error) {
	older, newer := other.ID, playID
	plays, err := queries.ListWorkPlays(ctx, sqlcgen.ListWorkPlaysParams{UserID: userID, WorkID: other.WorkID})
	if err != nil {
		return 0, fmt.Errorf("read user %d's plays of title %d: %w", userID, other.WorkID, err)
	}
	for _, play := range plays {
		if play.ID == playID && play.PlayedAtMs < other.PlayedAtMs {
			older, newer = playID, other.ID
		}
	}
	err = queries.RetireWorkPlay(ctx, sqlcgen.RetireWorkPlayParams{
		RemovedAtMs: retiredAt, RemovedWhy: RetiredSuperseded, ID: older, UserID: userID,
	})
	if err != nil {
		return 0, fmt.Errorf("retire user %d's play %d, superseded at Trakt: %w", userID, older, err)
	}
	return newer, nil
}

// referenceEntry makes userID's play playID reference the entry historyID, watched at Trakt at
// traktWatchedAt.
func referenceEntry(
	ctx context.Context, queries *sqlcgen.Queries, userID, playID, historyID, traktWatchedAt int64,
) error {
	err := queries.UpdateWorkPlayTraktEntry(ctx, sqlcgen.UpdateWorkPlayTraktEntryParams{
		ID: playID, UserID: userID, TraktHistoryID: &historyID, TraktWatchedAtMs: &traktWatchedAt,
	})
	if err != nil {
		return fmt.Errorf("reference entry %d at Trakt from user %d's play %d: %w", historyID, userID, playID, err)
	}
	return nil
}

// DropTraktWritesOfTitle takes every write of userID's title off the queue: Trakt refused it for
// good (D622 §8).
func DropTraktWritesOfTitle(ctx context.Context, queries *sqlcgen.Queries, userID, titleID int64) error {
	err := queries.DeleteTraktWritesOfTitle(ctx,
		sqlcgen.DeleteTraktWritesOfTitleParams{UserID: userID, WorkID: titleID})
	if err != nil {
		return fmt.Errorf("drop user %d's writes of title %d to Trakt: %w", userID, titleID, err)
	}
	return nil
}

// EmptyTraktQueue drops every write waiting for anyone's Trakt: the admin turned the switch off
// (D622 settled list).
func EmptyTraktQueue(ctx context.Context, queries *sqlcgen.Queries) error {
	if err := queries.DeleteEveryTraktWrite(ctx); err != nil {
		return fmt.Errorf("empty the queue to Trakt: %w", err)
	}
	return nil
}

// ForgetTraktWritesOf drops every write waiting for userID's Trakt: they unlinked, or are removed.
func ForgetTraktWritesOf(ctx context.Context, queries *sqlcgen.Queries, userID int64) error {
	if err := queries.DeleteTraktWritesOfUser(ctx, userID); err != nil {
		return fmt.Errorf("forget user %d's writes to Trakt: %w", userID, err)
	}
	return nil
}

// QueueTraktBackfill queues, oldest first, each of userID's plays from before they linked that
// their Trakt holds no entry for and no write waits to send, as a history add, where due: they
// answered yes to the offer at linking (D622 §9). The queue sends them at its pace, a write a
// second, after anything queued before.
//
// One viewing is sent once: a play carried to a title its file was filed anew as (CarryWatched,
// D671 §7) is the viewing the person had of the title it came from, so it is sent only where that
// title's own plays cannot be: the title is no film or episode, has no id Trakt accepts, or Trakt
// refused it. Otherwise those plays hold it at Trakt, sent before, waiting, or sent by this same
// offer, and a carried play sent besides would put the one viewing there twice, as a film and as an
// episode.
func QueueTraktBackfill(ctx context.Context, queries *sqlcgen.Queries, userID int64) error {
	plays, err := queries.ListTraktBackfillPlays(ctx, userID)
	if err != nil {
		return fmt.Errorf("read user %d's plays from before linking to Trakt: %w", userID, err)
	}
	for _, play := range plays {
		if play.CarriedFromWorkID != 0 {
			isHeldThere, dueErr := isTraktWriteDue(ctx, queries, userID, play.CarriedFromWorkID)
			if dueErr != nil {
				return dueErr
			}
			if isHeldThere {
				continue
			}
		}
		queueErr := queueTraktWrite(ctx, queries, sqlcgen.InsertTraktWriteParams{
			UserID: userID, WorkID: play.WorkID, Action: TraktAdd, PlayID: &play.ID, MadeAtMs: play.PlayedAtMs,
			Via: TraktViaHistory, IsBackfill: 1,
		})
		if queueErr != nil {
			return queueErr
		}
	}
	return nil
}

// ForgetTraktEntriesOf keeps every play of userID, live and retired, and forgets the entries at
// their Trakt the plays referenced: they unlinked (D622 §12). Each keeps Trakt's time of its entry,
// by which, linked again, the entry is known as the play's (referenceFormerEntry).
func ForgetTraktEntriesOf(ctx context.Context, queries *sqlcgen.Queries, userID int64) error {
	if err := queries.ForgetTraktEntriesOfUser(ctx, userID); err != nil {
		return fmt.Errorf("forget the entries at Trakt of user %d's plays: %w", userID, err)
	}
	return nil
}
