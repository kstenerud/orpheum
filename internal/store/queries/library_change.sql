-- SPDX-License-Identifier: AGPL-3.0-or-later
-- What a change to the libraries' folders would do, said before it is done (D671 section 6): read in
-- the change's own transaction before it and after it, which is then rolled back.

-- name: ListOwnersOfFilesUnder :many
-- Each library owning a live place of a file that has a live place under a folder on a node (by the
-- range ListUncoveredFilesUnder reads), with its kind and name: the view's own answer, so the change
-- is judged by the rule every list reads (D671 section 3).
SELECT DISTINCT library_place.file_id, library_place.library_id, library_place.library_kind,
  library.name AS library_name
FROM library_place
JOIN library ON library.id = library_place.library_id
WHERE library_place.file_id IN (
  SELECT place.file_id FROM place
  WHERE place.node_id = sqlc.arg(node_id) AND place.removed_at_ms IS NULL
    AND place.reported_path_raw > CAST(sqlc.arg(after) AS BLOB)
    AND place.reported_path_raw < CAST(sqlc.arg(before) AS BLOB))
ORDER BY library_place.file_id, library_place.library_id;

-- name: ListTitlesFiledUnder :many
-- Up to two of the films and series a library files from the live places under a folder on a node,
-- but not under the folder between but_after and but_before (none when the two are equal), an episode
-- by its series: a folder whose parent holds one title alone, outside the folder as well, lies inside
-- that title's folder (D671 section 6). Extras and other videos are not titles of their own here.
SELECT DISTINCT CAST(coalesce((
    SELECT series_member.sequence_id FROM series_member WHERE series_member.member_work = version.work_id LIMIT 1
  ), version.work_id) AS INTEGER) AS title_id
FROM place
CROSS JOIN version_library ON version_library.place_id = place.id
CROSS JOIN version ON version.id = version_library.version_id
CROSS JOIN "work" ON "work".id = version.work_id AND "work".kind IN ('movie', 'episode')
WHERE place.node_id = sqlc.arg(node_id) AND place.removed_at_ms IS NULL
  AND place.reported_path_raw > CAST(sqlc.arg(after) AS BLOB)
  AND place.reported_path_raw < CAST(sqlc.arg(before) AS BLOB)
  AND NOT (place.reported_path_raw > CAST(sqlc.arg(but_after) AS BLOB)
    AND place.reported_path_raw < CAST(sqlc.arg(but_before) AS BLOB))
LIMIT 2;
