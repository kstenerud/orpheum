-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A node proves itself with a secret made at its enrolment (D894 section 1): the core keeps the
-- SHA-256 of each node's secret, never the secret, in its row, null until the node trades a pairing
-- code for one. An admin's code for a node not yet enrolled waits in a table of its own, by the name
-- it is for, its SHA-256 alone kept, until the node's first hello trades it or it expires; the core
-- holds both in memory and writes them through here, so a restart recovers them (D891 section 2).
--
-- A column and a table added: an older binary reads neither, so the step does not raise the
-- compatible version (migrations.md, Additive changes).
ALTER TABLE node ADD COLUMN secret_sha256 BLOB;     -- class I: the SHA-256 of its secret (D894)

CREATE TABLE node_pairing_code (                            -- class I: an admin made it (D894)
  name          TEXT PRIMARY KEY,                       -- the node's configured name it is for
  code_sha256   BLOB NOT NULL,
  made_at_ms    INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL
) STRICT;
