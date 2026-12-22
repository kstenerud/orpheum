// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build integration

package store

import (
	"database/sql"
	"fmt"
	"strings"
	"testing"
	"time"

	"modernc.org/sqlite"

	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// pageBackstop is the wall clock's limit for a library page or a poster grid: five times
// performance-targets.md's 50 ms. The pages are judged by the pages they read (pagesReadCeilings),
// which no machine's speed changes; the clock stays for work that reads no page, a sort or JSON
// built in memory, and is wide enough that a slow machine's run does not fail it (the owner,
// 2026-12-12).
const pageBackstop = 250 * time.Millisecond

// pagesReadCeilings is, for each reference page, the most database pages its query may read at the
// reference scale: what it read when its ceiling was last set, and a quarter more. A query plan that
// got dearer fails here on every machine alike; one that changed for a reason has its ceiling set
// again from the count the test logs.
var pagesReadCeilings = map[string]int{
	"films by name":                   1808,  // 1446 read
	"films by name, a person's":       1808,  // 1446
	"films newest first":              1810,  // 1448
	"series by name":                  2034,  // 1627
	"series newest first":             2026,  // 1621
	"series newest first, a person's": 2026,  // 1621
	"a page of films' progress":       940,   // 752
	"a page of films' watched marks":  78,    // 62
	"a page of series' progress":      93988, // 75190
	"a series' episodes":              1279,  // 1023
}

// pageOfIDs is the ids query lists, as a JSON array.
func pageOfIDs(t *testing.T, database *Database, query string) string {
	t.Helper()
	var ids []string
	for _, row := range queryRows(t, database, query, 1) {
		ids = append(ids, row[0])
	}
	return "[" + strings.Join(ids, ",") + "]"
}

// checkPageBudgets counts the database pages the first page of each browse list reads at the
// reference scale against its ceiling, and times it, best of five, against the clock's backstop: a
// query shaped badly enough to read every file for every title took seconds here while the dev
// library showed nothing (audit-2026-09-25).
func checkPageBudgets(t *testing.T, database *Database) {
	t.Helper()
	reader := oneReader(t, database)
	pages := referencePages(t, database, reader)
	for name, page := range pages {
		read := pagesRead(t, reader, name, page)
		best := bestOf(t, name, 5, page)
		t.Logf("%s: %d pages read, %v", name, read, best)
		ceiling, isSet := pagesReadCeilings[name]
		switch {
		case !isSet:
			t.Errorf("%s has no ceiling in pagesReadCeilings; it read %d pages", name, read)
		case read > ceiling:
			t.Errorf("%s read %d database pages at the reference scale; its ceiling is %d (pagesReadCeilings)",
				name, read, ceiling)
		}
		if best > pageBackstop {
			t.Errorf("%s took %v at the reference scale; the clock's backstop is %v, five times a page's "+
				"budget (performance-targets.md)", name, best, pageBackstop)
		}
	}
	for name := range pagesReadCeilings {
		if _, isPage := pages[name]; !isPage {
			t.Errorf("pagesReadCeilings names %q, which is no reference page", name)
		}
	}
}

// oneReader is one of the database's reading connections, held for the test: SQLite counts the
// pages read by connection, so the pages counted must all run on one.
func oneReader(t *testing.T, database *Database) *sql.Conn {
	t.Helper()
	reader, err := database.readers.Conn(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := reader.Close(); err != nil {
			t.Errorf("closing the reading connection: %v", err)
		}
	})
	return reader
}

// pagesRead is how many database pages page's query asks the page cache for on reader, found
// there or read from the file alike, so the count is the plan's and not the cache's. The page is
// run once first: a connection's first run of a query also reads the schema to compile it.
func pagesRead(t *testing.T, reader *sql.Conn, name string, page func() error) int {
	t.Helper()
	if err := page(); err != nil {
		t.Fatalf("%s: %v", name, err)
	}
	pageCacheAsks(t, reader)
	if err := page(); err != nil {
		t.Fatalf("%s: %v", name, err)
	}
	return pageCacheAsks(t, reader)
}

