// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// cache.db is kept by parts (D646): cache/schema.sql is divided into named parts, each with its own
// version, and the file records, in cache_part, the version each part was built at and the objects
// built for it. At open, a part whose version changed, or one the schema no longer has, is dropped,
// with every part its header says is discarded with it, and the schema's parts the file lacks are
// built; the other parts and their rows stay. A part dropped loses its rows, not what they name in
// the cache directory: the pictures part's rows are kept again at the next start from the index
// files written beside their sheets (internal/core/trickplay, D649 section 5), so its discard makes
// no picture again.

// cachePartsUserVersion is the user_version of a cache.db kept by parts. Every build before parts
// compared the file's user_version with its one schema version (at most 62), so an older build
// opening a file kept by parts discards it whole.
const cachePartsUserVersion = 63

// cacheLastWholeSchemaVersion is the last schema version a cache.db was versioned whole by
// (v0.8.35): such a file is adopted as every part at version 1 (cacheVersion62Objects).
const cacheLastWholeSchemaVersion = 62

// cachePartHeaderPattern is a part's header line: "-- cache part chunks version 1", with
// ", discarded with it: work" naming the parts whose rows name its rows, which go whenever it does.
var cachePartHeaderPattern = regexp.MustCompile(
	`^-- cache part ([a-z][a-z_]*) version ([1-9][0-9]*)(?:, discarded with it: ([a-z][a-z_]*(?:, [a-z][a-z_]*)*))?$`)

// sqlIdentifierPattern is a schema object's name we drop by name: the bookkeeping's names are
// checked against it before they are written into a DROP statement.
var sqlIdentifierPattern = regexp.MustCompile(`^[a-z][a-z0-9_]*$`)

// CachePart is one named part of cache.db's schema, discarded and built again apart from the others.
type CachePart struct {
	Name string
	// Version is raised on any change to the part's statements: a file built at another version
	// has the part dropped and built again.
	Version int64
	// DiscardedWithIt are the parts whose rows name this part's rows (a job's chunk_store_id), so
	// they are discarded whenever this part is.
	DiscardedWithIt []string
	// statements is the part's SQL, from its header to the next.
	statements string
}

// CacheParts is the embedded cache schema's parts, in the schema's order.
func CacheParts() ([]CachePart, error) {
	return parseCacheParts(cacheSchema)
}

// parseCacheParts divides a cache schema into its parts. Before the first header there may be
// comments alone; a line that begins like a header but is not one is refused.
func parseCacheParts(schema string) ([]CachePart, error) {
	var parts []CachePart
	for number, line := range strings.Split(schema, "\n") {
		header := cachePartHeaderPattern.FindStringSubmatch(line)
		switch {
		case header != nil:
			version, err := strconv.ParseInt(header[2], 10, 64)
			if err != nil {
				return nil, fmt.Errorf("the cache schema's line %d: the version: %w", number+1, err)
			}
			part := CachePart{Name: header[1], Version: version}
			if header[3] != "" {
				part.DiscardedWithIt = strings.Split(header[3], ", ")
			}
			parts = append(parts, part)
		case strings.HasPrefix(line, "-- cache part"):
			return nil, fmt.Errorf("the cache schema's line %d is not a part's header: %q", number+1, line)
		case len(parts) > 0:
			parts[len(parts)-1].statements += line + "\n"
		case strings.TrimSpace(line) != "" && !strings.HasPrefix(strings.TrimSpace(line), "--"):
			return nil, fmt.Errorf("the cache schema's line %d is in no part: %q", number+1, line)
		}
	}
	return parts, checkCacheParts(parts)
}

// checkCacheParts refuses a schema with no part, a part named twice, or one discarded with a part
// that is not in the schema or is itself.
func checkCacheParts(parts []CachePart) error {
	if len(parts) == 0 {
		return errors.New("the cache schema has no part")
	}
	named := map[string]bool{}
	for _, part := range parts {
		if named[part.Name] {
			return fmt.Errorf("the cache schema names part %s twice", part.Name)
		}
		named[part.Name] = true
	}
	for _, part := range parts {
		for _, other := range part.DiscardedWithIt {
			if !named[other] || other == part.Name {
				return fmt.Errorf("cache part %s is discarded with %q, which is no other part of the schema",
					part.Name, other)
			}
		}
	}
	return nil
}

