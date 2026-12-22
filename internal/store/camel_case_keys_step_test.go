// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"testing"
)

// Step 0125 carries each preference stored under a snake_case axis to its camelCase one, its value
// kept, and each setting renamed for its family's unit to that unit (D783): chunkHoldMs's 1500 is
// chunkHoldSeconds's 2, rounded up, and togetherSnapSeeksBeyondSeconds's 45
// togetherSnapSeeksBeyondMs's 45000. A setting it does not rename, serverUploadMbps among them,
// is left as it was.
func TestMigrate_AnOldNamedPreferenceOrSettingReadsUnderItsNewNameByStep0125(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before []Step
	for _, step := range steps {
		if step.Version < 125 {
			before = append(before, step)
		}
	}
	database := openTemporary(t)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		"INSERT INTO role (id, name, capabilities) VALUES (9, 'viewers', '')",
		"INSERT INTO user (id, name, role_id, created_at_ms) VALUES (1, 'viewer', 9, 1)",
		`INSERT INTO preference (user_id, scope, scope_id, axis, value_json, set_at_ms) VALUES
		(1, 'file', 4, 'subtitle_offset_ms', '-500', 1),
		(1, 'file', 4, 'subtitle_used', '{"isOff":true}', 1),
		(1, 'file', 4, 'audio_used', '{"streamId":2}', 1),
		(1, 'item', 3, 'subtitle_language', '{"isOff":true}', 1),
		(1, 'item', 3, 'audio_language', '{"language":"en"}', 1),
		(1, 'item', 3, 'subtitle_style', '"large"', 1),
		(1, 'user', 0, 'dialogue_boost', 'true', 1),
		(1, 'user', 0, 'autoplay', 'false', 1),
		(1, 'item', 3, 'episode_ordering', '"aired"', 1),
		(1, 'user', 0, 'failed_files_looked_at', '{"atMs":7}', 1),
		(1, 'user', 0, 'last_played_hidden', '9', 1),
		(1, 'user', 0, 'left_out_of_home', '[2]', 1),
		(1, 'user', 0, 'library_order', '[2,1]', 1),
		(1, 'user', 0, 'limited_network_cap_kbps', '2500', 1),
		(1, 'user', 0, 'sound_range', '"night"', 1),
		(1, 'user', 0, 'cast_sound_ranges', '{}', 1)`,
		`INSERT INTO setting (key, value_json, set_at_ms, is_modified, revision) VALUES
		('serverUploadMbps', '50', 1, 1, 1), ('chunkHoldMs', '1500', 1, 1, 1),
		('togetherSnapSeeksBeyondSeconds', '45', 1, 1, 1),
		('playLadderWaitMs', '1500', 1, 1, 1)`,
	)
	var through []Step
	for _, step := range steps {
		if step.Version <= 125 {
			through = append(through, step)
		}
	}
	if err = database.migrate(t.Context(), through, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	preferences := queryRows(t, database, "SELECT axis, value_json FROM preference ORDER BY axis", 2)
	wantPreferences := `[[audioLanguage {"language":"en"}] [audioTrackUsed {"streamId":2}] ` +
		`[castSoundRangeModes {}] [episodeOrdering "aired"] [failedFilesLastLook {"atMs":7}] ` +
		`[isAutoplayOn false] [isDialogueBoostOn true] [isLastPlayedHidden 9] [leftOutOfHomeLibraryIds [2]] ` +
		`[libraryOrder [2,1]] [limitedNetworkCapKbps 2500] [soundRangeMode "night"] ` +
		`[subtitleLanguage {"isOff":true}] [subtitleOffsetMs -500] [subtitleStyle "large"] ` +
		`[subtitleTrackUsed {"isOff":true}]]`
	if got := fmt.Sprint(preferences); got != wantPreferences {
		t.Errorf("after step 0125 the preferences (axis, value) are\n%s\nwant\n%s", got, wantPreferences)
	}
	settings := queryRows(t, database, "SELECT key, value_json FROM setting ORDER BY key", 2)
	wantSettings := "[[chunkHoldSeconds 2] [playLadderWaitMs 1500] [serverUploadMbps 50] " +
		"[togetherSnapSeeksBeyondMs 45000]]"
	if got := fmt.Sprint(settings); got != wantSettings {
		t.Errorf("after step 0125 the settings (key, value) are\n%s\nwant\n%s", got, wantSettings)
	}
}
