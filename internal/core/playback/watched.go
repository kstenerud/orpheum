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
// UnmarkedAt when it was last marked unwatched, before which no watch at Trakt counts. Plays are
// the plays the person held of it (D622 §6), which an Undo puts back as they were; nil, from a client
// before them, leaves a watched title's plays as they are and gives one that holds none a play by
// hand at WatchedAt.
type WatchedState struct {
	TitleID       int64
	WatchedAt     *int64
	MarkedAt      *int64
	PlayCount     int64
	LastWatchedAt *int64
	Source        string
	UnmarkedAt    *int64
	Plays         []HeldPlay
}

// HeldPlay is one play a person holds of a title (D622 §4, §6): when, by its source's clock, how it
// came (SourcePlay, SourceHand, SourceTrakt, HowCarried), and the entry at Trakt that holds it with
// Trakt's time for it, nil for none.
type HeldPlay struct {
	PlayedAt       int64
	How            string
	TraktHistoryID *int64
	TraktWatchedAt *int64
}

// HowCarried is a play carried from a watched mark when the plays began (migration 0110), whose way
// the mark never said.
const HowCarried = "carried"

// How a title's last watch came (plans/trakt.md, the audit's finding 4): only one by playing is
// sent to Trakt.
const (
	SourcePlay  = "play"
	SourceHand  = "hand"
	SourceTrakt = "trakt"
)

// ErrBadWatchedState is an undo that cannot be true: a time to come, a count below none, a source
// there is not, a play of a title not watched, or an entry at Trakt another title's play holds.
var ErrBadWatchedState = errors.New("a watched mark cannot be put back as it is given")

// MarkWatched marks titleIDs watched, or unwatched, by hand for userID (D370 §4), and returns each
// one's mark as it stood before, which RestoreWatched puts back: an undo, not a question. Marked
// watched, a title is watched from now unless it already was; marked unwatched, it is as never
// watched; either way the positions in its files watched before now are no longer where it resumes.
// Its plays follow (D622 §3, §6): marked watched, a title that holds none gains one by hand, now;
// marked unwatched, every play of it goes. The caller says which titles the person may mark
// (library.TitleToMark, library.EpisodesToMark).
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
		plays, readErr := queries.ListWorkPlaysOfWorks(ctx, sqlcgen.ListWorkPlaysOfWorksParams{
			WorkIdsJSON: string(encoded), UserID: userID,
		})
		if readErr != nil {
			return readErr
		}
		before = statesBefore(titleIDs, rows, plays)
		if isWatched {
			markErr := queries.MarkWorksWatched(ctx, sqlcgen.MarkWorksWatchedParams{
				UserID: userID, MarkedAt: now, WorkIdsJSON: string(encoded),
			})
			if markErr != nil {
				return markErr
			}
			return queries.InsertHandPlays(ctx, sqlcgen.InsertHandPlaysParams{
				UserID: userID, PlayedAt: now, WorkIdsJSON: string(encoded),
			})
		}
		markErr := queries.MarkWorksUnwatched(ctx, sqlcgen.MarkWorksUnwatchedParams{
			UserID: userID, MarkedAt: now, WorkIdsJSON: string(encoded),
		})
		if markErr != nil {
			return markErr
		}
		return queries.DeleteWorkPlaysOfWorks(ctx, sqlcgen.DeleteWorkPlaysOfWorksParams{
			UserID: userID, WorkIdsJSON: string(encoded),
		})
	})
	if err != nil {
		return nil, fmt.Errorf("mark %d titles watched (%t) for user %d: %w", len(titleIDs), isWatched, userID, err)
	}
	return before, nil
}

// statesBefore are each title's state as rows and plays read it, one with no row none.
func statesBefore(
	titleIDs []int64, rows []sqlcgen.ListWorksWatchedRow, plays []sqlcgen.ListWorkPlaysOfWorksRow,
) []WatchedState {
	byID := map[int64]sqlcgen.ListWorksWatchedRow{}
	for _, row := range rows {
		byID[row.WorkID] = row
	}
	playsByID := map[int64][]HeldPlay{}
	for _, play := range plays {
		playsByID[play.WorkID] = append(playsByID[play.WorkID], HeldPlay{
			PlayedAt: play.PlayedAt, How: play.How, TraktHistoryID: play.TraktHistoryID,
			TraktWatchedAt: play.TraktWatchedAt,
		})
	}
	states := make([]WatchedState, 0, len(titleIDs))
	for _, id := range titleIDs {
		row := byID[id]
		state := WatchedState{
			TitleID: id, WatchedAt: row.WatchedAt, MarkedAt: row.MarkedAt, PlayCount: row.PlayCount,
			LastWatchedAt: row.LastWatchedAt, UnmarkedAt: row.UnmarkedAt, Plays: playsByID[id],
		}
		if state.Plays == nil {
			state.Plays = []HeldPlay{}
		}
		if row.Source != nil {
			state.Source = *row.Source
		}
		states = append(states, state)
	}
	return states
}

