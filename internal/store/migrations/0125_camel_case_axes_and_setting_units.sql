-- SPDX-License-Identifier: AGPL-3.0-or-later
-- orpheum:raises-compatible-version
-- A key that is data is camelCase, with the one stem its Go name and its JSON key have (D783,
-- standards/naming.md section 1), and is understood alone, without its declaration (naming.md
-- section 0): each preference axis is renamed to it, a switch's taking the predicate the wire's
-- has (dialogue_boost is isDialogueBoostOn, autoplay isAutoplayOn, last_played_hidden
-- isLastPlayedHidden), a track chosen for a file naming the track (subtitle_used is
-- subtitleTrackUsed, audio_used audioTrackUsed), an admin's last look at the failed files
-- saying it is the last (failed_files_looked_at is failedFilesLastLook), and a range of sound,
-- which is one of a few named modes, not a number, saying so (sound_range is soundRangeMode,
-- cast_sound_ranges castSoundRangeModes; the wire's soundRange follows in the next slice). A
-- family of settings has one unit (naming.md section 3, naming-audit-2026-12-21 S12):
-- chunkHoldMs is chunkHoldSeconds, as its family of chunk settings is, rounded up so that a
-- hold set stays a hold; and togetherSnapSeeksBeyondSeconds is togetherSnapSeeksBeyondMs, as
-- Watch Together's other sync tolerances are, times 1000. A value that is
-- not an integer (an unanswered null) is carried as it is.
--
-- It raises the compatible version, since an older binary reads none of the new names and would
-- lose each person's choices and the admin's settings (migrations.md, Expand, then contract).
UPDATE preference SET axis = 'subtitleOffsetMs' WHERE axis = 'subtitle_offset_ms';
UPDATE preference SET axis = 'subtitleTrackUsed' WHERE axis = 'subtitle_used';
UPDATE preference SET axis = 'audioTrackUsed' WHERE axis = 'audio_used';
UPDATE preference SET axis = 'subtitleLanguage' WHERE axis = 'subtitle_language';
UPDATE preference SET axis = 'audioLanguage' WHERE axis = 'audio_language';
UPDATE preference SET axis = 'subtitleStyle' WHERE axis = 'subtitle_style';
UPDATE preference SET axis = 'isDialogueBoostOn' WHERE axis = 'dialogue_boost';
UPDATE preference SET axis = 'isAutoplayOn' WHERE axis = 'autoplay';
UPDATE preference SET axis = 'episodeOrdering' WHERE axis = 'episode_ordering';
UPDATE preference SET axis = 'failedFilesLastLook' WHERE axis = 'failed_files_looked_at';
UPDATE preference SET axis = 'isLastPlayedHidden' WHERE axis = 'last_played_hidden';
UPDATE preference SET axis = 'leftOutOfHomeLibraryIds' WHERE axis = 'left_out_of_home';
UPDATE preference SET axis = 'libraryOrder' WHERE axis = 'library_order';
UPDATE preference SET axis = 'limitedNetworkCapKbps' WHERE axis = 'limited_network_cap_kbps';
UPDATE preference SET axis = 'soundRangeMode' WHERE axis = 'sound_range';
UPDATE preference SET axis = 'castSoundRangeModes' WHERE axis = 'cast_sound_ranges';

UPDATE setting SET key = 'chunkHoldSeconds',
    value_json = CASE json_type(value_json)
        WHEN 'integer' THEN CAST((CAST(value_json AS INTEGER) + 999) / 1000 AS TEXT)
        ELSE value_json END
    WHERE key = 'chunkHoldMs';
UPDATE setting SET key = 'togetherSnapSeeksBeyondMs',
    value_json = CASE json_type(value_json)
        WHEN 'integer' THEN CAST(CAST(value_json AS INTEGER) * 1000 AS TEXT)
        ELSE value_json END
    WHERE key = 'togetherSnapSeeksBeyondSeconds';
