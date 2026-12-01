-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Every person's setting for administering from away from home becomes always (D606, which amends
-- D302's default): admins asked not to have to remember to allow it. The setting stays, so one who
-- wants it can turn it off again; a new person is made at always by the query that inserts them,
-- the column's own default being a table rebuild to change. Rows change and no table does: the
-- step does not raise the compatible version (migrations.md, Additive changes).
UPDATE user SET admin_away = 'always', revision = revision + 1 WHERE admin_away = 'never';
