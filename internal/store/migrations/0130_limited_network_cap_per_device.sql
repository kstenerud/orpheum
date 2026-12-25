-- SPDX-License-Identifier: AGPL-3.0-or-later
-- orpheum:raises-compatible-version
-- A device's quality for limited networks is its own, kept at its device's scope (D850 §1); it was
-- one for the person, kept at theirs (D769 §1). Each device of a person not removed is given the
-- quality the person had, so nothing plays at another quality than before the step, and the
-- person's own row goes. A person who chose none keeps none, each device at the default.
--
-- It raises the compatible version, since an older binary reads the person's row, which is gone,
-- and would play every device at the default (migrations.md, Expand, then contract).
INSERT INTO preference (user_id, scope, scope_id, axis, value_json, set_at_ms)
SELECT kept.user_id, 'device', device.id, kept.axis, kept.value_json, kept.set_at_ms
FROM preference AS kept
JOIN device ON device.user_id = kept.user_id AND device.removed_at_ms IS NULL
WHERE kept.scope = 'user' AND kept.axis = 'limitedNetworkCapKbps'
ON CONFLICT (user_id, scope, scope_id, axis) DO NOTHING;
DELETE FROM preference WHERE scope = 'user' AND axis = 'limitedNetworkCapKbps';
