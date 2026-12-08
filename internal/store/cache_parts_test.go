// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	_ "embed" // the cache schema as released at version 62
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

//go:embed testdata/cache-schema-v62.sql
var cacheSchemaVersion62 string

// threePartSchema is a cache schema of three parts at the versions given: gamma's rows name alpha's
// (alpha_id), so alpha's header says gamma is discarded with it.
func threePartSchema(alphaVersion, betaVersion, gammaVersion int) string {
	return fmt.Sprintf(`-- a cache schema of three parts
-- cache part alpha version %d, discarded with it: gamma
CREATE TABLE alpha (id INTEGER PRIMARY KEY AUTOINCREMENT, note TEXT NOT NULL) STRICT;
CREATE INDEX alpha_note ON alpha(note);
-- cache part beta version %d
CREATE TABLE beta (id INTEGER PRIMARY KEY, note TEXT NOT NULL) STRICT;
CREATE TRIGGER beta_ai AFTER INSERT ON beta BEGIN UPDATE beta SET note = note WHERE id = NEW.id; END;
-- cache part gamma version %d
CREATE TABLE gamma (id INTEGER PRIMARY KEY, alpha_id INTEGER NOT NULL) STRICT;
`, alphaVersion, betaVersion, gammaVersion)
}

// openCacheOfSchemaAt opens the cache at path with schema, closed when the test ends.
func openCacheOfSchemaAt(t *testing.T, path, schema string) *Cache {
	t.Helper()
	cache, err := openCacheOfSchema(t.Context(), path, testOpenOptions(), schema)
	if err != nil {
		t.Fatalf("open the cache: %v", err)
	}
	t.Cleanup(func() {
		if err := cache.Close(); err != nil {
			t.Errorf("Close: %v", err)
		}
	})
	return cache
}

// rowCount is how many rows table holds, or -1 when there is no such table.
func rowCount(t *testing.T, database *Database, table string) int {
	t.Helper()
	const tableNamed = "SELECT name FROM sqlite_schema WHERE type = 'table' AND name = '"
	if len(queryRows(t, database, tableNamed+table+"'", 1)) == 0 {
		return -1
	}
	count, err := strconv.Atoi(queryRows(t, database, "SELECT count(*) FROM "+table, 1)[0][0])
	if err != nil {
		t.Fatal(err)
	}
	return count
}

// writeThreeParts opens a three-part cache at path with every part at version 1, writes a row to
// each table, and closes it.
func writeThreeParts(t *testing.T, path string) {
	t.Helper()
	cache, err := openCacheOfSchema(t.Context(), path, testOpenOptions(), threePartSchema(1, 1, 1))
	if err != nil {
		t.Fatal(err)
	}
	if discarded := cache.PartsDiscardedAtOpen(); len(discarded) != 0 {
		t.Errorf("a new file discarded %v; want nothing", discarded)
	}
	execRaw(t, cache.database, "INSERT INTO alpha (note) VALUES ('a')", "INSERT INTO beta (note) VALUES ('b')",
		"INSERT INTO gamma (alpha_id) VALUES (1)")
	if err := cache.Close(); err != nil {
		t.Fatal(err)
	}
}

func TestOpenCache_RebuildsEmptyAPartWhoseVersionChangedAndKeepsTheOthersRows(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "cache.db")
	writeThreeParts(t, path)
	cache := openCacheOfSchemaAt(t, path, threePartSchema(1, 2, 1))
	if discarded := cache.PartsDiscardedAtOpen(); !slices.Equal(discarded, []string{"beta"}) {
		t.Errorf("discarded %v; want [beta], the part whose version changed", discarded)
	}
	for table, want := range map[string]int{"alpha": 1, "beta": 0, "gamma": 1} {
		if got := rowCount(t, cache.database, table); got != want {
			t.Errorf("%s holds %d rows; want %d", table, got, want)
		}
	}
	triggers := queryRows(t, cache.database, "SELECT name FROM sqlite_schema WHERE name = 'beta_ai'", 1)
	if len(triggers) != 1 {
		t.Errorf("beta's trigger after its rebuild: %v; want it built again", triggers)
	}
}

func TestOpenCache_DiscardsWithAPartThePartsItsHeaderSaysGoWithIt(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "cache.db")
	writeThreeParts(t, path)
	cache := openCacheOfSchemaAt(t, path, threePartSchema(2, 1, 1))
	if discarded := cache.PartsDiscardedAtOpen(); !slices.Equal(discarded, []string{"alpha", "gamma"}) {
		t.Errorf("discarded %v; want [alpha gamma]: gamma's rows name alpha's", discarded)
	}
	for table, want := range map[string]int{"alpha": 0, "beta": 1, "gamma": 0} {
		if got := rowCount(t, cache.database, table); got != want {
			t.Errorf("%s holds %d rows; want %d", table, got, want)
		}
	}
	// alpha's ids start again from 1: a gamma row kept would have named the wrong alpha.
	execRaw(t, cache.database, "INSERT INTO alpha (note) VALUES ('again')")
	if ids := queryRows(t, cache.database, "SELECT id FROM alpha", 1); len(ids) != 1 || ids[0][0] != "1" {
		t.Errorf("alpha's ids after its rebuild: %v; want [1]", ids)
	}
}

