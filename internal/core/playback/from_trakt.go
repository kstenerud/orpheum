// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"slices"

	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// TraktWatch is a play in a person's history at Trakt, matched to a title here: the title, Trakt's
// id of the play, and when it was watched, in milliseconds.
type TraktWatch struct {
	TitleID   int64
	HistoryID int64
	WatchedAt int64
}

// KeepWatchedFromTrakt marks userID's titles watched by the plays of their own Trakt matched to them
// (D622 §1, §5), as of now: only adding, none of a play to come nor of one at or before the title
// was last marked unwatched here (countedWatches); and holds those plays here, each once
// (keepPlaysFromTrakt). A title whose removal waits in the queue to Trakt is passed over whole, so
// the read does not bring back what the person unmarked before Trakt was told (D622, stage 3). It is
// the import's one writer of the watched marks, which the playback package alone writes (the audit's
// finding 4), called in the trakt package's transaction.
func KeepWatchedFromTrakt(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, watches []TraktWatch, now int64,
) error {
	waiting, err := queries.ListTraktTitlesWaiting(ctx, userID)
	if err != nil {
		return fmt.Errorf("read user %d's titles waiting for Trakt: %w", userID, err)
	}
	isAddWaiting := map[int64]bool{}
	for _, title := range waiting {
		isAddWaiting[title.WorkID] = title.HasAdd == 1
		if title.HasRemove == 1 {
			watches = slices.DeleteFunc(slices.Clone(watches), func(watch TraktWatch) bool {
				return watch.TitleID == title.WorkID
			})
		}
	}
	watches, err = countedWatches(ctx, queries, userID, watches, now)
	if err != nil {
		return err
	}
	rows := make([][3]int64, 0, len(watches))
	for _, watch := range watches {
		rows = append(rows, [3]int64{watch.TitleID, watch.HistoryID, watch.WatchedAt})
	}
	encoded, err := json.Marshal(rows)
	if err != nil {
		return fmt.Errorf("encode user %d's watches at Trakt: %w", userID, err)
	}
	if len(rows) == 0 {
		return nil
	}
	err = queries.KeepWatchedFromTrakt(ctx, sqlcgen.KeepWatchedFromTraktParams{
		UserID: userID, WatchesJSON: string(encoded),
	})
	if err != nil {
		return fmt.Errorf("mark user %d's titles watched by their Trakt: %w", userID, err)
	}
	return keepPlaysFromTrakt(ctx, queries, userID, watches, isAddWaiting)
}

// countedWatches are those of watches that count toward their titles for userID as of now: none to
// come, and none at or before the title was last marked unwatched here (ListWorksWatched's
// unmarked_at), read before they mark anything.
func countedWatches(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, watches []TraktWatch, now int64,
) ([]TraktWatch, error) {
	titleIDs := make([]int64, 0, len(watches))
	for _, watch := range watches {
		titleIDs = append(titleIDs, watch.TitleID)
	}
	encoded, err := json.Marshal(titleIDs)
	if err != nil {
		return nil, fmt.Errorf("encode %d title ids: %w", len(titleIDs), err)
	}
	marks, err := queries.ListWorksWatched(ctx, sqlcgen.ListWorksWatchedParams{
		WorkIdsJSON: string(encoded), UserID: userID,
	})
	if err != nil {
		return nil, fmt.Errorf("read user %d's marks of %d titles: %w", userID, len(titleIDs), err)
	}
	unmarkedAt := map[int64]int64{}
	for _, mark := range marks {
		unmarkedAt[mark.WorkID] = mark.UnmarkedAt
	}
	return slices.DeleteFunc(slices.Clone(watches), func(watch TraktWatch) bool {
		return watch.WatchedAt <= unmarkedAt[watch.TitleID] || watch.WatchedAt > now
	}), nil
}

