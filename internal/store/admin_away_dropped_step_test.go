// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"testing"
)

// Step 0132 drops a person's admin_away, whatever it held, and keeps every person as they were
// otherwise (D860 §3).
func TestMigrate_APersonHasNoSettingForAdministeringFromAwayAfterStep0132(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before, through []Step
	for _, step := range steps {
		if step.Version < 132 {
			before = append(before, step)
		}
		if step.Version <= 132 {
			through = append(through, step)
		}
	}
	database := openTemporary(t)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		`INSERT INTO user (id, name, role_id, created_at_ms, admin_note, admin_away, revision) VALUES
		(7, 'owner', 1, 1, 'the house', 'never', 4), (8, 'partner', 2, 2, NULL, 'always', 1)`,
	)
	if err = database.migrate(t.Context(), through, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	columns := queryRows(t, database, `SELECT count(*) FROM pragma_table_info('user') WHERE name = 'admin_away'`, 1)
	if got := fmt.Sprint(columns); got != "[[0]]" {
		t.Errorf("after step 0132 the user's admin_away columns number %s, want none", got)
	}
	people := queryRows(t, database,
		"SELECT id, name, role_id, created_at_ms, ifnull(admin_note, '-'), revision"+
			" FROM user WHERE id IN (7, 8) ORDER BY id", 6)
	want := "[[7 owner 1 1 the house 4] [8 partner 2 2 - 1]]"
	if got := fmt.Sprint(people); got != want {
		t.Errorf("after step 0132 the people are %s; want %s", got, want)
	}
}
