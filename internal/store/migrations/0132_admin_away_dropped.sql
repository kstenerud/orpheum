-- SPDX-License-Identifier: AGPL-3.0-or-later
-- orpheum:raises-compatible-version
-- A person's setting for administering from away from home goes (D860 §3): whether an admin
-- administers from away is the server's setting shouldAdministerFromAway, one for every admin (D860
-- §1), and no admin has one of their own (D856 §2). Nothing has read the column since D856.
--
-- It raises the compatible version, since an older binary reads and writes the column that goes
-- (migrations.md, Expand, then contract).
ALTER TABLE user DROP COLUMN admin_away;
