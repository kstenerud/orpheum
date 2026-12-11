-- SPDX-License-Identifier: AGPL-3.0-or-later
-- The files no library owns, and from when each one's cached data may go (D671 section 9).

-- name: ListUnownedFileRecords :many
-- Every file recorded as no library's: the library service reconciles them with persistent.db's.
SELECT file_id FROM file_unowned ORDER BY file_id;

-- name: RecordUnownedFile :exec
-- A file no library owns, from now: one recorded already keeps its time.
INSERT INTO file_unowned (file_id, evictable_from) VALUES (sqlc.arg(file_id), sqlc.arg(evictable_from))
ON CONFLICT (file_id) DO NOTHING;

-- name: ForgetUnownedFile :exec
-- A file a library owns again.
DELETE FROM file_unowned WHERE file_id = sqlc.arg(file_id);

-- name: ListUnownedFilesNotYetEvictable :many
-- The files no library owns whose cached data may not go yet: the artwork ceiling keeps their images
-- as a listed item's until their time (D671 section 9).
SELECT file_id FROM file_unowned WHERE evictable_from > sqlc.arg(now) ORDER BY file_id;