func TestOpenCache_DropsAPartTheSchemaNoLongerHas(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "cache.db")
	writeThreeParts(t, path)
	withoutBeta := regexp.MustCompile(`(?s)-- cache part beta.*?(-- cache part gamma)`).
		ReplaceAllString(threePartSchema(1, 1, 1), "$1")
	cache := openCacheOfSchemaAt(t, path, withoutBeta)
	if discarded := cache.PartsDiscardedAtOpen(); !slices.Equal(discarded, []string{"beta"}) {
		t.Errorf("discarded %v; want [beta], the part the schema no longer has", discarded)
	}
	const betaObjects = "SELECT name FROM sqlite_schema WHERE name LIKE 'beta%'"
	if rows := queryRows(t, cache.database, betaObjects, 1); len(rows) > 0 {
		t.Errorf("beta's objects %v are still there; want them dropped", rows)
	}
	if rows := queryRows(t, cache.database, "SELECT name FROM cache_part WHERE name = 'beta'", 1); len(rows) != 0 {
		t.Errorf("beta is still recorded")
	}
	if got := rowCount(t, cache.database, "alpha"); got != 1 {
		t.Errorf("alpha holds %d rows; want its one kept", got)
	}
}

// writeVersion62Cache writes a cache.db as cache schema version 62, the last kept whole, built it,
// with a job, a chunk store and a scrub bar's run in it.
func writeVersion62Cache(t *testing.T, path string) {
	t.Helper()
	database, err := open(t.Context(), path, testOpenOptions(), CacheApplicationID)
	if err != nil {
		t.Fatal(err)
	}
	execRaw(t, database, fmt.Sprintf("PRAGMA application_id = %d", CacheApplicationID), "PRAGMA user_version = 62",
		cacheSchemaVersion62,
		"INSERT INTO job (kind, runnable_at, created_at) VALUES ('scan', 1, 1)",
		"INSERT INTO chunk_store (source_file, stream, store_key) VALUES (1, 'picture', 'k')",
		"INSERT INTO trickplay (payload_hash, version, video_stream_index) VALUES (x'01', 1, 0)")
	if err := database.Close(); err != nil {
		t.Fatal(err)
	}
}

// A file of cache schema version 62 is adopted as every part at version 1, its rows kept, recorded
// with exactly the objects it holds; once a part moves on, that part alone is discarded.
func TestOpenCache_AdoptsAFileOfTheLastVersionKeptWholeWithItsRows(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "cache.db")
	writeVersion62Cache(t, path)
	cache := openCacheAt(t, path)
	if discarded := cache.PartsDiscardedAtOpen(); len(discarded) != 0 {
		t.Errorf("adopting version 62 discarded %v; want nothing", discarded)
	}
	for _, table := range []string{"job", "chunk_store", "trickplay"} {
		if got := rowCount(t, cache.database, table); got != 1 {
			t.Errorf("%s holds %d rows after adoption; want its one kept", table, got)
		}
	}
	if version := queryRows(t, cache.database, "PRAGMA user_version", 1); version[0][0] != "63" {
		t.Errorf("user_version after adoption = %s; want 63, a cache kept by parts", version[0][0])
	}
	recorded := recordedObjects(t, cache.database)
	var held []string
	for _, row := range queryRows(t, cache.database, "SELECT name FROM sqlite_schema "+
		"WHERE name NOT LIKE 'sqlite_%' AND name <> 'cache_part' ORDER BY name", 1) {
		held = append(held, row[0])
	}
	if got := slices.Sorted(maps.Keys(recorded)); !slices.Equal(got, held) {
		t.Errorf("the adoption recorded %v; the file holds %v", got, held)
	}

	movedOn := strings.Replace(cacheSchema, "-- cache part pictures version 1", "-- cache part pictures version 2", 1)
	later := filepath.Join(t.TempDir(), "cache.db")
	writeVersion62Cache(t, later)
	laterCache := openCacheOfSchemaAt(t, later, movedOn)
	if discarded := laterCache.PartsDiscardedAtOpen(); !slices.Equal(discarded, []string{"pictures"}) {
		t.Errorf("adopting version 62 under a later pictures part discarded %v; want [pictures]", discarded)
	}
	for table, want := range map[string]int{"job": 1, "chunk_store": 1, "trickplay": 0} {
		if got := rowCount(t, laterCache.database, table); got != want {
			t.Errorf("%s holds %d rows; want %d", table, got, want)
		}
	}
}

func TestOpenCache_ReportsAFileOfAnotherOldVersionAsOutdated(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "cache.db")
	database, err := open(t.Context(), path, testOpenOptions(), CacheApplicationID)
	if err != nil {
		t.Fatal(err)
	}
	execRaw(t, database, fmt.Sprintf("PRAGMA application_id = %d", CacheApplicationID), "PRAGMA user_version = 61",
		"CREATE TABLE job (id INTEGER PRIMARY KEY) STRICT")
	if err := database.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err := OpenCache(t.Context(), path, testOpenOptions()); !errors.Is(err, ErrCacheOutdated) {
		t.Errorf("OpenCache over version 61 = %v; want ErrCacheOutdated", err)
	}
}