// cacheObject is a table, index, trigger or view built for a part.
type cacheObject struct {
	Type string `json:"type"`
	Name string `json:"name"`
}

// recordedCachePart is a part as the file records it.
type recordedCachePart struct {
	version int64
	objects []cacheObject
}

// cacheVersion62Objects is what cache schema version 62, the last versioned whole, built for each
// part, in the order built: a file at that version is adopted as these parts at version 1.
func cacheVersion62Objects() map[string][]cacheObject {
	tables := func(kind string, names ...string) []cacheObject {
		objects := make([]cacheObject, 0, len(names))
		for _, name := range names {
			objects = append(objects, cacheObject{Type: kind, Name: name})
		}
		return objects
	}
	return map[string][]cacheObject{
		"work": slices.Concat(
			tables("table", "job"),
			tables("index", "job_claim", "job_open_target", "job_open_item", "job_open_file", "job_state",
				"job_wanted", "job_finished"),
			tables("table", "scan", "scan_batch"), tables("index", "scan_batch_of_scan"),
			tables("table", "rescan"), tables("index", "rescan_scope"),
			tables("table", "rescan_given_up", "rematch"), tables("index", "rematch_of_rescan"),
			tables("table", "job_holder"), tables("trigger", "job_au"),
		),
		"pictures": slices.Concat(
			tables("table", "trickplay", "trickplay_sheet"),
			tables("index", "trickplay_sheet_file", "trickplay_version"),
		),
		"chunks": tables("table", "chunk_store"),
		"small": slices.Concat(
			tables("table", "match_candidate", "art_served", "resource_use", "node_run_speed"),
			tables("index", "node_run_speed_kind"),
		),
	}
}

// bringCacheToParts makes the file's parts the schema's, in the open's one transaction, and returns
// the parts it discarded. An empty file is built whole; a file at the last version kept whole is
// adopted; one at any other version is ErrCacheOutdated, for the caller to delete.
func bringCacheToParts(ctx context.Context, transaction *sql.Tx, path string, parts []CachePart) ([]string, error) {
	var objectCount, userVersion int64
	if err := transaction.QueryRowContext(ctx, "SELECT count(*) FROM sqlite_schema").Scan(&objectCount); err != nil {
		return nil, fmt.Errorf("count cache.db's objects: %w", err)
	}
	if err := transaction.QueryRowContext(ctx, "PRAGMA user_version").Scan(&userVersion); err != nil {
		return nil, fmt.Errorf("read cache.db's user_version: %w", err)
	}
	switch {
	case objectCount == 0:
		if err := startCacheBookkeeping(ctx, transaction); err != nil {
			return nil, err
		}
	case userVersion == cachePartsUserVersion:
	case userVersion == cacheLastWholeSchemaVersion:
		if err := adoptWholeSchemaCache(ctx, transaction); err != nil {
			return nil, err
		}
	default:
		return nil, fmt.Errorf("%s: %w (its user_version is %d: neither %d, a cache kept by parts, nor %d, "+
			"the last schema kept whole)", path, ErrCacheOutdated, userVersion, cachePartsUserVersion,
			cacheLastWholeSchemaVersion)
	}
	return reconcileCacheParts(ctx, transaction, parts)
}

// startCacheBookkeeping marks a new file as our cache kept by parts and makes its record of them.
func startCacheBookkeeping(ctx context.Context, transaction *sql.Tx) error {
	for _, statement := range []string{
		fmt.Sprintf("PRAGMA application_id = %d", CacheApplicationID),
		fmt.Sprintf("PRAGMA user_version = %d", cachePartsUserVersion),
		// Each part's version and the objects built for it, as JSON [{"type", "name"}] in the
		// order built (D646). The open's own table, in no part.
		`CREATE TABLE cache_part (
		  name         TEXT PRIMARY KEY,
		  version      INTEGER NOT NULL CHECK (version >= 1),
		  objects_json TEXT NOT NULL
		) WITHOUT ROWID, STRICT`,
	} {
		if _, err := transaction.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("start cache.db's record of its parts: %w", err)
		}
	}
	return nil
}

