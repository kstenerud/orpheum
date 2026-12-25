// SPDX-License-Identifier: AGPL-3.0-or-later

package deployment

import (
	"regexp"
	"strconv"
	"strings"
	"testing"
)

// composeVersionArgument is a compose file's --compose-version and the number after it.
var composeVersionArgument = regexp.MustCompile(`(?m)^\s+- --compose-version\n\s+- "?(\d+)"?$`)

// The compose files a household is sent to paste are the version this release says they are, a file
// naming none being version 1, so a household's server compares its file with the right one; and
// each version after the first says what it brings, for Updates and backups to tell a household whose
// file is older (D461 §3).
func TestComposeFileVersion_IsThePublishedFilesAndEachLaterOneSaysWhatItBrings(t *testing.T) {
	t.Parallel()
	for _, route := range ComposeRoutes() {
		name := "../../" + route.PublishedPath()
		version := 1
		matches := composeVersionArgument.FindAllStringSubmatch(householdCompose(t, name), -1)
		if len(matches) > 1 {
			t.Errorf("%s passes --compose-version %d times; want once at most", name, len(matches))
		}
		if len(matches) == 1 {
			version, _ = strconv.Atoi(matches[0][1]) //nolint:errcheck // the pattern matched digits
		}
		if version != ComposeFileVersion {
			t.Errorf("%s is compose file version %d; want ComposeFileVersion, %d", name, version, ComposeFileVersion)
		}
	}
	changes := ComposeFileChanges()
	for version := 2; version <= ComposeFileVersion; version++ {
		if changes[version] == "" {
			t.Errorf("compose file version %d does not say what it brings in ComposeFileChanges", version)
		}
	}
	for version := range changes {
		if version < 2 || version > ComposeFileVersion {
			t.Errorf("ComposeFileChanges names version %d; want only 2 to %d", version, ComposeFileVersion)
		}
	}
}

// decisionReference is a contributor's citation of a decision, D454 or D454 §2.
var decisionReference = regexp.MustCompile(`\bD\d{2,4}\b(?: §[\d.]+)?`)

// A household reads its compose file's comments and has no decision record to look a citation up
// in, so the files say what they mean in plain words and cite none (the walkthrough install on
// OpenMediaVault 7, 2026-11-20, W13); the template's own comments, which no rendering carries, may.
func TestHouseholdComposeFiles_CiteNoDecisionAHouseholdCannotLookUp(t *testing.T) {
	t.Parallel()
	for _, route := range ComposeRoutes() {
		name := "../../" + route.PublishedPath()
		if cited := decisionReference.FindAllString(householdCompose(t, name), -1); len(cited) > 0 {
			t.Errorf("%s cites %q, which a household cannot look up; say it in plain words", name, cited)
		}
	}
}

// logCap is a service's cap on what Docker keeps of its log: three files of 10 MB.
var logCap = regexp.MustCompile(`(?m)^    logging:\n      driver: json-file\n      options:\n` +
	`        max-size: "10m"\n        max-file: "3"$`)

// Docker keeps a container's log without end unless told otherwise, so each published compose file
// caps the server's and the media node's, the two that run on. Synology's caps neither: its
// Container Manager shows only the log its own driver keeps
// (docs/contributors/idiosyncrasies.md).
func TestComposeFiles_CapTheLogDockerKeepsOfTheServerAndTheNode(t *testing.T) {
	t.Parallel()
	for _, route := range ComposeRoutes() {
		want := 2
		if route == BySynology {
			want = 0
		}
		text := householdCompose(t, "../../"+route.PublishedPath())
		if caps := len(logCap.FindAllString(text, -1)); caps != want {
			t.Errorf("%s caps the log of %d services; want %d", route.PublishedPath(), caps, want)
		}
		if named := strings.Count(text, "logging:"); named != want {
			t.Errorf("%s has %d logging blocks; want %d, each the cap", route.PublishedPath(), named, want)
		}
	}
}