// recordedObjects maps each object the file records to the part it was built for.
func recordedObjects(t *testing.T, database *Database) map[string]string {
	t.Helper()
	partOf := map[string]string{}
	for _, row := range queryRows(t, database, "SELECT name, objects_json FROM cache_part", 2) {
		var objects []cacheObject
		if err := json.Unmarshal([]byte(row[1]), &objects); err != nil {
			t.Fatal(err)
		}
		for _, object := range objects {
			partOf[object.Name] = row[0]
		}
	}
	return partOf
}

// The embedded schema's own invariant (D646): every table is in a part; an index or a trigger is in
// its table's part; no foreign key crosses parts; and a column <table>_id naming a table of another
// part is covered by that part's "discarded with it", so a part rebuilt never leaves rows naming
// its old ids.
func TestCacheParts_EveryTableIsInAPartAndNothingNamesAnotherPartsRowsUndeclared(t *testing.T) {
	t.Parallel()
	parts, err := CacheParts()
	if err != nil {
		t.Fatal(err)
	}
	cache := openCacheAt(t, filepath.Join(t.TempDir(), "cache.db"))
	partOf := recordedObjects(t, cache.database)
	objects := queryRows(t, cache.database, "SELECT type, name, tbl_name FROM sqlite_schema "+
		"WHERE name NOT LIKE 'sqlite_%' AND name <> 'cache_part'", 3)
	if len(objects) == 0 {
		t.Fatal("the cache holds no object; the test reads nothing")
	}
	for _, object := range objects {
		kind, name, table := object[0], object[1], object[2]
		part, isInAPart := partOf[name]
		switch {
		case !isInAPart:
			t.Errorf("%s %s is in no part", kind, name)
		case partOf[table] != part:
			t.Errorf("%s %s is in part %s, its table %s in %s", kind, name, part, table, partOf[table])
		}
		if kind == "table" {
			checkTableNamesNoOtherPartsRowsUndeclared(t, cache.database, name, partOf, parts)
		}
	}
}

// checkTableNamesNoOtherPartsRowsUndeclared fails t when table has a foreign key to another part's
// table, or a column <table>_id naming another part's table whose discard does not take table's.
func checkTableNamesNoOtherPartsRowsUndeclared(
	t *testing.T, database *Database, table string, partOf map[string]string, parts []CachePart,
) {
	t.Helper()
	part := partOf[table]
	const foreignKeys = "SELECT \"table\" FROM pragma_foreign_key_list('"
	for _, key := range queryRows(t, database, foreignKeys+table+"')", 1) {
		if partOf[key[0]] != part {
			t.Errorf("table %s (part %s) has a foreign key to %s (part %s); none may cross parts", table, part,
				key[0], partOf[key[0]])
		}
	}
	for _, column := range queryRows(t, database, "SELECT name FROM pragma_table_info('"+table+"')", 1) {
		named, isAnID := strings.CutSuffix(column[0], "_id")
		namedPart, isACacheTable := partOf[named]
		if isAnID && isACacheTable && namedPart != part && !discardTakes(parts, namedPart, part) {
			t.Errorf("%s.%s names part %s's rows, and %s's header does not say %s is discarded with it",
				table, column[0], namedPart, namedPart, part)
		}
	}
}

// discardTakes is whether discarding part discards other, directly or through the parts it takes.
func discardTakes(parts []CachePart, part, other string) bool {
	discardedWith := map[string][]string{}
	for _, each := range parts {
		discardedWith[each.Name] = each.DiscardedWithIt
	}
	seen, next := map[string]bool{part: true}, []string{part}
	for len(next) > 0 {
		current := next[0]
		next = next[1:]
		for _, each := range discardedWith[current] {
			if !seen[each] {
				seen[each], next = true, append(next, each)
			}
		}
	}
	return seen[other]
}

func TestParseCacheParts_RefusesAStatementInNoPartAndAHeaderMistyped(t *testing.T) {
	t.Parallel()
	for _, schema := range []string{
		"CREATE TABLE before (id INTEGER PRIMARY KEY) STRICT;\n-- cache part a version 1\n",
		"-- cache part a version one\nCREATE TABLE a (id INTEGER PRIMARY KEY) STRICT;\n",
		"-- cache part a version 1, discarded with it: b\n",
		"-- cache part a version 1\n-- cache part a version 2\n",
		"-- only a comment\n",
	} {
		if _, err := parseCacheParts(schema); err == nil {
			t.Errorf("parseCacheParts(%q) accepted it; want it refused", schema)
		}
	}
	parts, err := parseCacheParts(threePartSchema(1, 2, 3))
	if err != nil || len(parts) != 3 || parts[1].Name != "beta" || parts[1].Version != 2 ||
		!slices.Equal(parts[0].DiscardedWithIt, []string{"gamma"}) {
		t.Errorf("parseCacheParts = %+v, %v; want alpha, beta at 2 and gamma, alpha discarding gamma", parts, err)
	}
}
