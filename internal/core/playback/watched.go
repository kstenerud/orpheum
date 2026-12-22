// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// WatchedState is a title's watched mark as it stood for a person (D370): when it became watched, nil
// while it is not, and when they last marked it by hand, nil for never. Both nil is no mark at all.
// How many times it was watched is its plays (D622 §6): PlayIDs are the ids of the live plays the
// person held of it, which an Undo makes its plays again: a play the mark retired as unwatched
// comes back as it was, one the mark added goes. An Undo names plays by id alone, so no client
// gives a play's time, way or entry at Trakt. Left nil by a client before them, a watched title's
// plays stay as they are, and one that holds none gains a play by hand at WatchedAt.
type WatchedState struct {
	TitleID   int64
	WatchedAt *int64
	MarkedAt  *int64
	PlayIDs   []int64
}

// HowCarried is a play carried from a watched mark when the plays began (migration 0110), whose way
// the mark never said.
const HowCarried = "carried"

// How a play came (work_play.how, D622 settled list): by playing, by hand, or first seen at Trakt.
const (
	SourcePlay  = "play"
	SourceHand  = "hand"
	SourceTrakt = "trakt"
)

// ErrBadWatchedState is an undo that cannot be true: a time to come, a play of a title not watched,
// a play that is not the person's of that title, live or retired by a mark unwatched, or one whose
// entry at Trakt another live play holds.
var ErrBadWatchedState = errors.New("a watched mark cannot be put back as it is given")

// MarkWatched marks titleIDs watched, or unwatched, by hand for userID (D370 §4), and returns each
// one's mark as it stood before, which RestoreWatched puts back: an undo, not a question. Marked
// watched, a title is watched from now unless it already was; marked unwatched, it is as never
// watched; either way the positions in its files watched before now are no longer where it resumes.
// Its plays follow (D622 §3, §6): marked watched, a title that holds none gains one by hand, now;
// marked unwatched, every play of it is retired as unwatched (D622 settled list). The caller says
// which titles the person may mark (library.TitleToMark, library.EpisodesToMark).
func (service *Service) MarkWatched(
	ctx context.Context, userID int64, titleIDs []int64, isWatched bool,
) ([]WatchedState, error) {
	encoded, err := json.Marshal(titleIDs)
	if err != nil {
		return nil, fmt.Errorf("encode %d title ids: %w", len(titleIDs), err)
	}
	now := service.clock.Now().UnixMilli()
	isTraktOn, err := service.isTraktOn(ctx)
	if err != nil {
		return nil, err
	}
	var before []WatchedState
	err = service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		states, plays, readErr := readStatesBefore(ctx, queries, userID, titleIDs, string(encoded))
		if readErr != nil {
			return readErr
		}
		before = states
		marked := handMark{
			userID: userID, titleIDs: titleIDs, encoded: string(encoded), now: now,
			isTraktOn: isTraktOn,
		}
		if isWatched {
			return markHandWatched(ctx, queries, marked, plays)
		}
		return markHandUnwatched(ctx, queries, marked)
	})
	if err != nil {
		return nil, fmt.Errorf("mark %d titles watched (%t) for user %d: %w", len(titleIDs), isWatched, userID, err)
	}
	return before, nil
}

// handMark is a mark by hand of titleIDs (encoded, as JSON) by userID, now, and whether Trakt is on.
type handMark struct {
	userID    int64
	titleIDs  []int64
	encoded   string
	now       int64
	isTraktOn bool
}

// readStatesBefore reads userID's marks and plays of titleIDs (encoded, as JSON) before a mark by
// hand changes them: the states its undo puts back, and the plays.
func readStatesBefore(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, titleIDs []int64, encoded string,
) ([]WatchedState, []sqlcgen.ListWorkPlaysOfWorksRow, error) {
	rows, err := queries.ListWorksWatched(ctx, sqlcgen.ListWorksWatchedParams{
		WorkIdsJSON: encoded, UserID: userID,
	})
	if err != nil {
		return nil, nil, fmt.Errorf("read user %d's marks of %d titles: %w", userID, len(titleIDs), err)
	}
	plays, err := queries.ListWorkPlaysOfWorks(ctx, sqlcgen.ListWorkPlaysOfWorksParams{
		WorkIdsJSON: encoded, UserID: userID,
	})
	if err != nil {
		return nil, nil, fmt.Errorf("read user %d's plays of %d titles: %w", userID, len(titleIDs), err)
	}
	return statesBefore(titleIDs, rows, plays), plays, nil
}

