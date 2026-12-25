// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"testing"
)

// Step 0131 takes remoteAccess, download and deleteMedia from every role, built in or an admin's,
// keeping the rest in their order (D859 §2); a role holding none of them is left as it was.
func TestMigrate_EveryRoleLosesTheCapabilitiesNothingCheckedByStep0131(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before, through []Step
	for _, step := range steps {
		if step.Version < 131 {
			before = append(before, step)
		}
		if step.Version <= 131 {
			through = append(through, step)
		}
	}
	database := openTemporary(t)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		`INSERT INTO role (id, name, capabilities, revision) VALUES
		(9, 'kids', 'remoteAccess', 3), (10, 'friends', 'download,hostWatchTogether,remoteAccess', 1),
		(11, 'helpers', 'editMetadata,linkTrakt', 2), (12, 'nobody', '', 0)`,
	)
	if err = database.migrate(t.Context(), through, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	rows := queryRows(t, database, "SELECT name, capabilities, revision FROM role ORDER BY id", 3)
	want := "[[admin administer,editMetadata,hostWatchTogether,linkTrakt 2] [user hostWatchTogether,linkTrakt 2] " +
		"[kids  4] [friends hostWatchTogether 2] [helpers editMetadata,linkTrakt 2] [nobody  0]]"
	if got := fmt.Sprint(rows); got != want {
		t.Errorf("after step 0131 the roles (name, capabilities, revision) are %s; want %s", got, want)
	}
}
