-- SPDX-License-Identifier: AGPL-3.0-or-later
-- The capabilities remoteAccess, download and deleteMedia leave the closed set (D859 §1), and every
-- role, built in or an admin's, loses them (§2), so a role saved again is not refused for one that is
-- gone. Each is cut from the role's comma-separated list, the rest kept in their order.
--
-- An older binary checks none of the three, so it reads the rows as before: the step does not raise
-- the compatible version (migrations.md, Additive changes).
UPDATE role SET
  capabilities = trim(
    replace(replace(replace(',' || capabilities || ',', ',remoteAccess,', ','), ',download,', ','),
      ',deleteMedia,', ','),
    ','),
  revision = revision + 1
WHERE ',' || capabilities || ',' LIKE '%,remoteAccess,%'
  OR ',' || capabilities || ',' LIKE '%,download,%'
  OR ',' || capabilities || ',' LIKE '%,deleteMedia,%';
