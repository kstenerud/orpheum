-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Each root's last scan and what it found (D208, D41, D42).

-- name: GetRootState :one
SELECT filesystem_device, is_mount_point, last_scan_outcome, withheld_scan_started_at_ms, withheld_reason, are_removals_approved
FROM root_state
WHERE node_id = ? AND root_path = ?;

-- name: RecordRootComplete :exec
-- A complete scan: its facts become the known-good ones later scans are compared against, and it was
-- partial when it could not read somewhere or left something for later (D669 section 4). That the
-- root is available again is its place's (ClearUnavailablePlace, D328).
INSERT INTO root_state (node_id, root_path, filesystem_device, is_mount_point, last_scan_outcome, last_scan_at_ms,
  is_last_scan_partial)
VALUES (sqlc.arg(node_id), sqlc.arg(root_path), sqlc.arg(filesystem_device), sqlc.arg(is_mount_point), 'complete', sqlc.arg(last_scan_at_ms),
  sqlc.arg(is_last_scan_partial))
ON CONFLICT (node_id, root_path) DO UPDATE SET
  filesystem_device = excluded.filesystem_device, is_mount_point = excluded.is_mount_point, last_scan_outcome = 'complete',
  last_scan_at_ms = excluded.last_scan_at_ms, withheld_scan_started_at_ms = NULL, withheld_reason = NULL, are_removals_approved = 0,
  is_last_scan_partial = excluded.is_last_scan_partial
-- Only when it changes something (D303, DL9).
WHERE (root_state.filesystem_device, root_state.is_mount_point, root_state.last_scan_outcome,
  root_state.last_scan_at_ms, root_state.withheld_scan_started_at_ms, root_state.withheld_reason,
  root_state.are_removals_approved, root_state.is_last_scan_partial)
  IS NOT (excluded.filesystem_device, excluded.is_mount_point, 'complete', excluded.last_scan_at_ms, NULL, NULL, 0,
    excluded.is_last_scan_partial);

-- name: RecordRootNotComplete :exec
-- A scan that could not read its root, or whose removals wait for the admin: the known-good
-- facts stay as they were. Whether that makes the root unavailable is its place's (D328).
INSERT INTO root_state (node_id, root_path, last_scan_outcome, last_scan_at_ms, withheld_scan_started_at_ms, withheld_reason)
VALUES (sqlc.arg(node_id), sqlc.arg(root_path), sqlc.arg(last_scan_outcome), sqlc.arg(last_scan_at_ms), sqlc.arg(withheld_scan_started_at_ms),
  sqlc.arg(withheld_reason))
ON CONFLICT (node_id, root_path) DO UPDATE SET
  last_scan_outcome = excluded.last_scan_outcome, last_scan_at_ms = excluded.last_scan_at_ms,
  withheld_scan_started_at_ms = excluded.withheld_scan_started_at_ms, withheld_reason = excluded.withheld_reason,
  is_last_scan_partial = 0
-- Only when it changes something (D303, DL9).
WHERE (root_state.last_scan_outcome, root_state.last_scan_at_ms, root_state.withheld_scan_started_at_ms,
  root_state.withheld_reason, root_state.is_last_scan_partial)
  IS NOT (excluded.last_scan_outcome, excluded.last_scan_at_ms, excluded.withheld_scan_started_at_ms,
    excluded.withheld_reason, 0);

-- name: ListRootMounts :many
SELECT mount_path, filesystem_device, is_present
FROM root_mount
WHERE node_id = ? AND root_path = ?
ORDER BY mount_path;

-- name: RecordRootMountPresent :exec
INSERT INTO root_mount (node_id, root_path, mount_path, filesystem_device, is_present)
VALUES (sqlc.arg(node_id), sqlc.arg(root_path), sqlc.arg(mount_path), sqlc.arg(filesystem_device), 1)
ON CONFLICT (node_id, mount_path) DO UPDATE SET
  root_path = excluded.root_path, filesystem_device = excluded.filesystem_device, is_present = 1
-- Only when it changes something (D303, DL9).
WHERE (root_mount.root_path, root_mount.filesystem_device, root_mount.is_present)
  IS NOT (excluded.root_path, excluded.filesystem_device, 1);

-- name: RecordRootMountMissing :exec
-- A disk a scan did not find where it was; since when is its place's (D328).
UPDATE root_mount SET is_present = 0
WHERE node_id = sqlc.arg(node_id) AND mount_path = sqlc.arg(mount_path) AND is_present = 1;

-- name: ApproveRootRemovals :execrows
-- An admin's approval: the root's next complete scan removes what it does not see without
-- waiting (D208 section 3). A complete scan clears it.
UPDATE root_state SET are_removals_approved = 1
WHERE node_id = sqlc.arg(node_id) AND root_path = sqlc.arg(root_path);

-- name: ForgetMissingRootMount :execrows
-- An admin says a disk missing from a mount point inside a root is gone for good: the boundary
-- is forgotten, so a scan reads what is under it as removed. Only a missing one is forgotten; a
-- boundary is scan state, not a person's record (standards/sql.md section 6).
DELETE FROM root_mount
WHERE node_id = sqlc.arg(node_id) AND mount_path = sqlc.arg(mount_path) AND is_present = 0;

-- name: GetRootMount :one
SELECT root_path, is_present
FROM root_mount
WHERE node_id = sqlc.arg(node_id) AND mount_path = sqlc.arg(mount_path);

-- name: ListWithheldRoots :many
-- The roots of live libraries, on live nodes and not retired, whose last scan's removals wait for
-- the admin, with why and since when: what the System page says waits (D208 section 3, D277
-- section 2).
SELECT library.id AS library_id, library.name AS library_name, node.name AS node_name, library_root.node_id,
  library_root.node_path, root_state.withheld_reason,
  CAST(root_state.withheld_scan_started_at_ms AS INTEGER) AS withheld_scan_started_at_ms
FROM library_root
JOIN library ON library.id = library_root.library_id AND library.removed_at_ms IS NULL
JOIN node ON node.id = library_root.node_id AND node.removed_at_ms IS NULL
JOIN root_state ON root_state.node_id = library_root.node_id AND root_state.root_path = library_root.node_path
WHERE library_root.retired_at_ms IS NULL AND root_state.last_scan_outcome = 'withheld'
ORDER BY root_state.withheld_scan_started_at_ms, library.id, library_root.node_path;
