// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build integration

package store

import (
	"testing"
	"time"
)

// D671 §3: a place's library is read from the folders alone, so every list asks, of each place, for
// no live folder deeper above it. The build measures that at production's size before taking it as
// cheap enough: the reference library, with six libraries over eleven folders, some inside others',
// times each list's first page, best of nine, before step 0117 and after every step. A list slower
// by more than a fifth and by more than slowerAllowed fails, which would ask the owner for a stored
// column instead (D671 §3); below slowerAllowed the wall clock's noise is larger than the
// difference. Step 0117's own view failed it on CI's machine alone, the series' progress page 29%
// slower there and 8% here; step 0118's, which keeps the folders' bounds in an index, runs that page
// faster than before either.
func TestReferenceScale_ListsStayAsFastWithTheDeepestFolderOwningAPlace(t *testing.T) {
	t.Parallel()
	const slowerAllowed = 5 * time.Millisecond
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
	if err = database.migrate(t.Context(), steps[:1], testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	fillReferenceScale(t, database)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		`INSERT INTO library (id, name, kind, metadata_source, change_detection, check_every_hours, is_writable,
		created_at) VALUES (3, 'Kids films', 'movie', 'nfo', 'watch', 6, 0, 2), (4, 'Anime', 'series', 'tmdb', 'watch',
		6, 0, 2), (5, 'Home videos', 'other', 'nfo', 'watch', 6, 0, 2),
		(6, 'Archive', 'movie', 'nfo', 'watch', 6, 0, 2)`,
		`INSERT INTO library_root (library_id, node_id, root_path) VALUES (1, 1, '/srv/films'), (2, 1, '/srv/shows'),
		(3, 1, '/media/films/Film 1 (1)'), (3, 1, '/media/films/Film 2 (2)'), (4, 1, '/media/shows/Show 3'),
		(4, 1, '/media/shows/Show 4'), (5, 1, '/media/home'), (5, 1, '/srv/home'), (6, 1, '/media/archive')`,
	)
	got := queryRows(t, database, "SELECT count(*), count(DISTINCT library_id) FROM library_root", 2)
	if got[0][0] != "11" || got[0][1] != "6" {
		t.Fatalf("the folders and their libraries are %v; want 11 of 6", got)
	}
	timed := func() map[string]time.Duration {
		best := map[string]time.Duration{}
		for name, page := range referencePages(t, database, database.readers) {
			best[name] = bestOf(t, name, 9, page)
		}
		return best
	}
	without := timed()
	if err = database.migrate(t.Context(), steps, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	with := timed()
	for name, after := range with {
		was := without[name]
		t.Logf("%s: %v before step 0117, %v after every step", name, was, after)
		if after > was+was/5 && after > was+slowerAllowed {
			t.Errorf("%s took %v after every step, %v before step 0117: slower by more than a fifth and %v "+
				"(D671 §3)", name, after, was, slowerAllowed)
		}
	}
}
