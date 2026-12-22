-- SPDX-License-Identifier: AGPL-3.0-or-later
-- orpheum:raises-compatible-version
-- A name is understood alone, without its declaration (D784 §4, standards/naming.md section 0):
-- castSoundRangeModes holds one sound range mode for each Google Cast device a person casts to, by
-- the device's name, and alone reads as a list of modes, so it is castSoundRangeModeByDevice (the
-- owner, 2026-12-22). Its value is kept as it is.
--
-- It raises the compatible version, since an older binary reads the old name and would lose each
-- person's range per Cast device (migrations.md, Expand, then contract).
UPDATE preference SET axis = 'castSoundRangeModeByDevice' WHERE axis = 'castSoundRangeModes';