// markHandWatched marks the titles watched now, gives each that held none of before a play by hand,
// and queues those for the person's Trakt when it is on.
func markHandWatched(
	ctx context.Context, queries *sqlcgen.Queries, marked handMark, before []sqlcgen.ListWorkPlaysOfWorksRow,
) error {
	err := queries.MarkWorksWatched(ctx, sqlcgen.MarkWorksWatchedParams{
		UserID: marked.userID, MarkedAtMs: marked.now, WorkIdsJSON: marked.encoded,
	})
	if err != nil {
		return fmt.Errorf("mark user %d's titles watched: %w", marked.userID, err)
	}
	err = queries.InsertHandPlays(ctx, sqlcgen.InsertHandPlaysParams{
		UserID: marked.userID, PlayedAtMs: marked.now, WorkIdsJSON: marked.encoded,
	})
	if err != nil {
		return fmt.Errorf("keep user %d's plays by hand: %w", marked.userID, err)
	}
	if !marked.isTraktOn {
		return nil
	}
	return queueHandPlays(ctx, queries, marked.userID, marked.encoded, before)
}

// markHandUnwatched marks the titles unwatched now, retires every live play of them as unwatched,
// and queues the removal of each at the person's Trakt when it is on.
func markHandUnwatched(ctx context.Context, queries *sqlcgen.Queries, marked handMark) error {
	err := queries.MarkWorksUnwatched(ctx, sqlcgen.MarkWorksUnwatchedParams{
		UserID: marked.userID, MarkedAtMs: marked.now, WorkIdsJSON: marked.encoded,
	})
	if err != nil {
		return fmt.Errorf("mark user %d's titles unwatched: %w", marked.userID, err)
	}
	err = queries.RetireWorkPlaysOfWorks(ctx, sqlcgen.RetireWorkPlaysOfWorksParams{
		RemovedAtMs: marked.now, UserID: marked.userID, WorkIdsJSON: marked.encoded,
	})
	if err != nil {
		return fmt.Errorf("retire user %d's plays of the titles: %w", marked.userID, err)
	}
	if !marked.isTraktOn {
		return nil
	}
	return queueTraktTitleRemoves(ctx, queries, marked.userID, marked.titleIDs, marked.now)
}

// queueHandPlays queues for userID's Trakt, as history adds at their own time, the plays by hand a
// mark watched gave the titles of titleIDsJSON, which held plays before it (D622 §2).
func queueHandPlays(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, titleIDsJSON string,
	before []sqlcgen.ListWorkPlaysOfWorksRow,
) error {
	after, err := queries.ListWorkPlaysOfWorks(ctx, sqlcgen.ListWorkPlaysOfWorksParams{
		WorkIdsJSON: titleIDsJSON, UserID: userID,
	})
	if err != nil {
		return fmt.Errorf("read user %d's plays by hand: %w", userID, err)
	}
	for _, play := range after {
		if slices.ContainsFunc(before, func(held sqlcgen.ListWorkPlaysOfWorksRow) bool { return held.ID == play.ID }) {
			continue
		}
		err = queueTraktWrite(ctx, queries, sqlcgen.InsertTraktWriteParams{
			UserID: userID, WorkID: play.WorkID, Action: TraktAdd, PlayID: &play.ID, MadeAtMs: play.PlayedAtMs,
			Via: TraktViaHistory,
		})
		if err != nil {
			return err
		}
	}
	return nil
}

// statesBefore are each title's state as rows and plays read it, one with no row none.
func statesBefore(
	titleIDs []int64, rows []sqlcgen.ListWorksWatchedRow, plays []sqlcgen.ListWorkPlaysOfWorksRow,
) []WatchedState {
	byID := map[int64]sqlcgen.ListWorksWatchedRow{}
	for _, row := range rows {
		byID[row.WorkID] = row
	}
	playsByID := map[int64][]int64{}
	for _, play := range plays {
		playsByID[play.WorkID] = append(playsByID[play.WorkID], play.ID)
	}
	states := make([]WatchedState, 0, len(titleIDs))
	for _, id := range titleIDs {
		row := byID[id]
		state := WatchedState{
			TitleID: id, WatchedAt: row.WatchedAtMs, MarkedAt: row.MarkedAtMs, PlayIDs: playsByID[id],
		}
		if state.PlayIDs == nil {
			state.PlayIDs = []int64{}
		}
		states = append(states, state)
	}
	return states
}

