-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A video's scrub-bar pictures (trickplay.md section 4), by its bytes' payload hash and the
-- trickplay version they were made at: the run's row, and each sheet the node posted
-- (internal/core/trickplay).

-- name: UpsertTrickplay :exec
-- The run's row: what it was made of and at, its end (done_at) or FFmpeg's failure, when that was
-- and the Orpheum version it was on (D583 section 2).
INSERT INTO trickplay (payload_hash, version, video_stream_index, failure, done_at, failed_at, failed_on_version)
VALUES (sqlc.arg(payload_hash), sqlc.arg(version), sqlc.arg(video_stream_index), sqlc.narg(failure),
  sqlc.narg(done_at), sqlc.narg(failed_at), sqlc.narg(failed_on_version))
ON CONFLICT (payload_hash, version) DO UPDATE
SET video_stream_index = excluded.video_stream_index, failure = excluded.failure, done_at = excluded.done_at,
  failed_at = excluded.failed_at, failed_on_version = excluded.failed_on_version
-- Only when it changes something (D303, DL9).
WHERE (trickplay.video_stream_index, trickplay.failure, trickplay.done_at, trickplay.failed_at,
  trickplay.failed_on_version)
  IS NOT (excluded.video_stream_index, excluded.failure, excluded.done_at, excluded.failed_at,
    excluded.failed_on_version);

-- name: GetTrickplay :one
SELECT payload_hash, version, video_stream_index, failure, done_at, failed_at, failed_on_version
FROM trickplay
WHERE payload_hash = sqlc.arg(payload_hash) AND version = sqlc.arg(version);

-- name: ListTrickplaysEndedNewest :many
-- Each payload hash whose pictures are made or failed at some version, with the newest such: the
-- sweep leaves out a file whose pictures ended at the version wanted of it or later (D649 section 1).
SELECT payload_hash, CAST(max(version) AS INTEGER) AS version FROM trickplay
WHERE done_at IS NOT NULL OR failure IS NOT NULL
GROUP BY payload_hash;

-- name: GetTrickplayEndedNewest :one
-- The newest version the bytes' pictures are made or failed at, 0 for none: a run is asked for only
-- below the version wanted (D649 section 1).
SELECT CAST(coalesce(max(version), 0) AS INTEGER) AS version FROM trickplay
WHERE payload_hash = sqlc.arg(payload_hash) AND (done_at IS NOT NULL OR failure IS NOT NULL);

-- name: ListTrickplaySheetVersionsOf :many
-- The versions of the bytes' pictures with a sheet kept, the newest first, and whether each is made
-- whole: which a file's scrub bar is served from (D649 section 3).
SELECT sheet.version,
  CAST(EXISTS (SELECT 1 FROM trickplay AS run WHERE run.payload_hash = sheet.payload_hash
    AND run.version = sheet.version AND run.done_at IS NOT NULL) AS INTEGER) AS is_done
FROM trickplay_sheet AS sheet
WHERE sheet.payload_hash = sqlc.arg(payload_hash)
GROUP BY sheet.version
ORDER BY sheet.version DESC;

-- name: ListTrickplayVersionsOf :many
-- Every version anything is kept of the bytes' pictures at, a run's row or a sheet.
SELECT run.version FROM trickplay AS run WHERE run.payload_hash = sqlc.arg(payload_hash)
UNION
SELECT sheet.version FROM trickplay_sheet AS sheet WHERE sheet.payload_hash = sqlc.arg(payload_hash)
ORDER BY 1;

-- name: ListTrickplaysKept :many
-- Every payload hash and version anything is kept of, a run's row or a sheet: each has an index file
-- beside the sheets (D649 section 5).
SELECT payload_hash, version FROM trickplay
UNION
SELECT payload_hash, version FROM trickplay_sheet;

-- name: ListTrickplaysSuperseded :many
-- Every payload hash and version anything is kept of whose pictures are made at a newer version: the
-- older are thrown out once the newer are made (D649 section 3).
SELECT kept.payload_hash, kept.version
FROM (SELECT payload_hash, version FROM trickplay UNION SELECT payload_hash, version FROM trickplay_sheet) AS kept
WHERE EXISTS (SELECT 1 FROM trickplay AS made WHERE made.payload_hash = kept.payload_hash
  AND made.version > kept.version AND made.done_at IS NOT NULL);

-- name: HasAnyTrickplay :one
-- Whether anything is kept of any bytes' pictures: a start that finds nothing, its pictures thrown
-- out, makes the rows again from the index files beside the sheets (D649 section 5).
SELECT CAST(EXISTS (SELECT 1 FROM trickplay) OR EXISTS (SELECT 1 FROM trickplay_sheet) AS INTEGER) AS is_kept;

