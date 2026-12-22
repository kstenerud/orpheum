// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"testing"
)

// Step 0121 forgets every person's own sound offset for a file, which nothing reads since a file's
// offset became an admin's alone, every person's (D754 §3), and keeps every other preference.
func TestMigrate_APersonsOwnSoundOffsetIsGoneAfterStep0121(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before, through []Step
	for _, step := range steps {
		if step.Version < 121 {
			before = append(before, step)
		}
		if step.Version <= 121 {
			through = append(through, step) // a later step renames the axes (0125)
		}
	}
	database := openTemporary(t)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		"INSERT INTO role (id, name, capabilities) VALUES (9, 'viewers', '')",
		"INSERT INTO user (id, name, role_id, created_at) VALUES (1, 'viewer', 9, 1)",
		`INSERT INTO preference (user_id, scope, scope_id, axis, value_json, set_at) VALUES
		(1, 'file', 4, 'sound_offset_ms', '250', 1), (1, 'file', 4, 'subtitle_offset_ms', '-500', 1),
		(1, 'user', 0, 'dialogue_boost', 'true', 1)`,
	)
	if err = database.migrate(t.Context(), through, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	rows := queryRows(t, database, "SELECT scope, axis FROM preference ORDER BY axis", 2)
	want := "[[user dialogue_boost] [file subtitle_offset_ms]]"
	if got := fmt.Sprint(rows); got != want {
		t.Errorf("after step 0121 the preferences (scope, axis) are %s; want %s", got, want)
	}
}