// keepPlaysFromTrakt makes the plays at Trakt that count toward a title's watched mark (counted by
// countedWatches) plays held
// here (D622 §6), each at Trakt's time for it and referencing its entry (§4), so a read again adds
// none: an entry a play here references is that play, and one nothing references becomes a play.
// A title whose add waits in the queue to Trakt (isAddWaiting) gains none, as the entry nothing
// references may be the add's own, which its send ties to its play.
func keepPlaysFromTrakt(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, watches []TraktWatch, isAddWaiting map[int64]bool,
) error {
	byTitle := map[int64][]TraktWatch{}
	for _, watch := range watches {
		if !slices.ContainsFunc(byTitle[watch.TitleID], func(each TraktWatch) bool {
			return each.HistoryID == watch.HistoryID
		}) {
			byTitle[watch.TitleID] = append(byTitle[watch.TitleID], watch)
		}
	}
	titleIDs := slices.Sorted(maps.Keys(byTitle))
	encoded, err := json.Marshal(titleIDs)
	if err != nil {
		return fmt.Errorf("encode %d title ids: %w", len(titleIDs), err)
	}
	marks, err := queries.ListWorksWatched(ctx, sqlcgen.ListWorksWatchedParams{
		WorkIdsJSON: string(encoded), UserID: userID,
	})
	if err != nil {
		return fmt.Errorf("read user %d's marks of %d titles: %w", userID, len(titleIDs), err)
	}
	plays, err := queries.ListWorkPlaysOfWorks(ctx, sqlcgen.ListWorkPlaysOfWorksParams{
		WorkIdsJSON: string(encoded), UserID: userID,
	})
	if err != nil {
		return fmt.Errorf("read user %d's plays of %d titles: %w", userID, len(titleIDs), err)
	}
	held := map[int64][]int64{} // each title's plays, by their entries at Trakt, 0 for none
	for _, play := range plays {
		held[play.WorkID] = append(held[play.WorkID], ptr.ValueOrZero(play.TraktHistoryID))
	}
	for _, mark := range marks {
		if mark.WatchedAt == nil || isAddWaiting[mark.WorkID] {
			continue
		}
		if err := keepTitlesPlaysFromTrakt(ctx, queries, userID, byTitle[mark.WorkID], held[mark.WorkID]); err != nil {
			return err
		}
	}
	return nil
}

// keepTitlesPlaysFromTrakt holds each play at Trakt of one title watched here that counts toward it
// (counted by countedWatches), oldest first; held are its plays, by
// their entries at Trakt.
func keepTitlesPlaysFromTrakt(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, counted []TraktWatch, held []int64,
) error {
	slices.SortFunc(counted, func(one, other TraktWatch) int {
		return cmp.Or(cmp.Compare(one.WatchedAt, other.WatchedAt), cmp.Compare(one.HistoryID, other.HistoryID))
	})
	for _, watch := range counted {
		if err := keepPlayFromTrakt(ctx, queries, userID, watch, held); err != nil {
			return err
		}
	}
	return nil
}

// keepPlayFromTrakt holds watch as a play of its title, which holds plays held (by their entries),
// unless a live play here already holds its entry: a play retired as unwatched or gone that
// references it comes back as it was, else a new play from Trakt is made (D622 settled list).
func keepPlayFromTrakt(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, watch TraktWatch, held []int64,
) error {
	if slices.Contains(held, watch.HistoryID) {
		return nil
	}
	_, err := store.OrNotFound(queries.GetWorkPlayByTraktHistoryID(ctx, sqlcgen.GetWorkPlayByTraktHistoryIDParams{
		UserID: userID, TraktHistoryID: &watch.HistoryID,
	}))
	if err == nil {
		return nil
	}
	if !errors.Is(err, store.ErrNotFound) {
		return fmt.Errorf("read user %d's play of entry %d at Trakt: %w", userID, watch.HistoryID, err)
	}
	if isBack, backErr := bringBackPlay(ctx, queries, userID, watch); isBack || backErr != nil {
		return backErr
	}
	_, err = queries.InsertWorkPlay(ctx, sqlcgen.InsertWorkPlayParams{
		UserID: userID, WorkID: watch.TitleID, PlayedAt: watch.WatchedAt, How: SourceTrakt,
		TraktHistoryID: &watch.HistoryID, TraktWatchedAt: &watch.WatchedAt,
	})
	if err != nil {
		return fmt.Errorf("keep user %d's play of title %d from Trakt: %w", userID, watch.TitleID, err)
	}
	return nil
}

// TraktResume is a resume point of a person's Trakt taken into a file here: the position, in
// milliseconds.
type TraktResume struct {
	FileID     int64
	PositionMs int64
}

// KeepResumeFromTrakt keeps the resume points taken from userID's own Trakt (D622 §11) as their
// positions, each watched as of now, Orpheum's time of taking it: whether to take one is decided by
// Trakt's times alone (the trakt package), so the guard a play report's position is kept by
// (MovePlayPosition) compares Orpheum's times only, and a play here after it moves it again. It logs
// no play event, so nothing of it is sent to Trakt (rule 7), and it makes no title watched or
// unwatched: a position alone never does.
func KeepResumeFromTrakt(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, points []TraktResume, now int64,
) error {
	for _, point := range points {
		err := queries.MovePlayPosition(ctx, sqlcgen.MovePlayPositionParams{
			UserID: userID, FileID: point.FileID, PositionMs: point.PositionMs, UpdatedAt: now,
			PositionReadAt: now,
		})
		if err != nil {
			return fmt.Errorf("keep user %d's resume point from Trakt in file %d: %w", userID, point.FileID, err)
		}
	}
	return nil
}
