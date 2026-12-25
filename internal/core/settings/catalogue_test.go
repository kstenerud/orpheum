// SPDX-License-Identifier: AGPL-3.0-or-later

package settings

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// The settings page labels and describes each setting and names each section in the person's words,
// from the web client's catalogue (D46, D51; the owner, 2026-10-21). The registry and the catalogue
// are each held to one file of keys (D642), so a setting or section on one side alone fails a test.
func TestRegistry_ItsSettingsAndSectionsAreTheSharedFiles(t *testing.T) {
	t.Parallel()
	encoded, err := os.ReadFile(filepath.Join("testdata", "setting-keys.json"))
	if err != nil {
		t.Fatal(err)
	}
	var shared struct {
		Sections []string `json:"sections"`
		Settings []string `json:"settings"`
	}
	if err := json.Unmarshal(encoded, &shared); err != nil {
		t.Fatal(err)
	}
	var settings, sections []string
	for _, definition := range Registry() {
		settings = append(settings, string(definition.Key))
	}
	for _, section := range Sections() {
		sections = append(sections, string(section))
	}
	slices.Sort(settings)
	if !slices.Equal(settings, shared.Settings) {
		t.Errorf("the registry's settings are not setting-keys.json's: the registry has %v", settings)
	}
	if !slices.Equal(sections, shared.Sections) {
		t.Errorf("the sections are %v, setting-keys.json's %v", sections, shared.Sections)
	}
}

// The chunk length's help says it is a floor its film's keyframes decide, not each chunk's length:
// a chunk ends only at a keyframe, and most film time plays from chunks of 6-7 s at the 2 s setting
// (D414 §5).
func TestRegistry_TheChunkLengthsHelpSaysItsKeyframesDecide(t *testing.T) {
	t.Parallel()
	definition, ok := Lookup(HLSSegmentLengthSeconds)
	if !ok {
		t.Fatalf("no definition for %s", HLSSegmentLengthSeconds)
	}
	for _, want := range []string{"the shortest chunk", "keyframe", "D414 §5"} {
		if !strings.Contains(definition.Description, want) {
			t.Errorf("the help %q says nothing of %q", definition.Description, want)
		}
	}
}

func TestRegistry_TheLogLevelsHelpSaysItSetsTheNodesToo(t *testing.T) {
	t.Parallel()
	definition, ok := Lookup(LogLevel)
	if !ok {
		t.Fatalf("no definition for %s", LogLevel)
	}
	for _, want := range []string{"every node's log", "next poll", "D525"} {
		if !strings.Contains(definition.Description, want) {
			t.Errorf("the help %q says nothing of %q", definition.Description, want)
		}
	}
}

// The backup age's help names both places that judge the newest backup by it: Updates and backups
// says it is old as doctor does, from the same setting.
func TestRegistry_TheBackupAgesHelpNamesUpdatesAndBackupsAndDoctor(t *testing.T) {
	t.Parallel()
	definition, ok := Lookup(BackupAgeWarningHours)
	if !ok {
		t.Fatalf("no definition for %s", BackupAgeWarningHours)
	}
	for _, want := range []string{"Updates and backups", "doctor"} {
		if !strings.Contains(definition.Description, want) {
			t.Errorf("the help %q says nothing of %q", definition.Description, want)
		}
	}
}

func TestRegistry_NoSettingsHelpSaysRealm(t *testing.T) {
	t.Parallel()
	// D526: what a person reads names a household, not a realm; the help is read on the Settings page.
	for _, definition := range built().definitions {
		if strings.Contains(strings.ToLower(definition.Description), "realm") {
			t.Errorf("%s's help says realm: %q", definition.Key, definition.Description)
		}
	}
}