// RestoreWatched puts userID's marks of titles back as states give them: MarkWatched's undo. A state
// with neither time forgets the title's mark; a time to come is ErrBadWatchedState. Each title's plays
// become the state's (D622 §6): an unwatch's Undo puts back the plays it removed, with their times,
// how they came and their entries at Trakt, and a mark watched's Undo removes the play it added. It
// changes only the person's own marks and plays, so it asks nothing of the titles but that they are
// titles one marks.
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
		if len(forgotten) > 0 {
			deleteErr := queries.DeleteWorksWatched(ctx, sqlcgen.DeleteWorksWatchedParams{
				UserID: userID, WorkIdsJSON: string(forgottenJSON),
			})
			if deleteErr != nil {
				return deleteErr
			}
		}
		return restorePlays(ctx, queries, userID, states)
	})
	if err != nil {
		return fmt.Errorf("put back user %d's marks of %d titles: %w", userID, len(states), err)
	}
	return nil
}

// checkRestored is nil for a state an undo may put back as of now: no time to come, no count below
// none, no source there is not, and plays only of a title watched, each played by now in a way there
// is, in an entry at Trakt there can be.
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
	default:
		return fmt.Errorf("%w: title %d with an unknown source", ErrBadWatchedState, state.TitleID)
	}
	if state.WatchedAt == nil && len(state.Plays) > 0 {
		return fmt.Errorf("%w: title %d holds plays and is not watched", ErrBadWatchedState, state.TitleID)
	}
	for _, play := range state.Plays {
		if play.PlayedAt > now {
			return fmt.Errorf("%w: title %d played at %d, after now", ErrBadWatchedState, state.TitleID, play.PlayedAt)
		}
		if play.TraktHistoryID != nil && *play.TraktHistoryID <= 0 {
			return fmt.Errorf("%w: title %d played in no entry at Trakt", ErrBadWatchedState, state.TitleID)
		}
		switch play.How {
		case SourcePlay, SourceHand, SourceTrakt, HowCarried:
		default:
			return fmt.Errorf("%w: title %d played in an unknown way", ErrBadWatchedState, state.TitleID)
		}
	}
	return nil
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
	counted, err := queries.MarkWatchedByPlay(ctx, sqlcgen.MarkWatchedByPlayParams{
		UserID: userID, WatchedAt: watchedAt, FileID: fileID, PlaybackStartedAt: playback.startedAt.UnixMilli(),
	})
	if err != nil {
		return fmt.Errorf("mark file %d's titles watched for user %d: %w", fileID, userID, err)
	}
	// Each watch counted is a play held (D622 §6), written with the count so the two never part.
	for _, titleID := range counted {
		_, err = queries.InsertWorkPlay(ctx, sqlcgen.InsertWorkPlayParams{
			UserID: userID, WorkID: titleID, PlayedAt: watchedAt, How: SourcePlay,
		})
		if err != nil {
			return fmt.Errorf("keep user %d's play of title %d: %w", userID, titleID, err)
		}
	}
	return nil
}

// restorePlays makes each title's plays held by userID those states give (RestoreWatched), changing
// only what differs: a play held as given stays, one not given goes, one given and not held is put
// back. An entry at Trakt that another title's play holds is ErrBadWatchedState.
func restorePlays(ctx context.Context, queries *sqlcgen.Queries, userID int64, states []WatchedState) error {
	titleIDs := make([]int64, 0, len(states))
	for _, state := range states {
		titleIDs = append(titleIDs, state.TitleID)
	}
	encoded, err := json.Marshal(titleIDs)
	if err != nil {
		return fmt.Errorf("encode %d title ids: %w", len(titleIDs), err)
	}
	rows, err := queries.ListWorkPlaysOfWorks(ctx, sqlcgen.ListWorkPlaysOfWorksParams{
		WorkIdsJSON: string(encoded), UserID: userID,
	})
	if err != nil {
		return fmt.Errorf("read user %d's plays of %d titles: %w", userID, len(titleIDs), err)
	}
	held := map[int64][]sqlcgen.ListWorkPlaysOfWorksRow{}
	for _, row := range rows {
		held[row.WorkID] = append(held[row.WorkID], row)
	}
	var restored []titlePlay
	for _, state := range states {
		plays := held[state.TitleID]
		isKept := make([]bool, len(plays))
		for _, given := range playsGiven(state, plays) {
			if index := unkeptSamePlay(plays, isKept, given); index >= 0 {
				isKept[index] = true
				continue
			}
			restored = append(restored, titlePlay{titleID: state.TitleID, play: given})
		}
		for index, play := range plays {
			if isKept[index] {
				continue
			}
			err := queries.DeleteWorkPlay(ctx, sqlcgen.DeleteWorkPlayParams{ID: play.ID, UserID: userID})
			if err != nil {
				return fmt.Errorf("delete user %d's play %d: %w", userID, play.ID, err)
			}
		}
	}
	return putPlaysBack(ctx, queries, userID, restored)
}

