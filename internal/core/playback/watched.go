// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// WatchedState is a title's watched mark as it stood for a person (D370): when it became watched, nil
// while it is not, and when they last marked it by hand, nil for never. Both nil is no mark at all.
// PlayCount is how many times it was watched (D610 §4), LastWatchedAt and Source when its last
// watch was and how it came (SourcePlay, SourceHand, SourceTrakt; "" while not watched), and
// UnmarkedAt when it was last marked unwatched, before which no watch at Trakt counts.
type WatchedState struct {
	TitleID       int64
	WatchedAt     *int64
	MarkedAt      *int64
	PlayCount     int64
	LastWatchedAt *int64
	Source        string
	UnmarkedAt    *int64
}

// How a title's last watch came (plans/trakt.md, the audit's finding 4): only one by playing is
// sent to Trakt.
const (
	SourcePlay  = "play"
	SourceHand  = "hand"
	SourceTrakt = "trakt"
)

// ErrBadWatchedState is an undo that cannot be true: a time to come, a count below none, or a
// source there is not.
var ErrBadWatchedState = errors.New("a watched mark cannot be put back as it is given")

// MarkWatched marks titleIDs watched, or unwatched, by hand for userID (D370 §4), and returns each
// one's mark as it stood before, which RestoreWatched puts back: an undo, not a question. Marked
// watched, a title is watched from now unless it already was; marked unwatched, it is as never
// watched; either way the positions in its files watched before now are no longer where it resumes.
// The caller says which titles the person may mark (library.TitleToMark, library.EpisodesToMark).
func (service *Service) MarkWatched(
	ctx context.Context, userID int64, titleIDs []int64, isWatched bool,
) ([]WatchedState, error) {
	encoded, err := json.Marshal(titleIDs)
	if err != nil {
		return nil, fmt.Errorf("encode %d title ids: %w", len(titleIDs), err)
	}
	now := service.clock.Now().UnixMilli()
	var before []WatchedState
	err = service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		rows, readErr := queries.ListWorksWatched(ctx, sqlcgen.ListWorksWatchedParams{
			WorkIdsJSON: string(encoded), UserID: userID,
		})
		if readErr != nil {
			return readErr
		}
		before = statesBefore(titleIDs, rows)
		if isWatched {
			return queries.MarkWorksWatched(ctx, sqlcgen.MarkWorksWatchedParams{
				UserID: userID, MarkedAt: now, WorkIdsJSON: string(encoded),
			})
		}
		return queries.MarkWorksUnwatched(ctx, sqlcgen.MarkWorksUnwatchedParams{
			UserID: userID, MarkedAt: now, WorkIdsJSON: string(encoded),
		})
	})
	if err != nil {
		return nil, fmt.Errorf("mark %d titles watched (%t) for user %d: %w", len(titleIDs), isWatched, userID, err)
	}
	return before, nil
}

// statesBefore are each title's state as rows read it, one with no row none.
func statesBefore(titleIDs []int64, rows []sqlcgen.ListWorksWatchedRow) []WatchedState {
	byID := map[int64]sqlcgen.ListWorksWatchedRow{}
	for _, row := range rows {
		byID[row.WorkID] = row
	}
	states := make([]WatchedState, 0, len(titleIDs))
	for _, id := range titleIDs {
		row := byID[id]
		state := WatchedState{
			TitleID: id, WatchedAt: row.WatchedAt, MarkedAt: row.MarkedAt, PlayCount: row.PlayCount,
			LastWatchedAt: row.LastWatchedAt, UnmarkedAt: row.UnmarkedAt,
		}
		if row.Source != nil {
			state.Source = *row.Source
		}
		states = append(states, state)
	}
	return states
}

// RestoreWatched puts userID's marks of titles back as states give them: MarkWatched's undo. A state
// with neither time forgets the title's mark; a time to come is ErrBadWatchedState. It changes only
// the person's own marks, so it asks nothing of the titles but that they are titles one marks.
func (service *Service) RestoreWatched(ctx context.Context, userID int64, states []WatchedState) error {
	now := service.clock.Now().UnixMilli()
	var kept [][7]any
	var forgotten []int64
	for _, state := range states {
		if err := checkRestored(state, now); err != nil {
			return err
		}
		if state.WatchedAt == nil && state.MarkedAt == nil {
			forgotten = append(forgotten, state.TitleID)
			continue
		}
		kept = append(kept, restoredRow(state))
	}
	keptJSON, err := json.Marshal(kept)
	if err != nil {
		return fmt.Errorf("encode %d marks: %w", len(kept), err)
	}
	forgottenJSON, err := json.Marshal(forgotten)
	if err != nil {
		return fmt.Errorf("encode %d title ids: %w", len(forgotten), err)
	}
	err = service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		if len(kept) > 0 {
			restoreErr := queries.RestoreWorksWatched(ctx, sqlcgen.RestoreWorksWatchedParams{
				UserID: userID, StatesJSON: string(keptJSON),
			})
			if restoreErr != nil {
				return restoreErr
			}
		}
		if len(forgotten) == 0 {
			return nil
		}
		return queries.DeleteWorksWatched(ctx, sqlcgen.DeleteWorksWatchedParams{
			UserID: userID, WorkIdsJSON: string(forgottenJSON),
		})
	})
	if err != nil {
		return fmt.Errorf("put back user %d's marks of %d titles: %w", userID, len(states), err)
	}
	return nil
}

