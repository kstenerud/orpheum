-- SPDX-License-Identifier: AGPL-3.0-or-later
-- The files that failed, for the admin's list (D583): the failures each kind of work keeps as a fact
-- of a file's bytes (D231 section 4), gathered by file.

-- name: ListFailedFileFacts :many
-- Every failure kept as a fact of a live file: its sound not measured, a subtitle track's text not
-- made, the file not read through, its whole read failed. One row for each fact, with the file it is
-- of, what failed, the words kept, when, and the version it failed on (NULL for a fact kept before
-- facts kept one). A file whose places are all removed is left out, as
-- file_place has none of it. Each part's joins are CROSS JOINs, which hold SQLite to the order
-- written: the facts' own table first, read whole for the few rows keeping a failure (a NULL is told
-- from a row's header, its long JSON unread), then their files and places by index. Left to choose,
-- it walked every live place and looked each one's fact up, 3.5 s of a production library's
-- GET /api/v1/me against 0.01 s (measured 2026-11-30).
SELECT file_place.file_id, CAST('sound' AS TEXT) AS what, CAST(loudness.failure AS TEXT) AS failure,
  loudness.measured_at_ms AS failed_at_ms, loudness.failed_on_version
FROM loudness
CROSS JOIN file ON file.payload_hash = loudness.payload_hash
CROSS JOIN file_place ON file_place.file_id = file.id
WHERE loudness.failure IS NOT NULL
UNION ALL
SELECT file_place.file_id, CAST('subtitles' AS TEXT), CAST(subtitle_text.failure AS TEXT), subtitle_text.made_at_ms,
  subtitle_text.failed_on_version
FROM subtitle_text
CROSS JOIN file ON file.payload_hash = subtitle_text.source_hash
CROSS JOIN file_place ON file_place.file_id = file.id
WHERE subtitle_text.failure IS NOT NULL
UNION ALL
SELECT file_place.file_id, CAST('scan' AS TEXT), CAST(coalesce(video_timeline.failure, video_timeline.read_failure) AS TEXT),
  video_timeline.made_at_ms, video_timeline.failed_on_version
FROM video_timeline
CROSS JOIN file ON file.payload_hash = video_timeline.payload_hash
CROSS JOIN file_place ON file_place.file_id = file.id
WHERE video_timeline.failure IS NOT NULL OR video_timeline.read_failure IS NOT NULL
UNION ALL
SELECT file_place.file_id, CAST('scan' AS TEXT), CAST(whole_file_hash.failure AS TEXT), whole_file_hash.hashed_at_ms,
  whole_file_hash.failed_on_version
FROM whole_file_hash
CROSS JOIN file_place ON file_place.file_id = whole_file_hash.file_id
WHERE whole_file_hash.failure IS NOT NULL
ORDER BY 1, 2, 4;

-- name: ListLiveFileIDsOfPayloadHash :many
-- The live files of some bytes, wherever they are: whose a fact kept by payload hash in cache.db is.
SELECT file_place.file_id
FROM file
JOIN file_place ON file_place.file_id = file.id
WHERE file.payload_hash = sqlc.arg(payload_hash)
ORDER BY file_place.file_id;

-- name: ListLivePathsOfFiles :many
-- Where each of some files is, the ids a JSON array: its own place's path, for the admin's eyes alone.
-- A file whose place is removed is left out.
SELECT file_place.file_id, place.path
FROM file_place
JOIN place ON place.id = file_place.place_id AND place.removed_at_ms IS NULL
WHERE file_place.file_id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT)))
ORDER BY file_place.file_id;

-- name: GetVideoFileOfFetchedSubtitle :one
-- The video a fetched subtitle is for: the file a failure to convert it is listed under.
SELECT fetched_subtitle.video_file FROM fetched_subtitle WHERE fetched_subtitle.id = sqlc.arg(id);

-- name: RecordPlayerFailure :exec
-- A player's failure that is a file's fault kept, or kept again (D590 section 1): its words and
-- version the newest's, its count raised. A file that is no file keeps nothing. sole_device_id is
-- the device that reported it, for a code that waits for a second device, NULL for one that does
-- not; kept again from another device, or once NULL, it is NULL. The count changes the row at every
-- write, so no write here changes nothing (D303).
-- @sqlc-vet-disable upsert-only-if-changed
INSERT INTO player_failure (
  file_id, code, failure, failed_on_version, first_failed_at_ms, last_failed_at_ms, failure_count, sole_device_id
)
SELECT file.id, sqlc.arg(code), sqlc.arg(failure), sqlc.arg(failed_on_version), sqlc.arg(failed_at_ms),
  sqlc.arg(failed_at_ms), 1, sqlc.narg(sole_device_id)
FROM file
WHERE file.id = sqlc.arg(file_id)
ON CONFLICT (file_id, code) DO UPDATE SET
  failure = excluded.failure,
  failed_on_version = excluded.failed_on_version,
  last_failed_at_ms = max(player_failure.last_failed_at_ms, excluded.last_failed_at_ms),
  failure_count = player_failure.failure_count + 1,
  sole_device_id = CASE
    WHEN player_failure.sole_device_id IS excluded.sole_device_id THEN player_failure.sole_device_id
  END;

-- name: ListPlayerFailures :many
-- The players' failures that are their file's fault: every one but a failure kept from one device
-- alone that waits for a second (D590 section 1). Ordered by file and when each was last reported.
SELECT file_id, code, failure, failed_on_version, first_failed_at_ms, last_failed_at_ms, failure_count
FROM player_failure
WHERE sole_device_id IS NULL
ORDER BY file_id, last_failed_at_ms, code;

-- name: DiscardPlayerFailuresOfFiles :execrows
-- The players' failures of the files named, a JSON array of ids: a discarding rescan throws each out,
-- as it does every failure the app learned (D535 section 10, D590 section 1).
DELETE FROM player_failure
WHERE file_id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT)));

-- name: ListFilesWithNoPicture :many
-- The live files a scan filed skipped for having no picture (library.ReasonNoPicture,
-- media-kinds-and-sets.md section 11.2): each a problem the admin is shown, once a file however many
-- places it is at.
SELECT DISTINCT CAST(place.file_id AS INTEGER) AS file_id
FROM place
WHERE place.removed_at_ms IS NULL AND place.read_outcome = 'skipped' AND place.filing_reason = sqlc.arg(reason)
  AND place.file_id IS NOT NULL
ORDER BY 1;
