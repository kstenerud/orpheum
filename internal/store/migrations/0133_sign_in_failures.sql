-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A failed sign-in leaves a trace (D861 section 5): each account keeps how many sign-ins with its
-- name failed since its last successful one, sign_in_failures, and the last failure's time and the
-- address it came from, NULL until one fails. A successful sign-in sets them back to 0 and NULL. A
-- name nobody has is logged only, as it has no row. A failure does not change the account, so it
-- does not raise revision.
--
-- Columns added in place, the count with a default and the rest nullable: an older binary reads none
-- of them, so the step does not raise the compatible version (migrations.md, Additive changes).
ALTER TABLE user ADD COLUMN sign_in_failures INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user ADD COLUMN last_sign_in_failure_at_ms INTEGER;
ALTER TABLE user ADD COLUMN last_sign_in_failure_address TEXT;
