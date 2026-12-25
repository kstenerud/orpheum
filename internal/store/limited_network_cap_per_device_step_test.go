// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"testing"
)

// Step 0130 gives each device of a person not removed the quality for limited networks the person
// had, and drops the person's (D850 §1): a removed device gets none, a device that already keeps one
// keeps its own, a person who chose none gives none, and every other preference is left as it was.
func TestMigrate_EachLiveDeviceIsGivenItsPersonsQualityForLimitedNetworksByStep0130(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before, through []Step
	for _, step := range steps {
		if step.Version < 130 {
			before = append(before, step)
		}
		if step.Version <= 130 {
			through = append(through, step)
		}
	}
	database := openTemporary(t)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		"INSERT INTO role (id, name, capabilities) VALUES (9, 'viewers', '')",
		"INSERT INTO user (id, name, role_id, created_at_ms) VALUES (1, 'viewer', 9, 1), (2, 'other', 9, 1)",
		`INSERT INTO device (id, user_id, name, platform, added_at_ms, last_signed_in_at_ms, removed_at_ms) VALUES
		(10, 1, 'phone', 'web', 1, 1, NULL), (11, 1, 'television', 'web', 1, 1, NULL),
		(12, 1, 'old laptop', 'web', 1, 1, 5), (20, 2, 'tablet', 'web', 1, 1, NULL)`,
		`INSERT INTO preference (user_id, scope, scope_id, axis, value_json, set_at_ms) VALUES
		(1, 'user', 0, 'limitedNetworkCapKbps', '2500', 1), (1, 'user', 0, 'dialogueBoost', 'true', 1),
		(1, 'device', 11, 'limitedNetworkCapKbps', '700', 2)`,
	)
	if err = database.migrate(t.Context(), through, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	rows := queryRows(t, database,
		"SELECT user_id, scope, scope_id, axis, value_json FROM preference ORDER BY user_id, scope, scope_id, axis", 5)
	want := "[[1 device 10 limitedNetworkCapKbps 2500] [1 device 11 limitedNetworkCapKbps 700] " +
		"[1 user 0 dialogueBoost true]]"
	if got := fmt.Sprint(rows); got != want {
		t.Errorf("after step 0130 the preferences (user, scope, scope id, axis, value) are %s; want %s", got, want)
	}
}
