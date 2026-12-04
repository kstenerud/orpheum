-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A folder's id (proposals-2026-12-02 E1): one row a path on a node, a configured root or a library
-- folder alike, made the first time the core meets the pair, never deleted and never reused, so a
-- `rootId` read in any log line, however old, names one folder. The log's lines at INFO and above
-- name a folder by it, and its path is said at DEBUG and in a problem report's Folders section
-- alone (go.md section 10).
--
-- The folders the core already knows are given theirs now: every library folder, and every root a
-- scan or its state names, in the order of their node and path.
-- A new table: the step does not raise the compatible version (migrations.md, Additive changes).
CREATE TABLE node_folder (                                  -- class O: as the node reports it (D107)
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  node_id INTEGER NOT NULL REFERENCES node(id) ON DELETE RESTRICT,
  path    TEXT NOT NULL,                   -- absolute on the node, as library_root.root_path
  UNIQUE (node_id, path)
) STRICT;

INSERT INTO node_folder (node_id, path)
SELECT node_id, root_path FROM (
  SELECT node_id, root_path FROM library_root
  UNION SELECT node_id, root_path FROM root_scan
  UNION SELECT node_id, root_path FROM root_state
)
ORDER BY node_id, root_path;

-- A library folder added has its id from then on, however it was added.
CREATE TRIGGER library_root_folder_ai AFTER INSERT ON library_root BEGIN
  INSERT INTO node_folder (node_id, path) VALUES (new.node_id, new.root_path)
  ON CONFLICT (node_id, path) DO NOTHING;
END;