// RestoreWatched puts userID's marks of titles back as states give them: MarkWatched's undo. A state
// with neither time forgets the title's mark; a time to come is ErrBadWatchedState. Each title's live
// plays become those the state names (D622 §6): an unwatch's Undo brings back the plays it retired,
// as they were, and a mark watched's Undo deletes the play it added. It changes only the person's own
// marks and plays, so it asks nothing of the titles but that they are titles one marks.
func (service *Service) RestoreWatched(ctx context.Context, userID int64, states []WatchedState) error {
	now := service.clock.Now().UnixMilli()
	isTraktOn, err := service.isTraktOn(ctx)
	if err != nil {
		return err
	}
	var kept [][3]any
	var forgotten []int64
	for _, state := range states {
		if badErr := checkRestored(state, now); badErr != nil {
			return badErr
		}
		if state.WatchedAt == nil && state.MarkedAt == nil {
			forgotten = append(forgotten, state.TitleID)
			continue
		}
		kept = append(kept, [3]any{state.TitleID, state.WatchedAt, state.MarkedAt})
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
		return restorePlays(ctx, queries, userID, states, restoredAt{now: now, isTraktOn: isTraktOn})
	})
	if err != nil {
		return fmt.Errorf("put back user %d's marks of %d titles: %w", userID, len(states), err)
	}
	return nil
}

// checkRestored is nil for a state an undo may put back as of now: no time to come, and plays only of
// a title watched.
func checkRestored(state WatchedState, now int64) error {
	for _, at := range []*int64{state.WatchedAt, state.MarkedAt} {
		if at != nil && *at > now {
			return fmt.Errorf("%w: title %d at %d, after now", ErrBadWatchedState, state.TitleID, *at)
		}
	}
	if state.WatchedAt == nil && len(state.PlayIDs) > 0 {
		return fmt.Errorf("%w: title %d holds plays and is not watched", ErrBadWatchedState, state.TitleID)
	}
	return nil
}

// keepWatchedByPlay makes the titles playback's file is filed as watched by its person, at
// watchedAt, and gives it a play once for the playback, by when it started (D622 §6), when the report
// played it to its finish (D370 §1): to its end, or to library's IsFinished, its
// credits' start where they are known, else past finishedAfterPercent of a known length (D615). A
// report of unattended watching makes nothing watched; nor does a position in a file of unknown
// length and unknown credits, which only its end does.
func (service *Service) keepWatchedByPlay(
	ctx context.Context, queries *sqlcgen.Queries, userID, watchedAt int64, playback tokenPlayback, report Report,
) error {
	for _, span := range report.Spans {
		if span.IsUnattended {
			return nil
		}
	}
	isFinished, durationMs, err := service.isPlayedToFinish(ctx, queries, playback.fileID, report)
	if err != nil || !isFinished {
		return err
	}
	counted, err := queries.MarkWatchedByPlay(ctx, sqlcgen.MarkWatchedByPlayParams{
		UserID: userID, WatchedAtMs: watchedAt, FileID: playback.fileID,
		PlaybackStartedAtMs: playback.startedAt.UnixMilli(),
	})
	if err != nil {
		return fmt.Errorf("mark file %d's titles watched for user %d: %w", playback.fileID, userID, err)
	}
	isTraktOn, err := service.isTraktOn(ctx)
	if err != nil {
		return err
	}
	// Each watch counted is a play held (D622 §6), written with the count so the two never part, and
	// queued for the person's Trakt as a stop at their real progress (§2).
	progress := TraktProgress(report.PositionMs, durationMs)
	for _, titleID := range counted {
		err = holdPlay(ctx, queries, sqlcgen.InsertTraktWriteParams{
			UserID: userID, WorkID: titleID, Action: TraktAdd, MadeAtMs: watchedAt, ProgressPercent: &progress,
			Via: TraktViaScrobble,
		}, isTraktOn)
		if err != nil {
			return err
		}
	}
	return nil
}

// isPlayedToFinish is whether report played fileID to its finish (keepWatchedByPlay), and the
// file's length, 0 where it is not known.
func (service *Service) isPlayedToFinish(
	ctx context.Context, queries *sqlcgen.Queries, fileID int64, report Report,
) (bool, int64, error) {
	durationMs, err := store.OrNotFound(queries.GetFileDuration(ctx, fileID))
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		return false, 0, fmt.Errorf("read file %d's length: %w", fileID, err)
	}
	for _, event := range report.Events {
		if event.Kind == EventCompleted {
			return true, durationMs, nil
		}
	}
	thresholds, err := library.ReadResumeThresholds(ctx, service.settings)
	if err != nil {
		return false, 0, err
	}
	credits, err := library.ReadCreditsStarts(ctx, queries, []int64{fileID})
	if err != nil {
		return false, 0, err
	}
	// Whether the title is watched does not say where a file is finished: this decides the mark itself,
	// and IsFinished reads no mark (D641 leaves watching by playing as D615 has it).
	return thresholds.IsFinished(report.PositionMs, credits.EndOf(fileID, durationMs, false)), durationMs, nil
}

