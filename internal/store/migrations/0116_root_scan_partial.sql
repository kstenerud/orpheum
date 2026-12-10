-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A root's last scan that ran to its end but could not read somewhere, held removals back under a
-- folder that changed while it was listed, or left files for later is partial, told apart from one
-- that read everything (D669 section 4). Its outcome stays complete, which says its facts are the
-- known-good ones; is_last_scan_partial says it was partial, and 0 for every other outcome.
ALTER TABLE root_state ADD COLUMN is_last_scan_partial INTEGER NOT NULL DEFAULT 0
  CHECK (is_last_scan_partial IN (0, 1));
