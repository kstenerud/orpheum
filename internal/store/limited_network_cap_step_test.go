// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"testing"
)

// Step 0123 carries each person's cap on a limited network to the axis named for it (D780 §4): the
// value they chose is kept, and every other preference is left as it was.
func TestMigrate_APersonsLimitedNetworkCapIsCarriedToItsNewAxisByStep0123(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before, through []Step
	for _, step := range steps {
		if step.Version < 123 {
			before = append(before, step)
		}
		if step.Version <= 123 {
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
		(1, 'user', 0, 'limited_kbps', '2500', 1), (1, 'user', 0, 'dialogue_boost', 'true', 1)`,
	)
	if err = database.migrate(t.Context(), through, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	rows := queryRows(t, database, "SELECT axis, value_json FROM preference ORDER BY axis", 2)
	want := "[[dialogue_boost true] [limited_network_cap_kbps 2500]]"
	if got := fmt.Sprint(rows); got != want {
		t.Errorf("after step 0123 the preferences (axis, value) are %s; want %s", got, want)
	}
}
