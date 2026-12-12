-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A place's library is found by one seek among its node's live folders (D671 §3). Step 0117's view
-- built each folder's two path bounds anew for every place and folder, then looked among the
-- folders inside each folder above the place: the series' progress page did a sixth more work with
-- eleven folders, and ran 29% slower on CI's machine (v0.8.40's failed runs;
-- refscale_folders_test.go).
--
-- The bounds are now kept in an index: the bytes every path under a folder lies between, as the
-- node reported them. The folders above one place each lie inside the next, so each one's lower
-- bound begins with the one before it and the deepest folder's is the greatest: the view takes
-- the first folder, from the greatest lower bound below the place's path downwards, whose upper
-- bound lies above it. No two live folders of a node share a path (step 0117's unique index), so
-- that path names one folder. The page runs faster than before step 0117. The view still says the
-- place lies between its folder's bounds, which the folder found satisfies already, so that a
-- library's own lists read the places under its folders and not every place.
CREATE INDEX library_root_bounds ON library_root(node_id,
  CAST(CASE WHEN root_path = '/' THEN '/' ELSE root_path || '/' END AS BLOB),
  CAST(CASE WHEN root_path = '/' THEN '0' ELSE root_path || '0' END AS BLOB)) WHERE retired_at IS NULL;
DROP VIEW version_library;
DROP VIEW library_place;
CREATE VIEW library_place AS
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
  AND library_root.root_path = (
    SELECT above.root_path FROM library_root AS above
    WHERE above.node_id = place.node_id AND above.retired_at IS NULL
      AND place.reported_path_raw > CAST(CASE WHEN above.root_path = '/' THEN '/'
        ELSE above.root_path || '/' END AS BLOB)
      AND place.reported_path_raw < CAST(CASE WHEN above.root_path = '/' THEN '0'
        ELSE above.root_path || '0' END AS BLOB)
    ORDER BY CAST(CASE WHEN above.root_path = '/' THEN '/' ELSE above.root_path || '/' END AS BLOB) DESC
    LIMIT 1);
CREATE VIEW version_library AS
SELECT file_filing.version_id, file_filing.file_id, library_place.place_id, library_place.library_id
FROM file_filing
JOIN library_place ON library_place.file_id = file_filing.file_id
  AND library_place.library_kind = file_filing.library_kind
WHERE file_filing.version_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM system_library WHERE system_library.library_id = library_place.library_id);
