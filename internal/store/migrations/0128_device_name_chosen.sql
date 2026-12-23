-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A device's name is the one its browser gave itself at sign-in ("Chrome on Android") until its
-- person chooses one (D773 section 4): name_chosen_at_ms says when they did, by a rename or by
-- answering Name this screen, and is NULL until then. The person's sender asks Name this screen once,
-- on the first cast the device takes while it is NULL. Every device stands unnamed after the step,
-- a name chosen before it not told from a browser's own, so each is asked once more.
--
-- A column added in place, nullable: an older binary reads none of it, so the step does not raise
-- the compatible version (migrations.md, Additive changes).
ALTER TABLE device ADD COLUMN name_chosen_at_ms INTEGER;
