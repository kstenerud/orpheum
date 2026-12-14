-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Which pictures were looked at for woven fields, by their bytes' payload hash (D721,
-- internal/core/library).

-- name: RecordFieldLook :exec
-- A look's end: what it found, or why it failed. A look again of the same bytes replaces it.
INSERT INTO field_look (payload_hash, video_stream_index, finding, failure, looked_at)
VALUES (sqlc.arg(payload_hash), sqlc.arg(video_stream_index), sqlc.narg(finding), sqlc.narg(failure),
  sqlc.arg(looked_at))
ON CONFLICT (payload_hash) DO UPDATE
SET video_stream_index = excluded.video_stream_index, finding = excluded.finding, failure = excluded.failure,
  looked_at = excluded.looked_at
-- Only when it changes something (D303, DL9).
WHERE (field_look.video_stream_index, field_look.finding, field_look.failure, field_look.looked_at)
  IS NOT (excluded.video_stream_index, excluded.finding, excluded.failure, excluded.looked_at);

-- name: IsFieldLookEnded :one
-- Whether the bytes' picture was looked at, whatever was found: the sweep leaves it out.
SELECT EXISTS (SELECT 1 FROM field_look WHERE payload_hash = sqlc.arg(payload_hash)) AS is_ended;