// playsGiven are the plays a state gives its title, which holds held: its Plays, or, from a client
// before them (nil), the plays held of a watched title, one by hand at WatchedAt where it holds none,
// and none of a title not watched.
func playsGiven(state WatchedState, held []sqlcgen.ListWorkPlaysOfWorksRow) []HeldPlay {
	switch {
	case state.Plays != nil:
		return state.Plays
	case state.WatchedAt == nil:
		return nil
	case len(held) == 0:
		return []HeldPlay{{PlayedAt: *state.WatchedAt, How: SourceHand}}
	}
	plays := make([]HeldPlay, 0, len(held))
	for _, row := range held {
		plays = append(plays, HeldPlay{
			PlayedAt: row.PlayedAt, How: row.How, TraktHistoryID: row.TraktHistoryID,
			TraktWatchedAt: row.TraktWatchedAt,
		})
	}
	return plays
}

// unkeptSamePlay is the index of a play of plays not yet kept that holds given as it is given: its
// time, how it came and its entry at Trakt; -1 for none.
func unkeptSamePlay(plays []sqlcgen.ListWorkPlaysOfWorksRow, isKept []bool, given HeldPlay) int {
	for index, play := range plays {
		if !isKept[index] && play.PlayedAt == given.PlayedAt && play.How == given.How &&
			sameOrBothNone(play.TraktHistoryID, given.TraktHistoryID) &&
			sameOrBothNone(play.TraktWatchedAt, given.TraktWatchedAt) {
			return index
		}
	}
	return -1
}

// sameOrBothNone is whether two optional values are the same, none being the same as none.
func sameOrBothNone(one, other *int64) bool {
	return (one == nil && other == nil) || (one != nil && other != nil && *one == *other)
}

// titlePlay is a play of a title.
type titlePlay struct {
	titleID int64
	play    HeldPlay
}

// putPlaysBack inserts the plays restored, unless an entry at Trakt one names is held by a play still
// here, of another title.
func putPlaysBack(ctx context.Context, queries *sqlcgen.Queries, userID int64, restored []titlePlay) error {
	if len(restored) == 0 {
		return nil
	}
	rows := make([][5]any, 0, len(restored))
	for _, each := range restored {
		play := each.play
		rows = append(rows, [5]any{each.titleID, play.PlayedAt, play.How, play.TraktHistoryID, play.TraktWatchedAt})
		if play.TraktHistoryID == nil {
			continue
		}
		_, err := store.OrNotFound(queries.GetWorkPlayByTraktHistoryID(ctx,
			sqlcgen.GetWorkPlayByTraktHistoryIDParams{UserID: userID, TraktHistoryID: play.TraktHistoryID}))
		if err == nil {
			return fmt.Errorf("%w: title %d played in entry %d at Trakt, which another play holds",
				ErrBadWatchedState, each.titleID, *play.TraktHistoryID)
		}
		if !errors.Is(err, store.ErrNotFound) {
			return fmt.Errorf("read user %d's play of entry %d at Trakt: %w", userID, *play.TraktHistoryID, err)
		}
	}
	encoded, err := json.Marshal(rows)
	if err != nil {
		return fmt.Errorf("encode %d plays: %w", len(restored), err)
	}
	if err := queries.RestoreWorkPlays(ctx, sqlcgen.RestoreWorkPlaysParams{
		UserID: userID, PlaysJSON: string(encoded),
	}); err != nil {
		return fmt.Errorf("put back user %d's %d plays: %w", userID, len(restored), err)
	}
	return nil
}
