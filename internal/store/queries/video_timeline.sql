-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Each picture's timeline, as a read-through found it (D247 section 10): its keyframes and its bytes
-- in each second, by the bytes it was read from.

-- name: GetVideoTimeline :one
SELECT payload_hash, video_stream_index, keyframes_ms_json, bytes_in_each_second_json, failure, made_at_ms,
  read_failure, failed_on_version
FROM video_timeline WHERE payload_hash = ? AND video_stream_index = ?;

-- name: UpsertVideoTimeline :exec
-- A timeline's keyframes, once known, are kept, so the grid a playback is cut on does not move: a
-- later read through adds its bytes in each second, and a failure of one is kept as read_failure,
-- the film still cut on its keyframes, so the sweep does not read it again (D259 section 2, D270
-- section 1); a read through that succeeds clears it. The failure kept, either one, names the version
-- it happened on (D583 section 2): the write's when its failure is the one kept, none once neither is.
INSERT INTO video_timeline (payload_hash, video_stream_index, keyframes_ms_json, bytes_in_each_second_json, failure,
  failed_on_version, made_at_ms)
VALUES (sqlc.arg(payload_hash), sqlc.arg(video_stream_index), sqlc.arg(keyframes_ms_json),
  sqlc.arg(bytes_in_each_second_json), sqlc.arg(failure), sqlc.narg(failed_on_version), sqlc.arg(made_at_ms))
ON CONFLICT (payload_hash, video_stream_index) DO UPDATE SET
  keyframes_ms_json = CASE WHEN video_timeline.keyframes_ms_json = '[]' THEN excluded.keyframes_ms_json
    ELSE video_timeline.keyframes_ms_json END,
  bytes_in_each_second_json = CASE WHEN excluded.bytes_in_each_second_json = '[]'
    THEN video_timeline.bytes_in_each_second_json ELSE excluded.bytes_in_each_second_json END,
  failure = CASE WHEN video_timeline.keyframes_ms_json = '[]' THEN excluded.failure ELSE video_timeline.failure END,
  read_failure = CASE
    WHEN video_timeline.keyframes_ms_json <> '[]' AND video_timeline.bytes_in_each_second_json = '[]'
      AND excluded.failure IS NOT NULL THEN excluded.failure
    WHEN excluded.bytes_in_each_second_json <> '[]' THEN NULL
    ELSE video_timeline.read_failure END,
  failed_on_version = CASE
    WHEN video_timeline.keyframes_ms_json = '[]' THEN excluded.failed_on_version
    WHEN video_timeline.bytes_in_each_second_json = '[]' AND excluded.failure IS NOT NULL
      THEN excluded.failed_on_version
    WHEN excluded.bytes_in_each_second_json <> '[]' AND video_timeline.failure IS NULL THEN NULL
    ELSE video_timeline.failed_on_version END,
  made_at_ms = excluded.made_at_ms
-- Only when it changes something (D303, DL9).
WHERE (video_timeline.keyframes_ms_json, video_timeline.bytes_in_each_second_json, video_timeline.failure,
  video_timeline.read_failure, video_timeline.failed_on_version, video_timeline.made_at_ms)
  IS NOT (
    CASE WHEN video_timeline.keyframes_ms_json = '[]' THEN excluded.keyframes_ms_json ELSE video_timeline.keyframes_ms_json END,
    CASE WHEN excluded.bytes_in_each_second_json = '[]' THEN video_timeline.bytes_in_each_second_json ELSE excluded.bytes_in_each_second_json END,
    CASE WHEN video_timeline.keyframes_ms_json = '[]' THEN excluded.failure ELSE video_timeline.failure END,
    CASE WHEN video_timeline.keyframes_ms_json <> '[]' AND video_timeline.bytes_in_each_second_json = '[]' AND excluded.failure IS NOT NULL THEN excluded.failure WHEN excluded.bytes_in_each_second_json <> '[]' THEN NULL ELSE video_timeline.read_failure END,
    CASE WHEN video_timeline.keyframes_ms_json = '[]' THEN excluded.failed_on_version WHEN video_timeline.bytes_in_each_second_json = '[]' AND excluded.failure IS NOT NULL THEN excluded.failed_on_version WHEN excluded.bytes_in_each_second_json <> '[]' AND video_timeline.failure IS NULL THEN NULL ELSE video_timeline.failed_on_version END,
    excluded.made_at_ms);

-- name: DeleteVideoTimelineFailedBefore :execrows
-- A person's play tries again what failed before they pressed play: the failure goes, and the
-- picture is read through again.
DELETE FROM video_timeline
WHERE payload_hash = sqlc.arg(payload_hash) AND video_stream_index = sqlc.arg(video_stream_index)
  AND failure IS NOT NULL AND made_at_ms < sqlc.arg(before);

-- name: DeleteVideoTimeline :execrows
-- A picture's timeline thrown out once the picture's facts it was read by changed in its file's probe:
-- the sweep reads it again (D392 section 3).
DELETE FROM video_timeline
WHERE payload_hash = sqlc.arg(payload_hash) AND video_stream_index = sqlc.arg(video_stream_index);

-- name: ForgetTimelineFailuresOfFiles :execrows
-- The timelines that could not be read of the bytes of the files named, a JSON array of ids: every
-- rescan forgets them, and the sweep reads those pictures again (D535 section 8).
DELETE FROM video_timeline
WHERE failure IS NOT NULL AND payload_hash IN (SELECT file.payload_hash FROM file
  WHERE file.id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT))));

-- name: ForgetTimelineReadFailuresOfFiles :execrows
-- A read through that failed after the index gave a picture's keyframes, of the bytes of the files
-- named: every rescan forgets it, so the sweep reads the picture through again; its keyframes stay,
-- so the grid a playback is cut on does not move (D259 section 2, D535 section 8).
UPDATE video_timeline SET read_failure = NULL
WHERE read_failure IS NOT NULL AND payload_hash IN (SELECT file.payload_hash FROM file
  WHERE file.id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT))));
