-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Libraries and the node roots they cover (schema.md, Libraries; D184, D107).

-- name: InsertLibrary :one
INSERT INTO library (name, kind, metadata_source, change_detection, check_every_hours, is_writable, created_at)
VALUES (
  sqlc.arg(name), sqlc.arg(kind), sqlc.arg(metadata_source), sqlc.arg(change_detection),
  sqlc.arg(check_every_hours), sqlc.arg(is_writable), sqlc.arg(created_at)
)
RETURNING id;

-- name: InsertLibraryRoot :exec
-- A library's folder, or one it had and retired, live again: a library that covers it again finds
-- what it held as it was (D363 section 10).
INSERT INTO library_root (library_id, node_id, root_path)
VALUES (sqlc.arg(library_id), sqlc.arg(node_id), sqlc.arg(path))
ON CONFLICT (library_id, node_id, root_path) DO UPDATE SET retired_at = NULL
-- Only when it changes something (D303, DL9).
WHERE library_root.retired_at IS NOT NULL;

-- name: GetLiveLibraryByName :one
-- A visible library's name: the system library's is outside the libraries' name space (D435 section 3).
SELECT id, name, kind
FROM library
WHERE name = ? AND removed_at IS NULL AND id NOT IN (SELECT library_id FROM system_library)
ORDER BY id
LIMIT 1;

-- name: ListLibraries :many
-- Every live library a person may see: never the system library (D435 section 2).
SELECT id, name, kind, metadata_source, change_detection, check_every_hours, is_writable, created_at
FROM library
WHERE removed_at IS NULL AND id NOT IN (SELECT library_id FROM system_library)
ORDER BY name, id;

-- name: GetLibrary :one
-- A live library a person may see, change or give: the system library is no page's (D435 section 1).
SELECT id, name, kind, metadata_source, change_detection, check_every_hours, is_writable, created_at
FROM library
WHERE id = sqlc.arg(id) AND removed_at IS NULL AND id NOT IN (SELECT library_id FROM system_library);

-- name: ListLibraryRootStates :many
-- A library's roots with their node, the root of the scan that reads each, the outermost live library
-- folder on its node at or above it, of whichever library (D363 section 2), and that scan's last
-- outcome: whether the files are available, and a withheld scan's reason (D208).
SELECT library_root.root_path, library_root.node_id, node.name AS node_name,
  CAST(coalesce((
    SELECT outer_root.root_path FROM library_root AS outer_root
    JOIN library ON library.id = outer_root.library_id AND library.removed_at IS NULL
    WHERE outer_root.node_id = library_root.node_id AND outer_root.retired_at IS NULL
      AND (outer_root.root_path = library_root.root_path OR outer_root.root_path = '/'
        OR substr(library_root.root_path, 1, length(outer_root.root_path) + 1) = outer_root.root_path || '/')
    ORDER BY length(outer_root.root_path) LIMIT 1), library_root.root_path) AS TEXT) AS scan_root_path,
  root_state.last_scan_outcome, root_state.is_last_scan_partial, root_state.last_scan_at, root_state.withheld_reason
FROM library_root
JOIN node ON node.id = library_root.node_id
LEFT JOIN root_state ON root_state.node_id = library_root.node_id AND root_state.root_path = (
  SELECT outer_root.root_path FROM library_root AS outer_root
  JOIN library ON library.id = outer_root.library_id AND library.removed_at IS NULL
  WHERE outer_root.node_id = library_root.node_id AND outer_root.retired_at IS NULL
    AND (outer_root.root_path = library_root.root_path OR outer_root.root_path = '/'
      OR substr(library_root.root_path, 1, length(outer_root.root_path) + 1) = outer_root.root_path || '/')
  ORDER BY length(outer_root.root_path) LIMIT 1)
WHERE library_root.library_id = sqlc.arg(library_id) AND library_root.retired_at IS NULL
ORDER BY library_root.root_path;

-- name: GetLiveFolderLibraryName :one
-- The name of the live library whose live folder is at a node's path: one at most (D671 section 2).
SELECT library.name
FROM library_root
JOIN library ON library.id = library_root.library_id AND library.removed_at IS NULL
WHERE library_root.node_id = sqlc.arg(node_id) AND library_root.root_path = sqlc.arg(root_path)
  AND library_root.retired_at IS NULL;

-- name: ListLibraryFoldersNowInAnotherLibrary :many
-- A library's retired folders that another live library has now, at the same node and path: what
-- the upgrade took from it, or a give did, which the Libraries page offers to give back (D671
-- sections 8 and 10). Read from the folders as they are, so nothing records it apart.
SELECT retired.root_path, node.name AS node_name, holder.library_id AS now_in_library_id
FROM library_root AS retired
JOIN library_root AS holder ON holder.node_id = retired.node_id AND holder.root_path = retired.root_path
  AND holder.retired_at IS NULL
JOIN library ON library.id = holder.library_id AND library.removed_at IS NULL
JOIN node ON node.id = retired.node_id
WHERE retired.library_id = sqlc.arg(library_id) AND retired.retired_at IS NOT NULL
  AND holder.library_id <> retired.library_id
ORDER BY node.name, retired.root_path;

-- name: SetLibraryChangeDetection :execrows
-- How a live library notices changes, chosen again by an admin: watching, checking every so many
-- hours, or only when asked (D184; the owner, 2026-10-09); and its hours between checks, which it
-- keeps whatever it notices changes by: NULL keeps those it has (D541 section 1).
UPDATE library SET revision = revision + 1, change_detection = sqlc.arg(change_detection),
  check_every_hours = coalesce(sqlc.narg(check_every_hours), check_every_hours)
WHERE id = sqlc.arg(id) AND removed_at IS NULL;