// pageCacheAsks is how many pages reader asked its page cache for since this was last called.
func pageCacheAsks(t *testing.T, reader *sql.Conn) int {
	t.Helper()
	asks := 0
	err := reader.Raw(func(driverConn any) error {
		counters, isCounted := driverConn.(sqlite.DBStatus)
		if !isCounted {
			return fmt.Errorf("the driver's connection, a %T, counts no pages", driverConn)
		}
		for _, counter := range []sqlite.DBStatusOp{sqlite.DBStatusCacheHit, sqlite.DBStatusCacheMiss} {
			count, _, err := counters.Status(counter, true)
			if err != nil {
				return err //nolint:wrapcheck // a test
			}
			asks += count
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return asks
}

// bestOf is the shortest of times runs of page, on the wall clock.
func bestOf(t *testing.T, name string, times int, page func() error) time.Duration {
	t.Helper()
	wall := clock.System{}
	best := time.Hour
	for range times {
		started := wall.Now()
		if err := page(); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		best = min(best, wall.Now().Sub(started))
	}
	return best
}

// referencePages are the first page of each browse list at the reference scale, by name, each read
// through reader: the database's reading connections, or one of them.
func referencePages(t *testing.T, database *Database, reader sqlcgen.DBTX) map[string]func() error {
	t.Helper()
	filmIDs := pageOfIDs(t, database, "SELECT id FROM work WHERE kind = 'movie' ORDER BY id LIMIT 60")
	var named []string
	for _, row := range queryRows(t, database, "SELECT id FROM sequence ORDER BY id LIMIT 60", 1) {
		named = append(named, "["+row[0]+",\"aired\"]")
	}
	orderings := "[" + strings.Join(named, ",") + "]"
	queries := sqlcgen.New(reader)
	ctx := t.Context()
	pages := map[string]func() error{
		"films by name": func() error {
			first := sqlcgen.ListFilmsByNameParams{
				Locale: "en", AfterKey: []byte{}, MaxRows: 60, IsEveryLibrary: 1, LibraryIdsJSON: "[]",
			}
			_, err := queries.ListFilmsByName(ctx, first)
			return err //nolint:wrapcheck // a test
		},
		// A person's, who reaches the films alone: each film is listed by its versions' coverage of
		// the libraries they reach (D363 section 8).
		"films by name, a person's": func() error {
			first := sqlcgen.ListFilmsByNameParams{
				Locale: "en", AfterKey: []byte{}, MaxRows: 60, IsEveryLibrary: 0, LibraryIdsJSON: "[1]",
			}
			_, err := queries.ListFilmsByName(ctx, first)
			return err //nolint:wrapcheck // a test
		},
		"series newest first, a person's": func() error {
			first := sqlcgen.ListSeriesByAddedParams{
				BeforeFoundAtMs: 1 << 62, BeforeModifiedAtMs: 1 << 62, BeforeID: 1 << 62, MaxRows: 60,
				IsEveryLibrary: 0,
				LibraryIdsJSON: "[2]",
			}
			_, err := queries.ListSeriesByAdded(ctx, first)
			return err //nolint:wrapcheck // a test
		},
		"films newest first": func() error {
			first := sqlcgen.ListFilmsByAddedParams{
				BeforeFoundAtMs: 1 << 62, BeforeModifiedAtMs: 1 << 62, BeforeID: 1 << 62, MaxRows: 60,
				IsEveryLibrary: 1,
				LibraryIdsJSON: "[]",
			}
			_, err := queries.ListFilmsByAdded(ctx, first)
			return err //nolint:wrapcheck // a test
		},
		"series by name": func() error {
			first := sqlcgen.ListSeriesByNameParams{
				Locale: "en", AfterKey: []byte{}, MaxRows: 60, IsEveryLibrary: 1, LibraryIdsJSON: "[]",
			}
			_, err := queries.ListSeriesByName(ctx, first)
			return err //nolint:wrapcheck // a test
		},
		"series newest first": func() error {
			first := sqlcgen.ListSeriesByAddedParams{
				BeforeFoundAtMs: 1 << 62, BeforeModifiedAtMs: 1 << 62, BeforeID: 1 << 62, MaxRows: 60,
				IsEveryLibrary: 1,
				LibraryIdsJSON: "[]",
			}
			_, err := queries.ListSeriesByAdded(ctx, first)
			return err //nolint:wrapcheck // a test
		},
		"a page of films' progress": func() error {
			_, err := queries.ListWorksPlayPositions(ctx, sqlcgen.ListWorksPlayPositionsParams{
				WorkIdsJSON: filmIDs, UserID: 1,
			})
			return err //nolint:wrapcheck // a test
		},
		// D370: a page's films' watched marks, read by their keys; D185 section 2 measured the same
		// rollup computed from the plays at 0.84 ms.
		"a page of films' watched marks": func() error {
			_, err := queries.ListWorksWatched(ctx, sqlcgen.ListWorksWatchedParams{WorkIdsJSON: filmIDs, UserID: 1})
			return err //nolint:wrapcheck // a test
		},
		// A page of series' episodes with a file, and how many of them the person watched (D370 section 5).
		"a page of series' progress": func() error {
			counted := sqlcgen.CountOrderingMembersParams{
				UserID: 1, OrderingsJSON: orderings, IsEveryLibrary: 1, LibraryIdsJSON: "[]",
			}
			_, err := queries.CountOrderingMembers(ctx, counted)
			return err //nolint:wrapcheck // a test
		},
		"a series' episodes": func() error {
			_, err := queries.ListSeriesEpisodeDetails(ctx, sqlcgen.ListSeriesEpisodeDetailsParams{
				SequenceID: int64(refFilms) + 1, OrderingName: "aired", IsEveryLibrary: 1, LibraryIdsJSON: "[]",
			})
			return err //nolint:wrapcheck // a test
		},
	}
	return pages
}
