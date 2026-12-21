-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A person's cap on a limited network is named for what it is (D780 section 4): its preference
-- axis, 'limited_kbps', is 'limited_network_cap_kbps', and each person's choice is carried to it.
--
-- It does not raise the compatible version: an older binary reads no row of the new axis, and plays
-- a person on a limited network under the default cap until they choose one again, as a person who
-- never chose plays (migrations.md, Additive changes).
UPDATE preference SET axis = 'limited_network_cap_kbps' WHERE axis = 'limited_kbps';
