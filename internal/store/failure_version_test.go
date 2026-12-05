// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"testing"
)

// Step 0102 gives each fact that keeps a failure the version it failed on (D583 §2): a failure kept
// before it names none, which the admin's list shows as a version not kept, and the step leaves the
// compatible version where it was, for a binary before it writes the facts as it always did and
// leaves the new column empty.
func TestMigrate_AFailureKeptBeforeStep0102NamesNoVersionAndTheStepRaisesNothing(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	// Through step 0102 alone: a later step may raise the compatible version for its own reasons.
	var before, through []Step
	for _, step := range steps {
		if step.Version < 102 {
			before = append(before, step)
		}
		if step.Version <= 102 {
			through = append(through, step)
		}
	}
	database := openTemporary(t)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database, `INSERT INTO subtitle_text (source_hash, stream_index, failure, made_at)
		VALUES (x'0a', 2, 'ffmpeg: bad', 1)`)
	was, err := database.State(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if err = database.migrate(t.Context(), through, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	rows := queryRows(t, database, "SELECT failure, quote(failed_on_version) FROM subtitle_text", 2)
	if got, want := fmt.Sprint(rows), "[[ffmpeg: bad NULL]]"; got != want {
		t.Errorf("after step 0102 the failure kept before it is %q; want %q, no version", got, want)
	}
	for _, table := range []string{"loudness", "video_timeline", "whole_file_hash"} {
		queryRows(t, database, "SELECT failed_on_version FROM "+table, 1)
	}
	state, err := database.State(t.Context())
	if err != nil || state.CompatibleVersion != was.CompatibleVersion {
		t.Errorf("after step 0102, state = %+v (%v); want compatible_version %d, as before it",
			state, err, was.CompatibleVersion)
	}
}
