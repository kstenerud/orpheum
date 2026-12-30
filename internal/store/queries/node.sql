-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Media nodes (schema.md, node; D207): enrolled by name on their first hello.

-- name: GetLiveNodeByName :one
SELECT id, name, enrolled_at_ms
FROM node
WHERE name = ? AND removed_at_ms IS NULL
ORDER BY id
LIMIT 1;

-- name: InsertNode :one
INSERT INTO node (name, enrolled_at_ms)
VALUES (sqlc.arg(name), sqlc.arg(enrolled_at_ms))
RETURNING id;

-- name: ListLiveNodes :many
-- Every enrolled node, for an admin choosing where a library's roots are.
SELECT id, name, enrolled_at_ms
FROM node
WHERE removed_at_ms IS NULL
ORDER BY name;

-- name: SetDeviceReaderLimit :exec
-- How many may read one of a node's disks at once, as an admin set it (D240 section 5).
INSERT INTO disk_reader_limit (node_id, disk_key, reader_limit, set_at_ms)
VALUES (sqlc.arg(node_id), sqlc.arg(disk_key), sqlc.arg(reader_limit), sqlc.arg(set_at_ms))
ON CONFLICT (node_id, disk_key) DO UPDATE SET reader_limit = excluded.reader_limit, set_at_ms = excluded.set_at_ms
-- Only when it changes something (D303, DL9).
WHERE (disk_reader_limit.reader_limit, disk_reader_limit.set_at_ms)
  IS NOT (excluded.reader_limit, excluded.set_at_ms);

-- name: ClearDeviceReaderLimit :exec
-- A device's limit given back to its kind's setting.
DELETE FROM disk_reader_limit WHERE node_id = sqlc.arg(node_id) AND disk_key = sqlc.arg(disk_key);

-- name: ListDeviceReaderLimits :many
-- The reader limits an admin set for a node's devices.
SELECT disk_key, reader_limit FROM disk_reader_limit WHERE node_id = sqlc.arg(node_id) ORDER BY disk_key;

-- name: AcceptUnconfinedNode :execrows
-- An admin lets a node run FFmpeg without a confinement mechanism its kernel lacks (D450 section 1);
-- one already accepted keeps who accepted it first, and when.
INSERT INTO node_unconfined_leave (node_id, accepted_by_user_id, accepted_at_ms)
VALUES (sqlc.arg(node_id), sqlc.arg(accepted_by_user_id), sqlc.arg(accepted_at_ms))
ON CONFLICT (node_id) DO NOTHING;

-- name: GetUnconfinedLeave :one
-- Who let a node run unconfined, and when, for its polls and This machine (D450 section 1).
SELECT node_unconfined_leave.accepted_at_ms, user.name AS accepted_by
FROM node_unconfined_leave
JOIN user ON user.id = node_unconfined_leave.accepted_by_user_id
WHERE node_unconfined_leave.node_id = sqlc.arg(node_id);

-- name: GetNodeFFmpegSha256 :one
-- The FFmpeg build a node last said it runs, NULL before a hello said one (D535 section 9).
SELECT ffmpeg_sha256 FROM node WHERE id = sqlc.arg(id);

-- name: SetNodeFFmpegSha256 :exec
-- The FFmpeg build a node's hello says it runs (D535 section 9); only when it changes (D303, DL9).
UPDATE node SET ffmpeg_sha256 = sqlc.arg(ffmpeg_sha256)
WHERE id = sqlc.arg(id) AND ffmpeg_sha256 IS NOT sqlc.arg(ffmpeg_sha256);

-- name: GetNodeNamedCard :one
-- The card an admin named for a node's VAAPI encodes, NULL for Automatic (D599 section 2).
SELECT named_card FROM node WHERE id = sqlc.arg(id);

-- name: SetNodeNamedCard :exec
-- The card an admin names for a node's VAAPI encodes, NULL for Automatic (D599 section 2); only when
-- it changes (D303, DL9).
UPDATE node SET named_card = sqlc.narg(named_card)
WHERE id = sqlc.arg(id) AND named_card IS NOT sqlc.narg(named_card);

-- name: ListLiveFileIDsOfNode :many
-- The files at a live place on a node: what its new FFmpeg forgets the failures FFmpeg made of
-- (D535 section 9).
SELECT DISTINCT CAST(file_id AS INTEGER) AS file_id
FROM place
WHERE node_id = sqlc.arg(node_id) AND removed_at_ms IS NULL AND file_id IS NOT NULL
ORDER BY file_id;

-- name: ListLiveNodeSecrets :many
-- The SHA-256 of each live node's secret, for the core's memory of who may speak (D894, D891 section 2).
SELECT id, name, secret_sha256
FROM node
WHERE removed_at_ms IS NULL AND secret_sha256 IS NOT NULL;

-- name: SetNodeSecret :exec
-- The SHA-256 of the secret a node's pairing code was traded for (D894).
UPDATE node SET secret_sha256 = sqlc.arg(secret_sha256)
WHERE id = sqlc.arg(id)
-- Only when it changes something (D303, DL9).
  AND secret_sha256 IS NOT sqlc.arg(secret_sha256);

-- name: SetNodePairingCode :exec
-- An admin's one-time code for the node of this name, replacing one made before (D894).
INSERT INTO node_pairing_code (name, code_sha256, made_at_ms, expires_at_ms)
VALUES (sqlc.arg(name), sqlc.arg(code_sha256), sqlc.arg(made_at_ms), sqlc.arg(expires_at_ms))
ON CONFLICT (name) DO UPDATE SET code_sha256 = excluded.code_sha256, made_at_ms = excluded.made_at_ms,
  expires_at_ms = excluded.expires_at_ms
-- Only when it changes something (D303, DL9).
WHERE (node_pairing_code.code_sha256, node_pairing_code.made_at_ms, node_pairing_code.expires_at_ms)
  IS NOT (excluded.code_sha256, excluded.made_at_ms, excluded.expires_at_ms);

-- name: DeleteNodePairingCode :exec
-- A code traded or expired.
DELETE FROM node_pairing_code WHERE name = sqlc.arg(name);

-- name: ListNodePairingCodes :many
-- The codes waiting for their nodes, for the core's memory after a restart.
SELECT name, code_sha256, expires_at_ms FROM node_pairing_code ORDER BY name;
