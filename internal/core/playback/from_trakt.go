// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"encoding/json"
	"fmt"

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
// of a play before the title was last marked unwatched here. It is the import's one writer of the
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
	return nil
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
