// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"strings"
	"testing"
)

// Step 0117 retires every live folder of a deleted library, as its delete does, and leaves a folder
// two live libraries share with the older, retiring it from the other; a folder inside another
// library's, the same path on another node, and a folder retired already stay as they were; and
// from then a second live folder at a node's path is refused by the database (D671 §2, §10).
func TestMigrate_AFolderTwoLibrariesShareStaysWithTheOlderAfterStep0117(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before []Step
	for _, step := range steps {
		if step.Version < 117 {
			before = append(before, step)
		}
	}
	database := openTemporary(t)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		"INSERT INTO node (id, name, enrolled_at) VALUES (1, 'local', 1), (2, 'other', 1)",
		`INSERT INTO library (id, name, kind, metadata_source, change_detection, check_every_hours, is_writable,
		created_at, removed_at) VALUES (1, 'Films', 'movie', 'nfo', 'manual', 6, 0, 1, NULL),
		(2, 'More films', 'movie', 'nfo', 'manual', 6, 0, 2, NULL), (3, 'Gone', 'series', 'nfo', 'manual', 6, 0, 3, 9),
		(4, 'Shows', 'series', 'nfo', 'manual', 6, 0, 4, NULL)`,
		`INSERT INTO library_root (library_id, node_id, root_path, retired_at) VALUES
		(1, 1, '/media/films', NULL), (2, 1, '/media/films', NULL), (2, 1, '/media/films/inner', NULL),
		(3, 1, '/media/shows', NULL), (4, 1, '/media/shows', NULL), (2, 2, '/media/films', NULL),
		(1, 1, '/media/old', 5), (4, 1, '/media/old', NULL), (3, 1, '/media/gone', NULL)`,
	)
	if err = database.migrate(t.Context(), steps, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	rows := queryRows(t, database, `SELECT library_id, node_id, root_path, retired_at IS NOT NULL
		FROM library_root ORDER BY node_id, root_path, library_id`, 4)
	want := "[[1 1 /media/films 0] [2 1 /media/films 1] [2 1 /media/films/inner 0] [3 1 /media/gone 1] " +
		"[1 1 /media/old 1] " +
		"[4 1 /media/old 0] [3 1 /media/shows 1] [4 1 /media/shows 0] [2 2 /media/films 0]]"
	if got := fmt.Sprint(rows); got != want {
		t.Errorf("after step 0117 the folders (library, node, path, retired) are %s; want %s", got, want)
	}
	_, err = database.writer.ExecContext(t.Context(),
		"INSERT INTO library_root (library_id, node_id, root_path) VALUES (4, 1, '/media/films')")
	if err == nil || !strings.Contains(err.Error(), "UNIQUE") {
		t.Errorf("a second live folder at a node's path: %v; want the database to refuse it", err)
	}
	execRaw(t, database, // a retired one beside the live one is history, and allowed
		"INSERT INTO library_root (library_id, node_id, root_path, retired_at) VALUES (4, 1, '/media/films', 7)")
}

