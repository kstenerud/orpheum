// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// WatchedCarrier is what the identification pass calls once it has filed a library (identify's
// CarryWatchedBy): CarryWatched over database, logging to logger. Playback writes the marks and plays
// (TestArch_EachTableHasOneWritingPackage); the pass only asks.
func WatchedCarrier(database *store.Database, logger *slog.Logger) func(context.Context, int64) error {
	return func(ctx context.Context, libraryID int64) error {
		return CarryWatched(ctx, database, logger, libraryID)
	}
}

// CarryWatched gives the titles libraryID's pass filed what each person watched of their files as
// another kind's titles, where no library of that kind owns the file any more and the person has no
// mark of their own on the new title: a folder moved to a library of another kind is filed anew, and
// what was watched is carried on a best effort (D671 §7), as a watched mark with one carried play at
// the old mark's time. A person's position is the file's and needs no carrying (D363 §10). Read
// first, it takes the writer only when there is something to carry, and logs it.
func CarryWatched(ctx context.Context, database *store.Database, logger *slog.Logger, libraryID int64) error {
	rows, err := database.Read().ListWatchedToCarry(ctx, libraryID)
	if err != nil {
		return fmt.Errorf("list what library %d carries of what was watched: %w", libraryID, err)
	}
	if len(rows) == 0 {
		return nil
	}
	byUser := map[int64][][3]any{}
	var users []int64
	for _, row := range rows {
		if _, isKnown := byUser[row.UserID]; !isKnown {
			users = append(users, row.UserID)
		}
		byUser[row.UserID] = append(byUser[row.UserID], [3]any{row.WorkID, row.WatchedAtMs, nil})
	}
	err = database.Write(ctx, func(queries *sqlcgen.Queries) error {
		for _, row := range rows {
			_, playErr := queries.InsertWorkPlay(ctx, sqlcgen.InsertWorkPlayParams{
				UserID: row.UserID, WorkID: row.WorkID, PlayedAtMs: row.WatchedAtMs, How: HowCarried,
			})
			if playErr != nil {
				return fmt.Errorf("carry user %d's play to title %d: %w", row.UserID, row.WorkID, playErr)
			}
		}
		for _, userID := range users {
			states, encodeErr := json.Marshal(byUser[userID])
			if encodeErr != nil {
				return fmt.Errorf("encode user %d's carried marks: %w", userID, encodeErr)
			}
			markErr := queries.RestoreWorksWatched(ctx, sqlcgen.RestoreWorksWatchedParams{
				UserID: userID, StatesJSON: string(states),
			})
			if markErr != nil {
				return fmt.Errorf("carry user %d's watched marks: %w", userID, markErr)
			}
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("carry what was watched into library %d: %w", libraryID, err)
	}
	logger.InfoContext(ctx, "a library's pass carried what people watched to the titles it filed anew",
		slogx.EventKey, "watchedCarriedToNewKind", "libraryId", libraryID, "count", len(rows))
	return nil
}
