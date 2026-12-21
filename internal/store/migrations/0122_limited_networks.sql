-- SPDX-License-Identifier: AGPL-3.0-or-later
-- orpheum:raises-compatible-version
-- One quality for limited networks, each person's, on every device they use (D769): a device's data
-- caps by kind of network go, and the core keeps each person's limited networks instead, by the
-- public address it sees them at (clientnet.Of: an IPv4 address whole, an IPv6 one by its /64).
-- The person's quality is a preference at their own scope, so it needs no table.
--
-- The caps are not carried: no person's choice of a cap by kind of network says which networks are
-- limited, and the quality for limited ones starts at its default. Each column's CHECK is its own,
-- so it drops in place (sqlite.org, ALTER TABLE DROP COLUMN). It raises the compatible version,
-- since an older binary reads the columns that go (migrations.md, Expand, then contract).
ALTER TABLE device DROP COLUMN data_cap_wifi_kbps;
ALTER TABLE device DROP COLUMN data_cap_mobile_kbps;
ALTER TABLE device DROP COLUMN data_cap_unknown_kbps;

CREATE TABLE limited_network (                              -- class A (D769)
  user_id   INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  -- The network, as clientnet.Of names it from the address the core saw the person at, or "home".
  network   TEXT NOT NULL CHECK (network <> ''),
  marked_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, network)
) WITHOUT ROWID, STRICT;
