// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// Why a play was retired (D622 settled list, 0112): a mark unwatched here, its entry gone at Trakt,
// or an entry at Trakt that replaced it.
const (
	RetiredUnwatched  = "unwatched"
	RetiredGone       = "gone"
	RetiredSuperseded = "superseded"
)

// RetiredPlaysKeptFor is how long a play retired as unwatched or gone is kept before it is deleted
// for good (D622 settled list: 30 days), in which its entry may show again at Trakt or a problem
// report say why it went. A superseded play is kept, being a watch its person never asked to remove.
const RetiredPlaysKeptFor = 30 * 24 * time.Hour

// PlayPurger deletes the plays retired past their keeping.
type PlayPurger struct {
	database *store.Database
}

// NewPlayPurger is the purger of database's retired plays.
func NewPlayPurger(database *store.Database) *PlayPurger {
	return &PlayPurger{database: database}
}

// PurgeRetiredPlays deletes for good the plays retired as unwatched or gone more than
// RetiredPlaysKeptFor before now, by Orpheum's clock, and says how many went.
func (purger *PlayPurger) PurgeRetiredPlays(ctx context.Context, now time.Time) (int64, error) {
	before := now.Add(-RetiredPlaysKeptFor)
	var purged int64
	err := purger.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		var deleteErr error
		purged, deleteErr = queries.DeleteRetiredWorkPlays(ctx, before.UnixMilli())
		return deleteErr
	})
	if err != nil {
		return 0, fmt.Errorf("delete the plays retired before %s: %w", before, err)
	}
	return purged, nil
}

// GoneFromTrakt is what a read of a person's Trakt found gone of one title (D622 §5): the entries
// referenced here that it no longer holds, or, IsWholeTitle, that it holds no entry of the title.
type GoneFromTrakt struct {
	UserID       int64
	TitleID      int64
	HistoryIDs   []int64
	IsWholeTitle bool
}

// RetireGoneFromTrakt retires as gone, at now, the plays of gone's title whose entries Trakt no
// longer holds, or every play of it where Trakt holds none, referenced or not; a play whose write
// still waits to be sent stays, since once sent Trakt holds it (D622 §5). A title left with no live
// play is no longer watched (§6). It logs how many went. The trakt package's pull, which finds what
// is gone, calls this with the entries gone alone, never IsWholeTitle (D622 stage 4's brief).
func RetireGoneFromTrakt(
	ctx context.Context, queries *sqlcgen.Queries, logger *slog.Logger, gone GoneFromTrakt, now int64,
) error {
	encoded, err := json.Marshal(gone.HistoryIDs)
	if err != nil {
		return fmt.Errorf("encode %d entries at Trakt: %w", len(gone.HistoryIDs), err)
	}
	isWholeTitle := int64(0)
	if gone.IsWholeTitle {
		isWholeTitle = 1
	}
	retired, err := queries.RetireGoneWorkPlays(ctx, sqlcgen.RetireGoneWorkPlaysParams{
		RemovedAtMs: now, UserID: gone.UserID, WorkID: gone.TitleID, IsWholeTitle: isWholeTitle,
		HistoryIdsJSON: string(encoded),
	})
	if err != nil {
		return fmt.Errorf("retire user %d's plays of title %d gone from Trakt: %w", gone.UserID, gone.TitleID, err)
	}
	if retired == 0 {
		return nil
	}
	err = queries.ForgetWatchedWithoutPlays(ctx, sqlcgen.ForgetWatchedWithoutPlaysParams{
		UserID: gone.UserID, WorkID: gone.TitleID,
	})
	if err == nil {
		err = queries.ForgetUnmarkedWithoutPlays(ctx, sqlcgen.ForgetUnmarkedWithoutPlaysParams{
			UserID: gone.UserID, WorkID: gone.TitleID,
		})
	}
	if err != nil {
		return fmt.Errorf("unmark user %d's title %d, its plays gone from Trakt: %w", gone.UserID, gone.TitleID, err)
	}
	logger.InfoContext(ctx, "plays gone from Trakt retired", slogx.EventKey, "traktPlaysGone",
		"userId", gone.UserID, "titleId", gone.TitleID, "entries", len(gone.HistoryIDs),
		"wholeTitle", gone.IsWholeTitle, "plays", retired)
	return nil
}

// bringBackPlay brings back the play retired as unwatched or gone that references watch's entry, as
// it was, and says whether there was one (D622 settled list): an entry seen again at Trakt. The
// caller has found no live play references the entry. A superseded play never comes back so.
func bringBackPlay(ctx context.Context, queries *sqlcgen.Queries, userID int64, watch TraktWatch) (bool, error) {
	retired, err := store.OrNotFound(queries.GetComingBackWorkPlay(ctx, sqlcgen.GetComingBackWorkPlayParams{
		UserID: userID, TraktHistoryID: &watch.HistoryID,
	}))
	if errors.Is(err, store.ErrNotFound) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("read user %d's retired play of entry %d at Trakt: %w", userID, watch.HistoryID, err)
	}
	err = queries.UnretireWorkPlay(ctx, sqlcgen.UnretireWorkPlayParams{ID: retired.ID, UserID: userID})
	if err != nil {
		return false, fmt.Errorf("bring back user %d's play %d: %w", userID, retired.ID, err)
	}
	return true, nil
}
