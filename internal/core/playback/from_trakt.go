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
// (plans/trakt.md, stage c), as of now: only adding, counting the higher of the two counts, and none
// of a play before the title was last marked unwatched here; and holds those plays here, each once
// (keepPlaysFromTrakt). It is the import's one writer of the
// watched marks, which the playback package alone writes (the audit's finding 4), called in the
// trakt package's transaction.
func KeepWatchedFromTrakt(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, watches []TraktWatch, now int64,
) error {
	rows := make([][3]int64, 0, len(watches))
	for _, watch := range watches {
		rows = append(rows, [3]int64{watch.TitleID, watch.HistoryID, watch.WatchedAt})
	}
	encoded, err := json.Marshal(rows)
	if err != nil {
		return fmt.Errorf("encode user %d's watches at Trakt: %w", userID, err)
	}
	err = queries.KeepWatchedFromTrakt(ctx, sqlcgen.KeepWatchedFromTraktParams{
		UserID: userID, WatchesJSON: string(encoded), Now: now,
	})
	if err != nil {
		return fmt.Errorf("mark user %d's titles watched by their Trakt: %w", userID, err)
	}
	return keepPlaysFromTrakt(ctx, queries, userID, watches, now)
}

// keepPlaysFromTrakt makes the plays at Trakt that count toward a title's watched mark plays held
// here (D622 §6), each at Trakt's time for it and referencing its entry (§4), so a read again adds
// none. While the plays here are not yet sent through the queue (D622 stage 3), one made here and
// sent comes back as an entry nothing references; so, as the mark's count is the higher of the two,
// a title gains entries only up to Trakt's count of it, the latest first, and an entry another
// title's play holds is passed over.
func keepPlaysFromTrakt(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, watches []TraktWatch, now int64,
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
		if mark.WatchedAt == nil {
			continue
		}
		counted := slices.DeleteFunc(byTitle[mark.WorkID], func(watch TraktWatch) bool {
			return watch.WatchedAt <= ptr.ValueOrZero(mark.UnmarkedAt) || watch.WatchedAt > now
		})
		if err := keepTitlesPlaysFromTrakt(ctx, queries, userID, counted, held[mark.WorkID]); err != nil {
			return err
		}
	}
	return nil
}

// keepTitlesPlaysFromTrakt holds the plays at Trakt of one title watched here that count toward it
// (counted: after it was last marked unwatched, none to come), the latest first, until the title
// holds as many plays as Trakt counts; held are its plays, by their entries at Trakt.
func keepTitlesPlaysFromTrakt(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, counted []TraktWatch, held []int64,
) error {
	slices.SortFunc(counted, func(one, other TraktWatch) int {
		return cmp.Or(cmp.Compare(other.WatchedAt, one.WatchedAt), cmp.Compare(other.HistoryID, one.HistoryID))
	})
	wanted := len(counted) - len(held)
	for _, watch := range counted {
		if wanted <= 0 {
			break
		}
		isAdded, err := keepPlayFromTrakt(ctx, queries, userID, watch, held)
		if err != nil {
			return err
		}
		if isAdded {
			wanted--
		}
	}
	return nil
}

// keepPlayFromTrakt holds watch as a play of its title, which holds plays held (by their entries),
// unless a play here already holds its entry; it is whether it was added.
func keepPlayFromTrakt(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, watch TraktWatch, held []int64,
) (bool, error) {
	if slices.Contains(held, watch.HistoryID) {
		return false, nil
	}
	_, err := store.OrNotFound(queries.GetWorkPlayByTraktHistoryID(ctx, sqlcgen.GetWorkPlayByTraktHistoryIDParams{
		UserID: userID, TraktHistoryID: &watch.HistoryID,
	}))
	if err == nil {
		return false, nil
	}
	if !errors.Is(err, store.ErrNotFound) {
		return false, fmt.Errorf("read user %d's play of entry %d at Trakt: %w", userID, watch.HistoryID, err)
	}
	_, err = queries.InsertWorkPlay(ctx, sqlcgen.InsertWorkPlayParams{
		UserID: userID, WorkID: watch.TitleID, PlayedAt: watch.WatchedAt, How: SourceTrakt,
		TraktHistoryID: &watch.HistoryID, TraktWatchedAt: &watch.WatchedAt,
	})
	if err != nil {
		return false, fmt.Errorf("keep user %d's play of title %d from Trakt: %w", userID, watch.TitleID, err)
	}
	return true, nil
}

// TraktResume is a resume point of a person's Trakt taken into a file here: the position, and when
// Trakt says it was paused there, in milliseconds.
type TraktResume struct {
	FileID     int64
	PositionMs int64
	PausedAt   int64
}

// KeepResumeFromTrakt keeps the resume points taken from userID's own Trakt (plans/trakt.md, stage
// c) as their positions, each watched at its pause, as of now: by the guard a play report's position
// is kept by (MovePlayPosition), so one moves a position only where the one here was watched before
// it, and a play here after it moves it again. It logs no play event, so nothing of it is sent to
// Trakt (rule 7), and it makes no title watched or unwatched: a position alone never does.
func KeepResumeFromTrakt(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, points []TraktResume, now int64,
) error {
	for _, point := range points {
		err := queries.MovePlayPosition(ctx, sqlcgen.MovePlayPositionParams{
			UserID: userID, FileID: point.FileID, PositionMs: point.PositionMs, UpdatedAt: now,
			PositionReadAt: point.PausedAt,
		})
		if err != nil {
			return fmt.Errorf("keep user %d's resume point from Trakt in file %d: %w", userID, point.FileID, err)
		}
	}
	return nil
}
