// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"testing"
)

// Step 0105 moves every person who administers from home alone to always, and tells readers of the
// person's row that it changed (D606). Step 0132 drops the column since (D860 §3), so the step runs
// on a database of the steps before it.
func TestStep0105_AllowsEveryoneToAdministerFromAway(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before, through []Step
	for _, step := range steps {
		if step.Version < 105 {
			before = append(before, step)
		}
		if step.Version <= 105 {
			through = append(through, step)
		}
	}
	database := openTemporary(t)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		"INSERT INTO role (id, name, capabilities) VALUES (9, 'admins', 'administer')",
		"INSERT INTO user (id, name, role_id, created_at, admin_away, revision)"+
			" VALUES (1, 'owner', 9, 1, 'never', 4), (2, 'partner', 9, 1, 'always', 4)")
	if err = database.migrate(t.Context(), through, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	got := queryRows(t, database, "SELECT id, admin_away, revision FROM user WHERE id IN (1, 2) ORDER BY id", 3)
	if want := "[[1 always 5] [2 always 4]]"; fmt.Sprint(got) != want {
		t.Errorf("after step 0105 the people are %v; want %v", got, want)
	}
}
