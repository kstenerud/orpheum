// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build integration

package store

import (
	"regexp"
	"testing"
	"time"
)

// D671 §3: a place's library is read from the folders alone, so every list asks, of each place, for
// no live folder deeper above it. The build measures that at production's size before taking it as
// cheap enough: the reference library, with six libraries over eleven folders, some inside others',
// counts the database pages each list's first page reads (pagesRead) before step 0117 and after
// every step. A list reading over a fifth more fails, which would ask the owner for a stored column
// instead (D671 §3). The comparison was of the wall clock's times until step 0117's own view failed
// it on CI's machine alone, the series' progress page 29% slower there and 8% here: pages read are
// the same on every machine, and the times are logged beside them (the owner, 2026-12-12). Step
// 0118, which keeps the folders' bounds in an index, runs that page faster than before either.
func TestReferenceScale_ListsStayAsFastWithTheDeepestFolderOwningAPlace(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	older, newer := filledBeforeStep0117(t, steps), filledBeforeStep0117(t, steps)
	renameAsStep0124(t, older, steps)
	if err = newer.migrate(t.Context(), steps, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	without := listCosts(t, older)
	for name, after := range listCosts(t, newer) {
		was := without[name]
		t.Logf("%s: %d pages read (%v) before step 0117, %d (%v) after every step", name, was.pagesRead, was.best,
			after.pagesRead, after.best)
		if after.pagesRead > was.pagesRead+was.pagesRead/5 {
			t.Errorf("%s read %d database pages after every step, %d before step 0117: over a fifth more "+
				"(D671 §3)", name, after.pagesRead, was.pagesRead)
		}
	}
}

// filledBeforeStep0117 is the reference library at the schema before step 0117, with six libraries
// over eleven folders. The test fills two alike, the fixture being the same every run: the one kept
// before step 0117 cannot migrate on once it takes step 0124's names (renameAsStep0124).
func filledBeforeStep0117(t *testing.T, steps []Step) *Database {
	t.Helper()
	var before []Step
	for _, step := range steps {
		if step.Version < 117 {
			before = append(before, step)
		}
	}
	database := openTemporary(t)
	if err := database.migrate(t.Context(), steps[:1], testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	fillReferenceScale(t, database)
	if err := database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		`INSERT INTO library (id, name, kind, metadata_source, change_detection, check_every_hours, is_writable,
		created_at) VALUES (3, 'Kids films', 'movie', 'nfo', 'watch', 6, 0, 2), (4, 'Anime', 'series', 'tmdb', 'watch',
		6, 0, 2), (5, 'Home videos', 'other', 'nfo', 'watch', 6, 0, 2),
		(6, 'Archive', 'movie', 'nfo', 'watch', 6, 0, 2)`,
		`INSERT INTO library_root (library_id, node_id, root_path) VALUES (1, 1, '/srv/films'),
		(2, 1, '/srv/shows'), (3, 1, '/media/films/Film 1 (1)'), (3, 1, '/media/films/Film 2 (2)'),
		(4, 1, '/media/shows/Show 3'), (4, 1, '/media/shows/Show 4'), (5, 1, '/media/home'), (5, 1, '/srv/home'),
		(6, 1, '/media/archive')`,
	)
	got := queryRows(t, database, "SELECT count(*), count(DISTINCT library_id) FROM library_root", 2)
	if got[0][0] != "11" || got[0][1] != "6" {
		t.Fatalf("the folders and their libraries are %v; want 11 of 6", got)
	}
	return database
}

// listCost is what a list's first page costs: the database pages it reads, and its best time.
type listCost struct {
	pagesRead int
	best      time.Duration
}

// listCosts measures each reference list's first page on a reading connection of its own, closed
// before it returns.
func listCosts(t *testing.T, database *Database) map[string]listCost {
	t.Helper()
	reader, err := database.readers.Conn(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if closeErr := reader.Close(); closeErr != nil {
			t.Errorf("closing the reading connection: %v", closeErr)
		}
	}()
	costs := map[string]listCost{}
	for name, page := range referencePages(t, database, reader) {
		costs[name] = listCost{pagesRead: pagesRead(t, reader, name, page), best: bestOf(t, name, 3, page)}
	}
	return costs
}

// renameAsStep0124 gives the schema before step 0117 the names step 0124 gives every column (D783),
// so that today's queries read it: it runs that step's own ALTER TABLE lines, those whose table and
// column the older schema has, and SQLite rewrites what names them. The views keep their own
// definitions, which is what the comparison measures.
func renameAsStep0124(t *testing.T, database *Database, steps []Step) {
	t.Helper()
	alter := regexp.MustCompile(`(?m)^ALTER TABLE (\w+) RENAME (?:COLUMN (\w+) TO \w+|TO \w+);$`)
	for _, step := range steps {
		if step.Version != 124 {
			continue
		}
		for _, match := range alter.FindAllStringSubmatch(step.SQL, -1) {
			table, column := match[1], match[2]
			have := "SELECT count(*) FROM sqlite_schema WHERE type = 'table' AND name = '" + table + "'"
			if column != "" {
				have = "SELECT count(*) FROM pragma_table_info('" + table + "') WHERE name = '" + column + "'"
			}
			if queryRows(t, database, have, 1)[0][0] == "1" {
				execRaw(t, database, match[0])
			}
		}
		return
	}
	t.Fatal("no step 0124 to take the names from")
}
