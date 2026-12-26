-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A server that already has people keeps administering from away (D866 §2): the setting
-- shouldAdministerFromAway starts off for a new server (D866 §1), but one being upgraded is on, so
-- that its admins away from home are not shut out of administering by the update. It is written as an
-- admin's choice, is_modified 1, so that the start moves it nowhere; an admin turns it off on Network.
-- A new server has no people when its steps run, so the step writes nothing there and the start
-- writes the setting off.
--
-- Rows written alone: the step changes no table, so it does not raise the compatible version
-- (migrations.md, Additive changes).
INSERT INTO setting (key, value_json, set_by_user_id, set_at_ms, is_modified)
SELECT 'shouldAdministerFromAway', 'true', NULL, CAST(strftime('%s', 'now') AS INTEGER) * 1000, 1
WHERE EXISTS (SELECT 1 FROM user)
ON CONFLICT (key) DO UPDATE SET value_json = 'true', is_modified = 1, set_at_ms = excluded.set_at_ms,
  revision = revision + 1;