-- name: ListTrickplayPayloadHashes :many
-- Every payload hash anything is kept of, at any version, a run's row or a sheet.
SELECT payload_hash FROM trickplay
UNION
SELECT payload_hash FROM trickplay_sheet;

-- name: UpsertTrickplaySheet :exec
-- One sheet the node posted: a repeat of it, as a node that sends again after a lost answer posts,
-- changes nothing, and one made again replaces it.
INSERT INTO trickplay_sheet (payload_hash, version, sheet_index, sheet_sha256_hex, size_bytes, picture_height,
  made_at)
VALUES (sqlc.arg(payload_hash), sqlc.arg(version), sqlc.arg(sheet_index), sqlc.arg(sheet_sha256_hex),
  sqlc.arg(size_bytes), sqlc.arg(picture_height), sqlc.arg(made_at))
ON CONFLICT (payload_hash, version, sheet_index) DO UPDATE
SET sheet_sha256_hex = excluded.sheet_sha256_hex, size_bytes = excluded.size_bytes,
  picture_height = excluded.picture_height, made_at = excluded.made_at
-- Only when it changes something (D303, DL9).
WHERE (trickplay_sheet.sheet_sha256_hex, trickplay_sheet.size_bytes, trickplay_sheet.picture_height)
  IS NOT (excluded.sheet_sha256_hex, excluded.size_bytes, excluded.picture_height);

-- name: ListTrickplaySheets :many
-- The sheets of a video's pictures at the version, in order.
SELECT sheet_index, sheet_sha256_hex, size_bytes, picture_height, made_at
FROM trickplay_sheet
WHERE payload_hash = sqlc.arg(payload_hash) AND version = sqlc.arg(version)
ORDER BY sheet_index;

-- name: ListTrickplaySheetFilesOf :many
-- The files of every sheet of the bytes, at any version: those a forgetting of them may delete.
SELECT DISTINCT sheet_sha256_hex FROM trickplay_sheet WHERE payload_hash = sqlc.arg(payload_hash);

-- name: CountTrickplaySheetsOfFile :one
-- How many sheets name a file: a sheet's image shared by two videos' bytes is kept while one does.
SELECT COUNT(*) FROM trickplay_sheet WHERE sheet_sha256_hex = sqlc.arg(sheet_sha256_hex);

-- name: ListTrickplaySheetFilesAt :many
-- The files of the sheets of the bytes' pictures at the version: those a removal of it may delete.
SELECT DISTINCT sheet_sha256_hex FROM trickplay_sheet
WHERE payload_hash = sqlc.arg(payload_hash) AND version = sqlc.arg(version);

-- name: DeleteTrickplaySheetsAt :execrows
DELETE FROM trickplay_sheet WHERE payload_hash = sqlc.arg(payload_hash) AND version = sqlc.arg(version);

-- name: DeleteTrickplayAt :execrows
DELETE FROM trickplay WHERE payload_hash = sqlc.arg(payload_hash) AND version = sqlc.arg(version);

-- name: DeleteTrickplaySheetsOf :execrows
DELETE FROM trickplay_sheet WHERE payload_hash = sqlc.arg(payload_hash);

-- name: DeleteTrickplayOf :execrows
DELETE FROM trickplay WHERE payload_hash = sqlc.arg(payload_hash);

-- name: ForgetTrickplayFailureOf :execrows
-- The bytes' runs that FFmpeg failed, at every version: a rescan or a node's new FFmpeg forgets them,
-- and the sweep asks for the pictures again, after the sheets kept (D535 sections 8, 9). Pictures
-- made stay.
DELETE FROM trickplay WHERE payload_hash = sqlc.arg(payload_hash) AND failure IS NOT NULL;

-- name: HasTrickplaySheetFile :one
-- Whether a sheet of the bytes, at any version, is the file: what a file's sheet is served by.
SELECT EXISTS (
  SELECT 1 FROM trickplay_sheet
  WHERE payload_hash = sqlc.arg(payload_hash) AND sheet_sha256_hex = sqlc.arg(sheet_sha256_hex)
);

-- name: ListTrickplayFailures :many
-- The bytes whose scrub-bar pictures FFmpeg could not make, at any version, and none made at
-- another: what the admin's list of files that failed names (D583). The newest version's words first,
-- each with when it failed and on which Orpheum version.
SELECT failed.payload_hash, failed.version, CAST(failed.failure AS TEXT) AS failure, failed.failed_at,
  failed.failed_on_version
FROM trickplay AS failed
WHERE failed.failure IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM trickplay AS made
    WHERE made.payload_hash = failed.payload_hash AND made.done_at IS NOT NULL)
ORDER BY failed.payload_hash, failed.version DESC;