-- name: ListCheckedRoots :many
-- Every live root of a library that notices changes by itself, watching or checking every so many
-- hours, with when it was last scanned: what the scan schedule reads (D27, D272 section 1).
SELECT DISTINCT library_root.node_id, library_root.root_path, library.change_detection,
  library.check_every_hours, root_state.last_scan_at
FROM library_root
JOIN library ON library.id = library_root.library_id AND library.removed_at IS NULL
LEFT JOIN root_state ON root_state.node_id = library_root.node_id AND root_state.root_path = library_root.root_path
WHERE library_root.retired_at IS NULL AND library.change_detection IN ('watch', 'interval')
ORDER BY library_root.node_id, library_root.root_path;

-- name: ListLiveLibraryFolders :many
-- Every live library folder on every node, whatever the library's change detection: the folders an
-- outside tool's paths are matched against (D619).
SELECT DISTINCT library_root.node_id, library_root.root_path
FROM library_root
JOIN library ON library.id = library_root.library_id AND library.removed_at IS NULL
WHERE library_root.retired_at IS NULL
ORDER BY library_root.node_id, library_root.root_path;

-- name: CountLibraryFilings :many
-- How many live places a library's folders cover in each filing: the scanner view's summary (D163). A
-- video is filed as the library's kind filed it, and unidentified until it has (D363 section 5).
SELECT CAST(CASE WHEN library_place.filing <> 'read' THEN library_place.filing WHEN file.sidecar_kind IS NOT NULL THEN 'attached'
    WHEN library_place.place_id IS NOT library_place.file_id THEN 'copy' ELSE coalesce(file_filing.filing, 'unidentified') END AS TEXT) AS filing, count(*) AS files
FROM library_place
LEFT JOIN file ON file.id = library_place.file_id
LEFT JOIN file_filing ON file_filing.file_id = library_place.place_id
  AND file_filing.library_kind = library_place.library_kind
WHERE library_place.library_id = sqlc.arg(library_id)
GROUP BY 1
ORDER BY 1;

-- name: ListFilesPage :many
-- What the scanner saw (D163): live places by id after a cursor, each with the first live library that
-- covers it, optionally of one library and one filing. A video is filed as that library's kind filed
-- it, and unidentified until it has (D363 section 5); a copy is filed a copy.
SELECT place.id, CAST(coalesce(covering.id, 0) AS INTEGER) AS library_id, place.path,
  CAST(CASE WHEN place.filing <> 'read' THEN place.filing WHEN file.sidecar_kind IS NOT NULL THEN 'attached'
    WHEN place.id IS NOT place.file_id THEN 'copy' ELSE coalesce(file_filing.filing, 'unidentified') END AS TEXT) AS filing,
  coalesce(file_filing.filing_reason, place.filing_reason) AS filing_reason,
  place.error_detail_json, file.size_bytes, place.first_seen_at, place.last_seen_at
FROM place
LEFT JOIN file ON file.id = place.file_id
LEFT JOIN library AS covering ON covering.id = (
  SELECT first.library_id FROM library_place AS first
  WHERE first.place_id = place.id AND (first.library_id = sqlc.narg(library_id) OR sqlc.narg(library_id) IS NULL)
  ORDER BY first.library_id LIMIT 1)
LEFT JOIN file_filing ON file_filing.file_id = place.file_id AND file_filing.library_kind = covering.kind
WHERE place.removed_at IS NULL AND place.id > sqlc.arg(after_id)
  AND (covering.id IS NOT NULL OR sqlc.narg(library_id) IS NULL)
  AND (CAST(CASE WHEN place.filing <> 'read' THEN place.filing WHEN file.sidecar_kind IS NOT NULL THEN 'attached'
    WHEN place.id IS NOT place.file_id THEN 'copy' ELSE coalesce(file_filing.filing, 'unidentified') END AS TEXT)
    = sqlc.narg(filing) OR sqlc.narg(filing) IS NULL)
ORDER BY place.id
LIMIT sqlc.arg(max_rows);

-- name: InsertSystemLibrary :exec
-- Marks a library as the server's system library: one per server, by its kind (D435 section 1).
INSERT INTO system_library (kind, library_id) VALUES ('system', sqlc.arg(library_id));

-- name: IsFileInSystemLibrary :one
-- Whether the system library covers a live place of a file: one a feature plays for any signed-in
-- person who asked for it by what it is (D435 section 6).
SELECT CAST(EXISTS (
  SELECT 1 FROM system_library
  JOIN library_place ON library_place.library_id = system_library.library_id
  WHERE library_place.file_id = CAST(sqlc.arg(file_id) AS INTEGER)
) AS INTEGER) AS is_system;

-- name: GetSystemLibrary :one
-- The server's system library, found by its kind (D435 section 1), with its live folder and that
-- folder's node; NULL folder while it has none.
SELECT library.id, library_root.node_id, library_root.root_path, node.name AS node_name
FROM system_library
JOIN library ON library.id = system_library.library_id
LEFT JOIN library_root ON library_root.library_id = library.id AND library_root.retired_at IS NULL
LEFT JOIN node ON node.id = library_root.node_id
WHERE system_library.kind = 'system'
ORDER BY library_root.root_path
LIMIT 1;

-- name: ListSystemVideos :many
-- The system library's videos: each live place its folder covers that a scan confirmed, by path; a
-- place a repoint moved is not one until the videos are made there and scanned (D435 sections 5, 7).
SELECT library_place.file_id, library_place.path, library_place.node_id, file.size_bytes
FROM system_library
JOIN library_place ON library_place.library_id = system_library.library_id
JOIN place ON place.id = library_place.place_id AND place.is_unconfirmed = 0
JOIN file ON file.id = library_place.file_id
WHERE system_library.kind = 'system'
ORDER BY library_place.path;