// checkRestored is nil for a state an undo may put back as of now: no time to come, no count below
// none, no source there is not.
func checkRestored(state WatchedState, now int64) error {
	for _, at := range []*int64{state.WatchedAt, state.MarkedAt, state.LastWatchedAt, state.UnmarkedAt} {
		if at != nil && *at > now {
			return fmt.Errorf("%w: title %d at %d, after now", ErrBadWatchedState, state.TitleID, *at)
		}
	}
	if state.PlayCount < 0 {
		return fmt.Errorf("%w: title %d counted %d times", ErrBadWatchedState, state.TitleID, state.PlayCount)
	}
	switch state.Source {
	case "", SourcePlay, SourceHand, SourceTrakt:
		return nil
	}
	return fmt.Errorf("%w: title %d with an unknown source", ErrBadWatchedState, state.TitleID)
}

// restoredRow is a state as RestoreWorksWatched takes it. One given by a client from before the play
// count, a watched mark with no count, counts one watch, its first, by hand.
func restoredRow(state WatchedState) [7]any {
	count, last, source := state.PlayCount, state.LastWatchedAt, any(state.Source)
	if state.WatchedAt != nil && count == 0 {
		count = 1
	}
	if state.WatchedAt != nil && last == nil {
		last = state.WatchedAt
	}
	if state.Source == "" {
		source = nil
		if state.WatchedAt != nil {
			source = SourceHand
		}
	}
	if state.WatchedAt == nil {
		count, last, source = 0, nil, nil
	}
	return [7]any{state.TitleID, state.WatchedAt, state.MarkedAt, count, last, source, state.UnmarkedAt}
}

// KeepWatchedFromTrakt marks userID's titles watched by the history read from their own Trakt
// (plans/trakt.md, stage c), as of now: those it matches by their own ids, only adding, counting the
// higher of the two counts, and none of a play before the title was last marked unwatched here. It
// is the import's one writer of the watched marks, which the playback package alone writes (the
// audit's finding 4), called in the trakt package's transaction.
func KeepWatchedFromTrakt(ctx context.Context, queries *sqlcgen.Queries, userID, now int64) error {
	err := queries.KeepWatchedFromTrakt(ctx, sqlcgen.KeepWatchedFromTraktParams{UserID: userID, Now: now})
	if err != nil {
		return fmt.Errorf("mark user %d's titles watched by their Trakt: %w", userID, err)
	}
	return nil
}

// keepWatchedByPlay makes the titles playback's file is filed as watched by its person, at
// watchedAt, and counts the watch once for the playback, by when it started (D610 §4), when the report
// played it to its finish (D370 §1): to its end, or to library's IsFinished, its
// credits' start where they are known, else past finishedAfterPercent of a known length (D615). A
// report of unattended watching makes nothing watched; nor does a position in a file of unknown
// length and unknown credits, which only its end does.
func (service *Service) keepWatchedByPlay(
	ctx context.Context, queries *sqlcgen.Queries, userID, watchedAt int64, playback tokenPlayback, report Report,
) error {
	fileID := playback.fileID
	for _, span := range report.Spans {
		if span.IsUnattended {
			return nil
		}
	}
	isFinished := false
	for _, event := range report.Events {
		isFinished = isFinished || event.Kind == EventCompleted
	}
	if !isFinished {
		durationMs, err := store.OrNotFound(queries.GetFileDuration(ctx, fileID))
		if err != nil && !errors.Is(err, store.ErrNotFound) {
			return fmt.Errorf("read file %d's length: %w", fileID, err)
		}
		thresholds, err := library.ReadResumeThresholds(ctx, service.settings)
		if err != nil {
			return err
		}
		credits, err := library.ReadCreditsStarts(ctx, queries, []int64{fileID})
		if err != nil {
			return err
		}
		isFinished = thresholds.IsFinished(report.PositionMs, credits.EndOf(fileID, durationMs))
	}
	if !isFinished {
		return nil
	}
	err := queries.MarkWatchedByPlay(ctx, sqlcgen.MarkWatchedByPlayParams{
		UserID: userID, WatchedAt: watchedAt, FileID: fileID, PlaybackStartedAt: playback.startedAt.UnixMilli(),
	})
	if err != nil {
		return fmt.Errorf("mark file %d's titles watched for user %d: %w", fileID, userID, err)
	}
	return nil
}