// D671 §1, §3: a place is the library's whose live folder, of a live library, is deepest above it on
// its node, compared by whole path components; a library's own folder inside another's inside its
// own takes back what is under it; a deleted library's folder, retired with it, and a retired folder
// take nothing;
// a folder at the node's root holds what no deeper folder does; and version_library follows.
func TestLibraryPlace_APlaceIsTheLibrarysWhoseFolderIsDeepestAboveIt(t *testing.T) {
	t.Parallel()
	database := openMigrated(t)
	execRaw(t, database,
		"INSERT INTO node (id, name, enrolled_at) VALUES (1, 'local', 1), (2, 'other', 1)",
		`INSERT INTO library (id, name, kind, metadata_source, change_detection, check_every_hours, is_writable,
		created_at, removed_at) VALUES (11, 'Outer', 'movie', 'nfo', 'manual', 6, 0, 1, NULL),
		(12, 'Inner', 'movie', 'nfo', 'manual', 6, 0, 2, NULL), (13, 'Gone', 'movie', 'nfo', 'manual', 6, 0, 3, 9),
		(14, 'Retired', 'movie', 'nfo', 'manual', 6, 0, 4, NULL),
		(15, 'Root', 'movie', 'nfo', 'manual', 6, 0, 5, NULL)`,
		`INSERT INTO library_root (library_id, node_id, root_path, retired_at) VALUES
		(11, 1, '/media/video', NULL), (12, 1, '/media/video/shows', NULL), (11, 1, '/media/video/shows/Kids', NULL),
		(13, 1, '/media/video/old', 9), (14, 1, '/media/video/films', 5),
		(11, 2, '/media', NULL), (15, 2, '/', NULL)`,
	)
	places := []struct {
		node int
		path string
	}{
		{1, "/media/video/a.mkv"},                 // 1: Outer
		{1, "/media/video/shows/b.mkv"},           // 2: Inner, inside Outer's
		{1, "/media/video/shows/Kids/c.mkv"},      // 3: Outer, by its own folder inside Inner's
		{1, "/media/video/shows/Kids/deep/d.mkv"}, // 4: Outer, at any depth
		{1, "/media/video/showsextra/e.mkv"},      // 5: Outer: not under Inner's on a component
		{1, "/media/video/old/f.mkv"},             // 6: Outer: a deleted library's folder takes nothing
		{1, "/media/video/films/m.mkv"},           // 7: Outer: a retired folder takes nothing
		{2, "/media/video/shows/h.mkv"},           // 8: Outer, by its folder on the other node
		{2, "/srv/i.mkv"},                         // 9: Root, at the node's root
		{1, "/elsewhere/n.mkv"},                   // 10: no library's
	}
	for index, place := range places {
		id := index + 1
		execRaw(t, database,
			fmt.Sprintf("INSERT INTO file (id) VALUES (%d)", id),
			fmt.Sprintf(`INSERT INTO place (id, file_id, node_id, path, reported_path_raw, filing, first_seen_at,
			last_seen_at) VALUES (%d, %d, %d, '%s', CAST('%s' AS BLOB), 'read', 1, 1)`,
				id, id, place.node, place.path, place.path),
			fmt.Sprintf(`INSERT INTO item (id, kind, added_at, identification_state)
			VALUES (%d, 'movie', 1, 'identified')`, 100+id),
			fmt.Sprintf("INSERT INTO work (id, kind) VALUES (%d, 'movie')", 100+id),
			fmt.Sprintf("INSERT INTO version (id, work_id, created_at) VALUES (%d, %d, 1)", 200+id, 100+id),
			fmt.Sprintf(`INSERT INTO file_filing (file_id, library_kind, filing, version_id)
			VALUES (%d, 'movie', 'listed', %d)`, id, 200+id),
		)
	}
	want := "[[1 11] [2 12] [3 11] [4 11] [5 11] [6 11] [7 11] [8 11] [9 15]]"
	if got := fmt.Sprint(queryRows(t, database,
		"SELECT place_id, library_id FROM library_place ORDER BY place_id, library_id", 2)); got != want {
		t.Errorf("library_place's (place, library) = %s; want %s", got, want)
	}
	if got := fmt.Sprint(queryRows(t, database,
		"SELECT place_id, library_id FROM version_library ORDER BY place_id, library_id", 2)); got != want {
		t.Errorf("version_library's (place, library) = %s; want %s", got, want)
	}
}

// A library's retired folder that another live library has now, at the same node and path, is listed
// for it with the library that has it: what the upgrade or a give took, which the Libraries page
// offers to give back (D671 §8, §10). Its live folders, a retired folder no library has, one a
// deleted library had, and the same path on another node are not.
func TestLibraryFolders_ARetiredFolderAnotherLibraryHasNowIsListedWithThatLibrary(t *testing.T) {
	t.Parallel()
	database := openMigrated(t)
	execRaw(t, database,
		"INSERT INTO node (id, name, enrolled_at) VALUES (1, 'local', 1), (2, 'other', 1)",
		`INSERT INTO library (id, name, kind, metadata_source, change_detection, check_every_hours, is_writable,
		created_at, removed_at) VALUES (11, 'Older', 'movie', 'nfo', 'manual', 6, 0, 1, NULL),
		(12, 'Younger', 'movie', 'nfo', 'manual', 6, 0, 2, NULL), (13, 'Gone', 'movie', 'nfo', 'manual', 6, 0, 3, 9)`,
		`INSERT INTO library_root (library_id, node_id, root_path, retired_at) VALUES
		(11, 1, '/media/films', NULL), (12, 1, '/media/films', 5),
		(12, 1, '/media/old', 5), (12, 1, '/media/shows', NULL),
		(13, 1, '/media/kept', 9), (12, 1, '/media/kept', 7),
		(12, 2, '/media/films', NULL)`,
	)
	rows, err := database.Read().ListLibraryFoldersNowInAnotherLibrary(t.Context(), 12)
	if err != nil {
		t.Fatal(err)
	}
	if got, want := fmt.Sprint(rows), "[{/media/films local 11}]"; got != want {
		t.Errorf("Younger's folders another library has now = %s; want %s", got, want)
	}
	older, err := database.Read().ListLibraryFoldersNowInAnotherLibrary(t.Context(), 11)
	if err != nil || len(older) != 0 {
		t.Errorf("Older's folders another library has now = %v, %v; want none", older, err)
	}
}
