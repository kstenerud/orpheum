-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Subtitle text (schema.md, subtitle_text; D217 section 6, D224 section 5): a text track as ASS and
-- WebVTT, or why it could not be made, kept by its source's hash: the payload hash of the file an
-- embedded track's bytes are in, so a move or a rescan keeps it, or the SHA-256 of a fetched
-- subtitle's stored body. It is kept in persistent.db, since making it again reads a whole video
-- (the architecture map's F1); a track being made has no row until the node answers.

-- name: GetSubtitleText :one
SELECT source_hash, stream_index, ass, vtt, failure, made_at_ms
FROM subtitle_text WHERE source_hash = ? AND stream_index = ?;

-- name: KeepSubtitleText :exec
-- What the node answered: the text, or why none could be made and the version that happened on
-- (D583 section 2). A later answer replaces it.
INSERT INTO subtitle_text (source_hash, stream_index, ass, vtt, failure, failed_on_version, made_at_ms)
VALUES (sqlc.arg(source_hash), sqlc.arg(stream_index), sqlc.arg(ass), sqlc.arg(vtt), sqlc.arg(failure),
  sqlc.narg(failed_on_version), sqlc.arg(made_at_ms))
ON CONFLICT (source_hash, stream_index) DO UPDATE SET
  ass = excluded.ass, vtt = excluded.vtt, failure = excluded.failure,
  failed_on_version = excluded.failed_on_version, made_at_ms = excluded.made_at_ms
-- Only when it changes something (D303, DL9).
WHERE (subtitle_text.ass, subtitle_text.vtt, subtitle_text.failure, subtitle_text.failed_on_version,
  subtitle_text.made_at_ms)
  IS NOT (excluded.ass, excluded.vtt, excluded.failure, excluded.failed_on_version, excluded.made_at_ms);

-- name: ForgetSubtitleTextFailure :exec
-- A play asks again for a track that could not be made: its failure goes while it is made again.
DELETE FROM subtitle_text WHERE source_hash = ? AND stream_index = ? AND failure IS NOT NULL;

-- name: DeleteSubtitleText :execrows
-- An embedded track's text thrown out once the track's facts changed in its video's probe: the next
-- play makes it again (D392 section 3).
DELETE FROM subtitle_text WHERE source_hash = sqlc.arg(source_hash) AND stream_index = sqlc.arg(stream_index);

-- name: ForgetSubtitleTextFailuresOfFiles :execrows
-- The texts that could not be made of the own subtitle tracks of the files named, a JSON array of
-- ids: every rescan forgets them, so each is made again when it is next wanted (D535 section 8). A
-- fetched subtitle's is forgotten by its own key (ForgetSubtitleTextFailure).
DELETE FROM subtitle_text
WHERE failure IS NOT NULL AND source_hash IN (SELECT file.payload_hash FROM file
  WHERE file.id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT))));
