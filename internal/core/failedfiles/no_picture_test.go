// SPDX-License-Identifier: AGPL-3.0-or-later

package failedfiles_test

import (
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/failedfiles"
	"github.com/kstenerud/orpheum/internal/store/rowstest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A file a scan found no picture in is listed as its scan's row with its own words, in place of what
// a read of it as a video failed at; one gone, and one skipped for any other reason (an .mp3 among a
// film's extras, never read), is not listed. The row keeps no time: seen once an admin has looked at
// the list while it was in it, and not again at a later scan of the same file (media-kinds-and-sets.md
// §11.2).
func TestList_AFileWithNoPictureIsListedOnceAndAFileSkippedOtherwiseNever(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	storetest.ExecRaw(t, fixture.database.Path(),
		rowstest.File(rowstest.FileSpec{
			ID: 9, NodeID: 1, Path: "/m/c.mp4", ReadOutcome: "skipped", PayloadHash: []byte{0x0c},
		}),
		rowstest.File(rowstest.FileSpec{ID: 10, NodeID: 1, Path: "/m/a/t.mp3", ReadOutcome: "skipped"}),
		rowstest.File(rowstest.FileSpec{ID: 11, NodeID: 1, Path: "/m/e.mp4", ReadOutcome: "skipped", RemovedAtMs: 5}),
		`UPDATE place SET filing_reason = 'noPicture' WHERE file_id IN (9, 11)`,
		`UPDATE place SET filing_reason = 'extension' WHERE file_id = 10`,
		// Read as a film before its read found no picture, its timeline failed.
		`INSERT INTO video_timeline (payload_hash, video_stream_index, read_failure, made_at_ms)
			VALUES (X'0c', 0, 'no video stream', 4000)`)

	want := []failedfiles.Row{{
		FileID: 9, What: failedfiles.WhatScan, Error: failedfiles.NoPictureError, Count: 1, Path: "/m/c.mp4",
	}}
	rows := fixture.list(t)
	if !slices.EqualFunc(rows, want, sameRow) {
		t.Fatalf("list =\n%+v\nwant\n%+v", rows, want)
	}
	if unseen := failedfiles.Unseen(rows, started, nil); unseen != 1 {
		t.Errorf("unseen before a look = %d, want 1", unseen)
	}
	looked := failedfiles.UndatedKeys(rows)
	// The next scan finds the same file again: its place is seen later, and it is not new again.
	storetest.ExecRaw(t, fixture.database.Path(), `UPDATE place SET last_seen_at_ms = 9000 WHERE file_id = 9`)
	if unseen := failedfiles.Unseen(fixture.list(t), started, looked); unseen != 0 {
		t.Errorf("unseen after a look and a later scan = %d, want 0", unseen)
	}
}
