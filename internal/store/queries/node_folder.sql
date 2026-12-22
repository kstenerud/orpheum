-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A folder's id, one a path on a node, never deleted nor reused (schema.md, node_folder;
-- proposals-2026-12-02 E1): what the log names a folder by at INFO and above.

-- name: GetNodeFolderID :one
SELECT id
FROM node_folder
WHERE node_id = ? AND node_path = ?;

-- name: InsertNodeFolder :exec
-- The first time the core meets the pair; met again, it changes nothing.
INSERT INTO node_folder (node_id, node_path)
VALUES (sqlc.arg(node_id), sqlc.arg(node_path))
ON CONFLICT (node_id, node_path) DO NOTHING;

-- name: ListNodeFolders :many
-- Every folder of the live nodes, for a problem report's Folders section.
SELECT node_folder.id, node_folder.node_id, node.name AS node_name, node_folder.node_path
FROM node_folder
JOIN node ON node.id = node_folder.node_id
WHERE node.removed_at_ms IS NULL
ORDER BY node_folder.id;

-- name: ListNodeFoldersOf :many
-- A node's folders, for the folders' ids the core hands it.
SELECT id, node_path
FROM node_folder
WHERE node_id = ?
ORDER BY id;