// holdPlay keeps a play of a watch counted, at write's time, and queues write, its add, for the
// person's Trakt when it is on.
func holdPlay(
	ctx context.Context, queries *sqlcgen.Queries, write sqlcgen.InsertTraktWriteParams, isTraktOn bool,
) error {
	playID, err := queries.InsertWorkPlay(ctx, sqlcgen.InsertWorkPlayParams{
		UserID: write.UserID, WorkID: write.WorkID, PlayedAtMs: write.MadeAtMs, How: SourcePlay,
	})
	if err != nil {
		return fmt.Errorf("keep user %d's play of title %d: %w", write.UserID, write.WorkID, err)
	}
	if !isTraktOn {
		return nil
	}
	write.PlayID = &playID
	return queueTraktWrite(ctx, queries, write)
}

// restoredAt is when an undo puts marks back, and whether Trakt is on then.
type restoredAt struct {
	now       int64
	isTraktOn bool
}

// restorePlays makes each title's live plays held by userID those states name (RestoreWatched),
// changing only what differs: a live play named stays, one not named goes (dropUnkeptPlays), and one
// named and not live is brought back as it was, if it is userID's play of that title retired by a
// mark unwatched and no live play holds its entry at Trakt; else ErrBadWatchedState. A state from a
// client before PlayIDs keeps a watched title's plays, or gives one that holds none a play by hand
// at WatchedAt.
func restorePlays(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, states []WatchedState, when restoredAt,
) error {
	titleIDs := make([]int64, 0, len(states))
	var named []int64
	for _, state := range states {
		titleIDs = append(titleIDs, state.TitleID)
		named = append(named, state.PlayIDs...)
	}
	held, err := livePlaysOf(ctx, queries, userID, titleIDs)
	if err != nil {
		return err
	}
	byID, err := playsNamed(ctx, queries, userID, named)
	if err != nil {
		return err
	}
	for _, state := range states {
		plays := held[state.TitleID]
		isKept, keepErr := keptPlays(ctx, queries, userID, state, plays, byID)
		if keepErr != nil {
			return keepErr
		}
		if dropErr := dropUnkeptPlays(ctx, queries, userID, plays, isKept, when); dropErr != nil {
			return dropErr
		}
	}
	return nil
}

// keptPlays says which of plays, a title's live plays, state keeps, bringing back each it names that
// is not live (bringBackUnwatched).
func keptPlays(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, state WatchedState,
	plays []sqlcgen.ListWorkPlaysOfWorksRow, byID map[int64]sqlcgen.ListWorkPlaysByIDRow,
) ([]bool, error) {
	isKept := make([]bool, len(plays))
	if state.PlayIDs == nil {
		return isKept, keepPlaysOfOldClient(ctx, queries, userID, state, plays, isKept)
	}
	for _, playID := range state.PlayIDs {
		index := slices.IndexFunc(plays, func(play sqlcgen.ListWorkPlaysOfWorksRow) bool { return play.ID == playID })
		if index >= 0 {
			isKept[index] = true
			continue
		}
		if err := bringBackUnwatched(ctx, queries, userID, state.TitleID, byID[playID], playID); err != nil {
			return nil, err
		}
	}
	return isKept, nil
}

// livePlaysOf are userID's live plays of titleIDs, by title.
func livePlaysOf(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, titleIDs []int64,
) (map[int64][]sqlcgen.ListWorkPlaysOfWorksRow, error) {
	encoded, err := json.Marshal(titleIDs)
	if err != nil {
		return nil, fmt.Errorf("encode %d title ids: %w", len(titleIDs), err)
	}
	rows, err := queries.ListWorkPlaysOfWorks(ctx, sqlcgen.ListWorkPlaysOfWorksParams{
		WorkIdsJSON: string(encoded), UserID: userID,
	})
	if err != nil {
		return nil, fmt.Errorf("read user %d's plays of %d titles: %w", userID, len(titleIDs), err)
	}
	held := map[int64][]sqlcgen.ListWorkPlaysOfWorksRow{}
	for _, row := range rows {
		held[row.WorkID] = append(held[row.WorkID], row)
	}
	return held, nil
}