// adoptWholeSchemaCache records a file built at the last schema version kept whole as every part at
// version 1, with the objects that version built for it, so it is kept rather than discarded.
func adoptWholeSchemaCache(ctx context.Context, transaction *sql.Tx) error {
	var hasRecord int64
	const countRecords = "SELECT count(*) FROM sqlite_schema WHERE type = 'table' AND name = 'cache_part'"
	if err := transaction.QueryRowContext(ctx, countRecords).Scan(&hasRecord); err != nil {
		return fmt.Errorf("look for cache.db's record of its parts: %w", err)
	}
	if hasRecord != 0 {
		return fmt.Errorf("%w (a file at version %d with a record of parts is neither)", ErrCacheOutdated,
			cacheLastWholeSchemaVersion)
	}
	if err := startCacheBookkeeping(ctx, transaction); err != nil {
		return err
	}
	for name, objects := range cacheVersion62Objects() {
		if err := recordCachePart(ctx, transaction, name, 1, objects); err != nil {
			return err
		}
	}
	return nil
}

// reconcileCacheParts drops each recorded part whose version differs from the schema's or that the
// schema no longer has, with the parts discarded with it, then builds each schema part not recorded.
// It returns the names of the parts dropped, sorted.
func reconcileCacheParts(ctx context.Context, transaction *sql.Tx, parts []CachePart) ([]string, error) {
	recorded, err := readCacheParts(ctx, transaction)
	if err != nil {
		return nil, err
	}
	names := cachePartsToDiscard(recorded, parts)
	for _, name := range names {
		if err := dropCachePart(ctx, transaction, name, recorded[name].objects); err != nil {
			return nil, err
		}
	}
	for _, part := range parts {
		if _, isRecorded := recorded[part.Name]; isRecorded && !slices.Contains(names, part.Name) {
			continue
		}
		if err := buildCachePart(ctx, transaction, part); err != nil {
			return nil, err
		}
	}
	return names, nil
}

// cachePartsToDiscard is the recorded parts whose version differs from the schema's or that the
// schema no longer has, with every recorded part their headers say is discarded with them, sorted.
func cachePartsToDiscard(recorded map[string]recordedCachePart, parts []CachePart) []string {
	schemaParts := map[string]CachePart{}
	for _, part := range parts {
		schemaParts[part.Name] = part
	}
	discarded := map[string]bool{}
	var next []string
	for name, record := range recorded {
		if part, isInSchema := schemaParts[name]; !isInSchema || part.Version != record.version {
			discarded[name], next = true, append(next, name)
		}
	}
	for len(next) > 0 {
		name := next[0]
		next = next[1:]
		for _, other := range schemaParts[name].DiscardedWithIt {
			if _, isRecorded := recorded[other]; isRecorded && !discarded[other] {
				discarded[other], next = true, append(next, other)
			}
		}
	}
	return slices.Sorted(maps.Keys(discarded))
}

// readCacheParts reads the file's record of its parts.
func readCacheParts(ctx context.Context, transaction *sql.Tx) (map[string]recordedCachePart, error) {
	rows, err := transaction.QueryContext(ctx, "SELECT name, version, objects_json FROM cache_part")
	if err != nil {
		return nil, fmt.Errorf("read cache.db's parts: %w", err)
	}
	defer func() { _ = rows.Close() }() //nolint:errcheck // a read; rows.Err is checked
	recorded := map[string]recordedCachePart{}
	for rows.Next() {
		var name, objectsJSON string
		var record recordedCachePart
		if err := rows.Scan(&name, &record.version, &objectsJSON); err != nil {
			return nil, fmt.Errorf("read cache.db's parts: %w", err)
		}
		if err := strictjson.Unmarshal([]byte(objectsJSON), &record.objects); err != nil {
			return nil, fmt.Errorf("cache.db's part %s: its objects: %w", name, err)
		}
		recorded[name] = record
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read cache.db's parts: %w", err)
	}
	return recorded, nil
}

