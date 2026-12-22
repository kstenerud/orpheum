// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"fmt"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/store/rowstest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// TestFilesByUse_FilesAreListedInOrderOfUse: owed work is made first for the files someone is
// part-way through, the latest watched first; then by when anyone last played a file; then the
// newest found (D649 §4). A file finished, removed, or under no library's folder is not part-way, or
// not listed. Each file is 1000 ms long; every time is a fixture's, so no clock is read.
func TestFilesByUse_FilesAreListedInOrderOfUse(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	type useFile struct {
		id      int64
		path    string
		foundAt int64
		removed int64
	}
	rows := []string{
		rowstest.Node(rowstest.NodeSpec{ID: 1, Name: "local"}),
		rowstest.Library(rowstest.LibrarySpec{ID: 1, NodeID: 1}),
		`INSERT INTO user (id, name, role_id, created_at_ms) VALUES (1, 'first', 1, 1), (2, 'second', 1, 1)`,
	}
	for _, file := range []useFile{
		{id: 1, path: "/m/1.mkv", foundAt: 10},              // never played, found early
		{id: 2, path: "/m/2.mkv", foundAt: 30},              // never played, found last
		{id: 3, path: "/m/3.mkv", foundAt: 20},              // finished at 100
		{id: 4, path: "/m/4.mkv", foundAt: 5},               // part-way at 50
		{id: 5, path: "/m/5.mkv", foundAt: 6},               // part-way at 80
		{id: 6, path: "/m/6.mkv", foundAt: 40, removed: 41}, // removed
		{id: 7, path: "/x/7.mkv", foundAt: 50},              // under no library's folder
		{id: 8, path: "/m/8.mkv", foundAt: 7},               // part-way for one at 60, finished by another at 300
	} {
		rows = append(rows,
			rowstest.File(rowstest.FileSpec{
				ID: file.id, SizeBytes: 10, PayloadHash: []byte(file.path), NodeID: 1, Path: file.path,
				FirstSeenAtMs: file.foundAt, RemovedAtMs: file.removed,
			}),
			fmt.Sprintf(`INSERT INTO file_probe (file_id, probe_json, duration_ms) VALUES (%d, '{}', 1000)`, file.id))
	}
	rows = append(rows, `INSERT INTO play_position (user_id, file_id, position_ms, report_seq, updated_at_ms,
		position_read_at_ms) VALUES (1, 3, 999, 1, 100, 100), (1, 4, 500, 1, 50, 50), (1, 5, 300, 1, 80, 80),
		(1, 6, 500, 1, 90, 90), (1, 7, 500, 1, 95, 95), (1, 8, 400, 1, 60, 60), (2, 8, 999, 1, 300, 300)`)
	storetest.ExecRaw(t, database.Path(), rows...)

	got, err := FilesByUse(t.Context(), database, settingstest.Seeded(t, database))
	if err != nil {
		t.Fatal(err)
	}
	if want := []int64{5, 8, 4, 3, 2, 1}; !slices.Equal(got, want) {
		t.Errorf("FilesByUse = %v; want %v: part-way 5, 8 and 4 by when, then 3 played, then 2 and 1 by when "+
			"found; never 6, removed, nor 7, in no library", got, want)
	}
}
