// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// D537, D754 §3: a file plays with every person's sound offset, an admin's, for everyone; a row of a
// person's own left from before D754, axis sound_offset_ms, is read by nothing. Every person's at 0
// puts the file back in step.
func TestSoundOffset_EveryonesHoldsForEveryPersonAndAnOldOwnIsReadByNothing(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 11, 22, 12, 0, 0, 0, time.UTC)))
	alice := storetest.InsertUser(t, database, "alice", "admin")
	bob := storetest.InsertUser(t, database, "bob", "user")
	const fileID = 6
	storetest.ExecRaw(t, database.Path(), `INSERT INTO file (id) VALUES (6)`)
	storetest.ExecRaw(t, database.Path(), `INSERT INTO preference (user_id, scope, scope_id, axis, value_json,
		set_at_ms) VALUES (2, 'file', 6, 'sound_offset_ms', '-900', 0)`)
	write := func(change func(queries *sqlcgen.Queries) error) {
		t.Helper()
		if err := database.Write(t.Context(), change); err != nil {
			t.Fatal(err)
		}
	}
	expectOffset := func(userID, want int64, why string) {
		t.Helper()
		prefs, err := service.ForFile(t.Context(), database.Read(), userID, 0, fileID, Tracks{})
		if err != nil {
			t.Fatal(err)
		}
		if got := prefs.SoundOffset.EveryonesMs; got != want {
			t.Errorf("%s: plays with %d; want %d", why, got, want)
		}
	}
	expectOffset(bob, 0, "a file no one set, bob's old own row ignored")
	write(func(queries *sqlcgen.Queries) error {
		return service.KeepEveryonesSoundOffset(t.Context(), queries, fileID, -1200)
	})
	expectOffset(alice, -1200, "alice")
	expectOffset(bob, -1200, "bob, his old own row ignored")
	write(func(queries *sqlcgen.Queries) error {
		return service.KeepEveryonesSoundOffset(t.Context(), queries, fileID, 0)
	})
	if left := storetest.QueryRaw(t, database.Path(), `SELECT count(*) FROM file_sound_offset`); !slices.Equal(
		left, []string{"0"}) {
		t.Errorf("every person's set to 0 keeps %v rows; want none: a file with none plays in step", left)
	}
}

// D537, D363 §2: a file confirmed to be a copy of another gives it every person's sound offset where it
// has none, and keeps the other's where it has one; the copy's own goes.
func TestMoveChoicesToCopysFile_MovesEveryonesSoundOffsetWhereTheFileHasNone(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 11, 22, 12, 0, 0, 0, time.UTC)))
	storetest.ExecRaw(t, database.Path(), `INSERT INTO file (id) VALUES (1), (2), (3), (4)`)
	err := database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		for _, set := range [][2]int64{{2, 300}, {3, -500}, {4, 700}} {
			if err := service.KeepEveryonesSoundOffset(t.Context(), queries, set[0], set[1]); err != nil {
				return err
			}
		}
		if err := MoveChoicesToCopysFile(t.Context(), queries, 2, 1); err != nil {
			return err
		}
		return MoveChoicesToCopysFile(t.Context(), queries, 3, 4)
	})
	if err != nil {
		t.Fatal(err)
	}
	got := storetest.QueryRaw(t, database.Path(),
		`SELECT group_concat(file_id || ':' || offset_ms, ' ') FROM file_sound_offset ORDER BY file_id`)
	if want := []string{"1:300 4:700"}; !slices.Equal(got, want) {
		t.Errorf("after the copies' folds, the offsets are %v; want %v", got, want)
	}
}
