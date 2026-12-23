// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"testing"
)

// Step 0128 leaves every device it finds with its name not chosen, so Name this screen asks each once
// (D773 §4), and keeps its name.
func TestMigrate_EveryDeviceStandsUnnamedByItsPersonAfterStep0128(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before []Step
	for _, step := range steps {
		if step.Version < 128 {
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
		`INSERT INTO device (id, user_id, name, platform, added_at_ms, last_signed_in_at_ms)
		VALUES (5, 1, 'Lounge TV', 'web', 1, 1)`,
	)
	if err = database.migrate(t.Context(), steps, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	devices := queryRows(t, database, "SELECT name, name_chosen_at_ms IS NULL FROM device", 2)
	if got, want := fmt.Sprint(devices), "[[Lounge TV 1]]"; got != want {
		t.Errorf("after step 0128 the devices (name, not chosen) are %s, want %s", got, want)
	}
}
