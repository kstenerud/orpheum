// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"testing"
)

// Step 0133 leaves every account it finds with no failed sign-in, none last, and its revision as it
// was (D861 §5).
func TestMigrate_EveryAccountHasNoFailedSignInAfterStep0133(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before []Step
	for _, step := range steps {
		if step.Version < 133 {
			before = append(before, step)
		}
	}
	database := openTemporary(t)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		"INSERT INTO role (id, name, capabilities) VALUES (9, 'viewers', '')",
		"INSERT INTO user (id, name, role_id, created_at_ms, revision) VALUES (1, 'viewer', 9, 1, 4)",
	)
	if err = database.migrate(t.Context(), steps, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	users := queryRows(t, database, `SELECT name, revision, sign_in_failures,
		last_sign_in_failure_at_ms IS NULL, last_sign_in_failure_address IS NULL FROM user`, 5)
	if got, want := fmt.Sprint(users), "[[viewer 4 0 1 1]]"; got != want {
		t.Errorf("after step 0133 the accounts (name, revision, failures, no last time, no last address)"+
			" are %s, want %s", got, want)
	}
}