// playsNamed are the plays of userID among playIDs, live or retired, by id; another person's play is
// not among them.
func playsNamed(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, playIDs []int64,
) (map[int64]sqlcgen.ListWorkPlaysByIDRow, error) {
	byID := map[int64]sqlcgen.ListWorkPlaysByIDRow{}
	if len(playIDs) == 0 {
		return byID, nil
	}
	encoded, err := json.Marshal(playIDs)
	if err != nil {
		return nil, fmt.Errorf("encode %d play ids: %w", len(playIDs), err)
	}
	rows, err := queries.ListWorkPlaysByID(ctx, sqlcgen.ListWorkPlaysByIDParams{
		PlayIdsJSON: string(encoded), UserID: userID,
	})
	if err != nil {
		return nil, fmt.Errorf("read user %d's %d plays: %w", userID, len(playIDs), err)
	}
	for _, row := range rows {
		byID[row.ID] = row
	}
	return byID, nil
}

// keepPlaysOfOldClient applies a state from a client before PlayIDs: a watched title keeps its live
// plays, and gains one by hand at WatchedAt where it holds none; one not watched keeps none.
func keepPlaysOfOldClient(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, state WatchedState,
	plays []sqlcgen.ListWorkPlaysOfWorksRow, isKept []bool,
) error {
	if state.WatchedAt == nil {
		return nil
	}
	for index := range isKept {
		isKept[index] = true
	}
	if len(plays) > 0 {
		return nil
	}
	_, err := queries.InsertWorkPlay(ctx, sqlcgen.InsertWorkPlayParams{
		UserID: userID, WorkID: state.TitleID, PlayedAtMs: *state.WatchedAt, How: SourceHand,
	})
	if err != nil {
		return fmt.Errorf("give user %d's title %d a play by hand: %w", userID, state.TitleID, err)
	}
	return nil
}

// bringBackUnwatched brings back play playID, which an undo names for titleID and which is not live:
// it must be userID's play of titleID retired by a mark unwatched, whose entry at Trakt no live play
// holds, or the undo is ErrBadWatchedState. A play retired as gone or superseded never comes back so.
func bringBackUnwatched(
	ctx context.Context, queries *sqlcgen.Queries, userID, titleID int64, play sqlcgen.ListWorkPlaysByIDRow,
	playID int64,
) error {
	if play.ID != playID || play.WorkID != titleID || play.RemovedWhy == nil || *play.RemovedWhy != RetiredUnwatched {
		return fmt.Errorf("%w: play %d is not one a mark unwatched took of title %d",
			ErrBadWatchedState, playID, titleID)
	}
	if play.TraktHistoryID != nil {
		_, err := store.OrNotFound(queries.GetWorkPlayByTraktHistoryID(ctx,
			sqlcgen.GetWorkPlayByTraktHistoryIDParams{UserID: userID, TraktHistoryID: play.TraktHistoryID}))
		if err == nil {
			return fmt.Errorf("%w: play %d's entry %d at Trakt is held by another play",
				ErrBadWatchedState, playID, *play.TraktHistoryID)
		}
		if !errors.Is(err, store.ErrNotFound) {
			return fmt.Errorf("read user %d's play of entry %d at Trakt: %w", userID, *play.TraktHistoryID, err)
		}
	}
	if err := queries.UnretireWorkPlay(ctx, sqlcgen.UnretireWorkPlayParams{ID: playID, UserID: userID}); err != nil {
		return fmt.Errorf("bring back user %d's play %d: %w", userID, playID, err)
	}
	return nil
}

// dropUnkeptPlays deletes each of plays an undo does not keep: a play a mark watched added, never a
// watch, so deleted rather than retired. One Trakt holds is removed there by its entry; one whose add
// waits with its outcome unknown has what it may have left there removed
// (queueTraktRemoveOfUncertainAdd), before the delete takes the add with it.
func dropUnkeptPlays(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, plays []sqlcgen.ListWorkPlaysOfWorksRow,
	isKept []bool, when restoredAt,
) error {
	for index, play := range plays {
		if isKept[index] {
			continue
		}
		if play.TraktHistoryID == nil && when.isTraktOn {
			if err := queueTraktRemoveOfUncertainAdd(ctx, queries, play.ID, when.now); err != nil {
				return err
			}
		}
		err := queries.DeleteWorkPlay(ctx, sqlcgen.DeleteWorkPlayParams{ID: play.ID, UserID: userID})
		if err != nil {
			return fmt.Errorf("delete user %d's play %d: %w", userID, play.ID, err)
		}
		if play.TraktHistoryID == nil || !when.isTraktOn {
			continue
		}
		err = queueTraktWrite(ctx, queries, sqlcgen.InsertTraktWriteParams{
			UserID: userID, WorkID: play.WorkID, Action: TraktRemove, MadeAtMs: when.now, Via: TraktViaHistory,
			TraktHistoryID: play.TraktHistoryID,
		})
		if err != nil {
			return err
		}
	}
	return nil
}
