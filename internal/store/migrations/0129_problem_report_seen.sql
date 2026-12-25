-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A problem report says when an admin first saw it in Problem reports (D837 section 8):
-- seen_at_ms, NULL until one has. A report not yet seen is the new-report notice on Diagnostics,
-- which ends when an admin looks; it is one for the report, not one for each admin. Every report
-- kept before the step stands unseen, so the notice shows once for those made before it existed.
--
-- A column added in place, nullable: an older binary reads none of it, so the step does not raise
-- the compatible version (migrations.md, Additive changes).
ALTER TABLE problem_report ADD COLUMN seen_at_ms INTEGER;
