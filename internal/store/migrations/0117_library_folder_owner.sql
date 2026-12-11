-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A place belongs to one library, the one whose live folder is deepest above it on its node, and no
-- two libraries share a folder (D671 §1–3, amending D363 §1, §4, §5).
--
-- First the upgrade of an install whose libraries share a folder (D671 §10). A deleted library's
-- folders are retired, as its delete retires them, so that a live folder is always a live library's.
-- Then a folder two live libraries share stays with the library that files its videos today, the
-- older (the lower id, D664 §4's tie-break between folders of one length), and is retired from every
-- other, as an admin's retire of it would. What it retired is told by the folder's own row, retired
-- at the upgrade's time; no warning is stored, as nothing in the schema records one yet.
UPDATE library_root SET retired_at = CAST(unixepoch('subsec') * 1000 AS INTEGER)
WHERE retired_at IS NULL AND library_id IN (SELECT id FROM library WHERE removed_at IS NOT NULL);
UPDATE library_root SET retired_at = CAST(unixepoch('subsec') * 1000 AS INTEGER)
WHERE library_root.retired_at IS NULL
  AND EXISTS (
    SELECT 1 FROM library_root AS keeper
    WHERE keeper.node_id = library_root.node_id AND keeper.root_path = library_root.root_path
      AND keeper.retired_at IS NULL AND keeper.library_id < library_root.library_id);
-- A live folder's node and path are one library's, held by the database (D671 §2).
DROP INDEX library_root_node;
CREATE UNIQUE INDEX library_root_node ON library_root(node_id, root_path) WHERE retired_at IS NULL;
-- The views are made again with the one condition: no live folder lies deeper above the place on its
-- node (D671 §3); a live folder is a live library's. The pairs of live folders one inside another,
-- nested, are a handful of rows, usually none, read once for a whole statement (DISTINCT, which
-- the unique index makes no difference to, keeps SQLite from folding them into each place's look,
-- where sqlc's parser refuses MATERIALIZED); a place then pays
-- one look among those of its own folder, and only one under a folder with another inside it
-- compares paths, by the same range of the bytes the node reported that a folder's places are read by.
-- Asking each place for the folders inside its own instead made the series' progress page a fifth
-- slower at production's size (refscale_folders_test.go).
DROP VIEW version_library;
DROP VIEW library_place;
CREATE VIEW library_place AS
WITH nested AS (
  SELECT DISTINCT outer_root.node_id, outer_root.root_path AS outer_path, inner_root.root_path AS inner_path
  FROM library_root AS outer_root
  JOIN library_root AS inner_root ON inner_root.node_id = outer_root.node_id AND inner_root.retired_at IS NULL
  WHERE outer_root.retired_at IS NULL
    AND inner_root.root_path > CASE WHEN outer_root.root_path = '/' THEN '/' ELSE outer_root.root_path || '/' END
    AND inner_root.root_path < CASE WHEN outer_root.root_path = '/' THEN '0' ELSE outer_root.root_path || '0' END)
SELECT library_root.library_id, library.kind AS library_kind, library_root.node_id, library_root.root_path,
  place.id AS place_id, place.file_id, place.path, place.reported_path_raw, place.filing, place.first_seen_at
FROM place
JOIN library_root ON library_root.node_id = place.node_id AND library_root.retired_at IS NULL
JOIN library ON library.id = library_root.library_id AND library.removed_at IS NULL
WHERE place.removed_at IS NULL
  AND place.reported_path_raw > CAST(CASE WHEN library_root.root_path = '/' THEN '/'
    ELSE library_root.root_path || '/' END AS BLOB)
  AND place.reported_path_raw < CAST(CASE WHEN library_root.root_path = '/' THEN '0'
    ELSE library_root.root_path || '0' END AS BLOB)
  AND NOT EXISTS (
    SELECT 1 FROM nested WHERE nested.node_id = library_root.node_id AND nested.outer_path = library_root.root_path
      AND place.reported_path_raw > CAST(nested.inner_path || '/' AS BLOB)
      AND place.reported_path_raw < CAST(nested.inner_path || '0' AS BLOB));
CREATE VIEW version_library AS
SELECT file_filing.version_id, file_filing.file_id, library_place.place_id, library_place.library_id
FROM file_filing
JOIN library_place ON library_place.file_id = file_filing.file_id
  AND library_place.library_kind = file_filing.library_kind
WHERE file_filing.version_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM system_library WHERE system_library.library_id = library_place.library_id);
