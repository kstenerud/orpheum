-- SPDX-License-Identifier: AGPL-3.0-or-later
-- The sweep for videos to make the scrub bar's pictures of (trickplay.md section 4). What is made is
-- kept in cache.db (internal/store/cache/queries/trickplay.sql), which this database cannot join, so
-- the sweep leaves out there the bytes already made or failed.

-- name: ListVideosForTrickplay :many
-- The live videos with a picture, among the ids after after_id and up to through_id, with where each
-- is, its bytes' payload hash and its kept probe, whose facts say the version its pictures are
-- wanted at (D649 section 1). A picture is a video stream that is not a cover
-- (stream.is_attached_picture, migration 0097): a file of covers alone is never listed. A file no
-- library covers is listed by no sweep, as ListFilesToReadThrough says; whether one is under a root
-- or disk that is unavailable is the library's rule (library.Unavailability), which the sweep asks.
SELECT f.id, own.node_id, own.reported_path_raw, CAST(f.payload_hash AS BLOB) AS payload_hash,
  file_probe.probe_json
FROM file f
CROSS JOIN file_place ON file_place.file_id = f.id
CROSS JOIN place AS own ON own.id = file_place.place_id
CROSS JOIN file_probe ON file_probe.file_id = f.id
WHERE f.id > sqlc.arg(after_id) AND f.id <= sqlc.arg(through_id) AND own.removed_at_ms IS NULL
  AND own.read_outcome = 'read' AND f.sidecar_kind IS NULL AND f.payload_hash IS NOT NULL
  AND EXISTS (SELECT 1 FROM library_place WHERE library_place.place_id = own.id)
  AND EXISTS (SELECT 1 FROM stream s WHERE s.video_file = f.id AND s.kind = 'video' AND s.is_attached_picture = 0)
ORDER BY f.id;

-- name: ListPayloadHashesOfFiles :many
-- Every payload hash a file row still names, removed or not: what cache.db's trickplay is kept for.
-- A file's row goes at its purge (removedFilesKeptDays), and its pictures with it.
SELECT DISTINCT CAST(payload_hash AS BLOB) AS payload_hash FROM file WHERE payload_hash IS NOT NULL;

-- name: ListPayloadHashesOfFileIDs :many
-- The payload hashes of the files named, a JSON array of ids: the bytes whose failed pictures a
-- rescan or a node's new FFmpeg forgets in cache.db (D535 sections 8, 9).
SELECT DISTINCT CAST(payload_hash AS BLOB) AS payload_hash FROM file
WHERE payload_hash IS NOT NULL AND id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT)));
