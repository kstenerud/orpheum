-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A person's own sound offset for a file is gone: a file's offset is an admin's alone, every
-- person's, in file_sound_offset (D754 section 3). Nothing reads the old axis since slice 5 of the
-- UI revamp; this forgets its rows.
--
-- Nothing older reads them differently: the step does not raise the compatible version
-- (migrations.md, Additive changes).
DELETE FROM preference WHERE axis = 'sound_offset_ms';
