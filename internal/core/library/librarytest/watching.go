// SPDX-License-Identifier: AGPL-3.0-or-later

package librarytest

import (
	"errors"
	"fmt"
	"testing"

	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// startingFinishedAfterPercent is finishedAfterPercent's starting value, which a test's seeded
// settings hold: a position past it of a known length finishes the file.
const startingFinishedAfterPercent = 90

// WatchSpec is where a person stands in a file, as their player's report left it: the position, and
// the moment of watching it is for.
type WatchSpec struct {
	UserID     int64 // defaults to 1
	FileID     int64 // required
	PositionMs int64
	ReadAtMs   int64 // the position's moment of watching, its position_read_at
}

// Watch puts a person at a position in a file as a play report of it leaves them (D370 §1): the
// position, whatever was stored, and, once it is past finishedAfterPercent's starting 90% of the
// file's known length, the titles the file is filed as watched from ReadAtMs, through the store's own
// MarkWatchedByPlay, each call its own playback, each watch counted a play held (D622 §6). A later
// position short of it leaves them watched, as a rewatch does. It knows
// the percentage alone, not a file's credits (library's IsFinished, D615): a test of a file with a
// credits segment plays it through the API instead.
func Watch(t *testing.T, database *store.Database, spec WatchSpec) {
	t.Helper()
	userID := defaultInt(spec.UserID, 1)
	storetest.ExecRaw(t, database.Path(), fmt.Sprintf(
		`INSERT INTO play_position (user_id, file_id, position_ms, report_seq, updated_at_ms, position_read_at_ms)
		 VALUES (%d, %d, %d, 1, %d, %d)
		 ON CONFLICT (user_id, file_id) DO UPDATE SET position_ms = excluded.position_ms,
		   position_read_at_ms = excluded.position_read_at_ms`,
		userID, spec.FileID, spec.PositionMs, spec.ReadAtMs, spec.ReadAtMs))
	err := database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		durationMs, err := store.OrNotFound(queries.GetFileDuration(t.Context(), spec.FileID))
		if err != nil && !errors.Is(err, store.ErrNotFound) {
			return err
		}
		if durationMs <= 0 || spec.PositionMs*100 <= startingFinishedAfterPercent*durationMs {
			return nil // unknown length, or not finished
		}
		counted, err := queries.MarkWatchedByPlay(t.Context(), sqlcgen.MarkWatchedByPlayParams{
			UserID: userID, WatchedAtMs: spec.ReadAtMs, FileID: spec.FileID, PlaybackStartedAtMs: spec.ReadAtMs,
		})
		if err != nil {
			return err
		}
		for _, titleID := range counted {
			_, err = queries.InsertWorkPlay(t.Context(), sqlcgen.InsertWorkPlayParams{
				UserID: userID, WorkID: titleID, PlayedAtMs: spec.ReadAtMs, How: "play",
			})
			if err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		t.Fatalf("watch file %d: %v", spec.FileID, err)
	}
}
