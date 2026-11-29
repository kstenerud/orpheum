-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Each fact that keeps a failure of a file's bytes (D231 section 4) keeps the Orpheum version it
-- failed on, for the admin's list of files that failed (D583 section 2): a sound not measured, a
-- subtitle's text not made, a picture's timeline or a full read not made, a whole file not hashed.
-- NULL where no failure is kept, and on every row kept before this step, whose version nothing knew.
-- Nullable columns added in place: an older binary writes no version, and its rows read as kept
-- before this step, so the step does not raise the compatible version (migrations.md, Additive
-- changes).
ALTER TABLE loudness ADD COLUMN failed_on_version TEXT;
ALTER TABLE subtitle_text ADD COLUMN failed_on_version TEXT;
ALTER TABLE video_timeline ADD COLUMN failed_on_version TEXT;
ALTER TABLE whole_file_hash ADD COLUMN failed_on_version TEXT;
