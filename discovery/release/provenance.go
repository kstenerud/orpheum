// SPDX-License-Identifier: AGPL-3.0-or-later

package release

import (
	"errors"
	"fmt"
	"maps"
	"net/url"
	"regexp"
	"slices"
	"strings"
)

// Provenance is where a release came from, for a person checking it (D810 §2): the source commit it
// was built from, the build that made its image, its SBOM file's hash, and its install script's. A
// core reads it and decides nothing from it (D810 §3). Any of it may be absent: a record written
// before a release's build passed it has none.
type Provenance struct {
	// Commit is the git commit the release was built from, its 40 hexadecimal digits.
	Commit string
	// Build is the run that built the release's image, an https URL.
	Build string
	// SBOM is the release's sbom.cdx.json's hash, sha256: and 64 hexadecimal digits.
	SBOM string
	// Install is the hash of the install script attached to the release, orpheum-install.sh, as
	// SBOM's: a household checks the script it fetched against the record the owner signed (D812 §1).
	Install string
}

// ErrNotProvenance is a release's provenance that is not well formed.
var ErrNotProvenance = errors.New("not a release's provenance: a commit of 40 hexadecimal digits, " +
	"a build's https URL, an SBOM's or install script's sha256: and 64 hexadecimal digits")

// ErrCommitChanged is a released version given another source commit than the record names (D813).
var ErrCommitChanged = errors.New("a released version's source commit never changes: other source takes a new version")

// commitPattern is a git commit, as its full SHA-1 names it.
var commitPattern = regexp.MustCompile(`^[0-9a-f]{40}$`)

// The provenance lines' keys, each "<key> <tag> <value>", in the schema's order.
const (
	commitKey  = "commit"
	buildKey   = "build"
	sbomKey    = "sbom"
	installKey = "install"
)

// Check refuses a provenance whose given parts are not well formed; an absent part is none.
func (provenance Provenance) Check() error {
	switch {
	case provenance.Commit != "" && !commitPattern.MatchString(provenance.Commit):
		return fmt.Errorf("%w: commit %q", ErrNotProvenance, provenance.Commit)
	case provenance.Build != "" && !isBuildURL(provenance.Build):
		return fmt.Errorf("%w: build %q", ErrNotProvenance, provenance.Build)
	case provenance.SBOM != "" && !digestPattern.MatchString(provenance.SBOM):
		return fmt.Errorf("%w: sbom %q", ErrNotProvenance, provenance.SBOM)
	case provenance.Install != "" && !digestPattern.MatchString(provenance.Install):
		return fmt.Errorf("%w: install %q", ErrNotProvenance, provenance.Install)
	}
	return nil
}

// isBuildURL is whether text is an https URL naming a host, as one word of a line of at most
// maxBuildURLBytes.
func isBuildURL(text string) bool {
	if len(text) > maxBuildURLBytes || strings.ContainsAny(text, " \n") {
		return false
	}
	parsed, err := url.Parse(text)
	return err == nil && parsed.Scheme == "https" && parsed.Host != "" && parsed.User == nil
}

// IsEmpty is whether the provenance names nothing.
func (provenance Provenance) IsEmpty() bool {
	return provenance == Provenance{}
}

// parseProvenanceLines reads the commit, build, sbom and install lines, "<tag> <value>", each tag once a key;
// none is nil. It refuses none: a core decides nothing from them (D810 §3), so a line it cannot read
// must not cost it the record, and with it every update after (the audit of 2026-12-23, finding 2).
// A value is kept as it was written, whatever its form, so a record read and written again keeps it
// as its publisher signed it, and a later form (a commit's 64-digit hash) reads as itself; a line
// naming no release, with no value, or naming a release a second time is dropped. Provenance.Check,
// which the writer applies, says whether a value is well formed.
func parseProvenanceLines(lines map[string][]string) map[string]Provenance {
	var byTag map[string]Provenance
	for _, each := range []struct {
		key   string
		lines []string
		set   func(*Provenance, string)
	}{
		{commitKey, lines[commitKey], func(provenance *Provenance, value string) { provenance.Commit = value }},
		{buildKey, lines[buildKey], func(provenance *Provenance, value string) { provenance.Build = value }},
		{sbomKey, lines[sbomKey], func(provenance *Provenance, value string) { provenance.SBOM = value }},
		{installKey, lines[installKey], func(provenance *Provenance, value string) { provenance.Install = value }},
	} {
		seen := map[string]bool{}
		for _, line := range each.lines {
			tag, value, _ := strings.Cut(line, " ")
			if _, isRelease := parse(tag); !isRelease || value == "" || seen[tag] {
				continue
			}
			seen[tag] = true
			if byTag == nil {
				byTag = map[string]Provenance{}
			}
			provenance := byTag[tag]
			each.set(&provenance, value)
			byTag[tag] = provenance
		}
	}
	return byTag
}

// provenanceLines are the record's commit, build, sbom and install lines, by key, newest release first.
func provenanceLines(byTag map[string]Provenance) map[string][]string {
	lines := map[string][]string{}
	for _, tag := range newestFirst(slices.Collect(maps.Keys(byTag))) {
		provenance := byTag[tag]
		for key, value := range map[string]string{
			commitKey: provenance.Commit, buildKey: provenance.Build, sbomKey: provenance.SBOM,
			installKey: provenance.Install,
		} {
			if value != "" {
				lines[key] = append(lines[key], tag+" "+value)
			}
		}
	}
	return lines
}

// Built is the record once release tag, already named, is given the parts of provenance that are
// present; a part absent keeps what the record held. A part not well formed is refused, and so is a
// commit other than the one the record names (D813): the build's URL alone may change, a retried run's.
func (record Record) Built(tag string, provenance Provenance) (Record, error) {
	if _, isNamed := record.Images[tag]; !isNamed {
		return record, fmt.Errorf("%s: %w: it names no image", tag, ErrNotARelease)
	}
	if err := provenance.Check(); err != nil {
		return record, err
	}
	if provenance.IsEmpty() {
		return record, nil
	}
	next := record
	next.Provenance = maps.Clone(record.Provenance)
	if next.Provenance == nil {
		next.Provenance = map[string]Provenance{}
	}
	held := next.Provenance[tag]
	if held.Commit != "" && provenance.Commit != "" && provenance.Commit != held.Commit {
		return record, fmt.Errorf("%s: %w", tag, ErrCommitChanged)
	}
	for _, part := range []struct{ given, held *string }{
		{&provenance.Commit, &held.Commit},
		{&provenance.Build, &held.Build},
		{&provenance.SBOM, &held.SBOM},
		{&provenance.Install, &held.Install},
	} {
		if *part.given != "" {
			*part.held = *part.given
		}
	}
	next.Provenance[tag] = held
	return next, nil
}
