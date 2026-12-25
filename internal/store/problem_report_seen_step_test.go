// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"testing"
)

// Step 0129 leaves every problem report it finds new, not yet seen by an admin (D837 §8), and keeps
// its words.
func TestMigrate_EveryProblemReportStandsUnseenAfterStep0129(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before []Step
	for _, step := range steps {
		if step.Version < 129 {
			before = append(before, step)
		}
	}
	database := openTemporary(t)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		`INSERT INTO problem_report (id, made_at_ms, version, words, gathered_json)
		VALUES (3, 1, 'v1', 'it stopped', '{}')`,
	)
	if err = database.migrate(t.Context(), steps, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	reports := queryRows(t, database, "SELECT words, seen_at_ms IS NULL FROM problem_report", 2)
	if got, want := fmt.Sprint(reports), "[[it stopped 1]]"; got != want {
		t.Errorf("after step 0129 the reports (words, unseen) are %s, want %s", got, want)
	}
}
