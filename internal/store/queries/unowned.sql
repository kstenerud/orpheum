-- SPDX-License-Identifier: AGPL-3.0-or-later
-- The files no library owns: kept, their work cancelled, their cached data evictable a day after
-- (D671 section 9). cache.db records when (file_unowned).

-- name: ListUnownedFiles :many
-- Every file with a live place none of whose live places a library owns.
SELECT DISTINCT CAST(place.file_id AS INTEGER) AS file_id
FROM place
WHERE place.removed_at_ms IS NULL AND place.file_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM library_place WHERE library_place.file_id = place.file_id)
ORDER BY 1;

-- name: ListArtworkSourceSha256sOfFiles :many
-- The images of the titles the files are filed under, a film or episode's own and its series': what
-- the artwork ceiling keeps of a file no library owns until its time (D671 section 9).
SELECT DISTINCT artwork.source_sha256
FROM artwork
WHERE artwork.source_sha256 IS NOT NULL AND artwork.item_id IN (
  SELECT version.work_id
  FROM file_filing
  CROSS JOIN version ON version.id = file_filing.version_id
  WHERE file_filing.file_id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT)))
  UNION
  SELECT series_member.sequence_id
  FROM file_filing
  CROSS JOIN version ON version.id = file_filing.version_id
  CROSS JOIN series_member ON series_member.member_work = version.work_id
  WHERE file_filing.file_id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT)))
);
