// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"strings"
	"testing"
)

// migratedTo134 migrates a database to the step before 0134, lets prepare write into it, then runs
// step 0134, and answers the setting shouldAdministerFromAway's row as "value modified", or "none".
func migratedTo134(t *testing.T, prepare string) string {
	t.Helper()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before, through []Step
	for _, step := range steps {
		if step.Version < 134 {
			before = append(before, step)
		}
		if step.Version <= 134 {
			through = append(through, step)
		}
	}
	database := openTemporary(t)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	if prepare != "" {
		execRaw(t, database, prepare)
	}
	if err = database.migrate(t.Context(), through, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	rows := queryRows(t, database,
		`SELECT value_json, is_modified FROM setting WHERE key = 'shouldAdministerFromAway'`, 2)
	if len(rows) == 0 {
		return "none"
	}
	return strings.Join(rows[0], " ")
}

// Step 0134 turns administering from away on, as an admin's choice, on a server that has people, and
// writes nothing on a new one, whose start then writes it off (D866 §2).
func TestMigrate_AnUpgradedServerAdministersFromAwayAfterStep0134AndANewOneDoesNot(t *testing.T) {
	t.Parallel()
	const person = `INSERT INTO user (id, name, role_id, created_at_ms, revision) VALUES (7, 'owner', 1, 1, 0)`
	if got := migratedTo134(t, person); got != "true 1" {
		t.Errorf("a server with people, with no setting yet: after step 0134 the setting is %q; want %q",
			got, "true 1")
	}
	if got := migratedTo134(t, person+`; INSERT INTO setting (key, value_json, set_at_ms, is_modified)
		VALUES ('shouldAdministerFromAway', 'false', 1, 0)`); got != "true 1" {
		t.Errorf("a server with people, its setting at an untouched start: after step 0134 it is %q; want %q",
			got, "true 1")
	}
	if got := migratedTo134(t, ""); got != "none" {
		t.Errorf("a new server: after step 0134 the setting is %q; want none written", got)
	}
}
