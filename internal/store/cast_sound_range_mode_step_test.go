// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"testing"
)

// Step 0126 carries a person's sound range mode per Google Cast device from castSoundRangeModes to
// castSoundRangeModeByDevice, its value kept, and leaves every other axis as it was (D784 §4).
func TestMigrate_APersonsRangePerCastDeviceReadsUnderItsNewAxisByStep0126(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before []Step
	for _, step := range steps {
		if step.Version < 126 {
			before = append(before, step)
		}
	}
	database := openTemporary(t)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		"INSERT INTO role (id, name, capabilities) VALUES (9, 'viewers', '')",
		"INSERT INTO user (id, name, role_id, created_at_ms) VALUES (1, 'viewer', 9, 1)",
		`INSERT INTO preference (user_id, scope, scope_id, axis, value_json, set_at_ms) VALUES
		(1, 'user', 0, 'castSoundRangeModes', '{"Lounge TV":"night"}', 1),
		(1, 'user', 0, 'soundRangeMode', '"light"', 1)`,
	)
	if err = database.migrate(t.Context(), steps, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	preferences := queryRows(t, database, "SELECT axis, value_json FROM preference ORDER BY axis", 2)
	want := `[[castSoundRangeModeByDevice {"Lounge TV":"night"}] [soundRangeMode "light"]]`
	if got := fmt.Sprint(preferences); got != want {
		t.Errorf("after step 0126 the preferences (axis, value) are\n%s\nwant\n%s", got, want)
	}
}