// dropCachePart drops a part's objects, the last built first, and its record. A table takes its
// indexes and triggers with it, so each is dropped only if it is still there.
func dropCachePart(ctx context.Context, transaction *sql.Tx, name string, objects []cacheObject) error {
	for _, object := range slices.Backward(objects) {
		var keyword string
		switch object.Type {
		case "table":
			keyword = "TABLE"
		case "index":
			keyword = "INDEX"
		case "trigger":
			keyword = "TRIGGER"
		case "view":
			keyword = "VIEW"
		default:
			return fmt.Errorf("cache.db's part %s records %s as a %q, which is no object it drops", name,
				object.Name, object.Type)
		}
		// The name is our own schema's, recorded by the open and checked as a plain identifier: no
		// value a person gives reaches this statement.
		if !sqlIdentifierPattern.MatchString(object.Name) {
			return fmt.Errorf("cache.db's part %s records an object named %q, which it will not drop", name,
				object.Name)
		}
		if _, err := transaction.ExecContext(ctx, "DROP "+keyword+" IF EXISTS "+object.Name); err != nil {
			return fmt.Errorf("drop cache.db's part %s: %s %s: %w", name, object.Type, object.Name, err)
		}
	}
	if _, err := transaction.ExecContext(ctx, "DELETE FROM cache_part WHERE name = ?", name); err != nil {
		return fmt.Errorf("drop cache.db's record of part %s: %w", name, err)
	}
	return nil
}

// buildCachePart runs a part's statements and records the objects they built, found as those
// sqlite_schema did not hold before.
func buildCachePart(ctx context.Context, transaction *sql.Tx, part CachePart) error {
	before, err := listCacheObjects(ctx, transaction)
	if err != nil {
		return err
	}
	if _, buildErr := transaction.ExecContext(ctx, part.statements); buildErr != nil {
		return fmt.Errorf("build cache.db's part %s: %w", part.Name, buildErr)
	}
	after, err := listCacheObjects(ctx, transaction)
	if err != nil {
		return err
	}
	built := slices.DeleteFunc(after, func(object cacheObject) bool { return slices.Contains(before, object) })
	return recordCachePart(ctx, transaction, part.Name, part.Version, built)
}

// listCacheObjects lists the file's objects in the order built, SQLite's own left out.
func listCacheObjects(ctx context.Context, transaction *sql.Tx) ([]cacheObject, error) {
	rows, err := transaction.QueryContext(ctx,
		"SELECT type, name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY rowid")
	if err != nil {
		return nil, fmt.Errorf("list cache.db's objects: %w", err)
	}
	defer func() { _ = rows.Close() }() //nolint:errcheck // a read; rows.Err is checked
	var objects []cacheObject
	for rows.Next() {
		var object cacheObject
		if err := rows.Scan(&object.Type, &object.Name); err != nil {
			return nil, fmt.Errorf("list cache.db's objects: %w", err)
		}
		objects = append(objects, object)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list cache.db's objects: %w", err)
	}
	return objects, nil
}

// recordCachePart records a part at a version with the objects built for it.
func recordCachePart(
	ctx context.Context, transaction *sql.Tx, name string, version int64, objects []cacheObject,
) error {
	objectsJSON, err := json.Marshal(objects)
	if err != nil {
		return fmt.Errorf("record cache.db's part %s: %w", name, err)
	}
	if _, err := transaction.ExecContext(ctx,
		"INSERT INTO cache_part (name, version, objects_json) VALUES (?, ?, ?)", name, version,
		string(objectsJSON)); err != nil {
		return fmt.Errorf("record cache.db's part %s: %w", name, err)
	}
	return nil
}
