// SPDX-License-Identifier: AGPL-3.0-or-later

package raisestest

import (
	"crypto/sha256"
	"encoding/hex"
	"slices"
	"strings"

	"github.com/kstenerud/orpheum/internal/raises"
)

// Fixture is one run a recipe's test makes the node build the arguments of: its name, which its
// hashes are recorded under; the facts of the file it stands for, one set for each track a run of a
// sound track's work makes at once; and the hash of its arguments (HashOf).
type Fixture struct {
	Name  string
	Facts []raises.Facts
	Hash  string
}

// HashOf is the hash a fixture's arguments are recorded by: each run's arguments, joined.
func HashOf(runs ...[]string) string {
	lines := make([]string, 0, len(runs))
	for _, arguments := range runs {
		lines = append(lines, strings.Join(arguments, "\x00"))
	}
	sum := sha256.Sum256([]byte(strings.Join(lines, "\n")))
	return hex.EncodeToString(sum[:])
}

// Failer is what HoldToTheirWord reports to: a test.
type Failer interface {
	Helper()
	Errorf(format string, arguments ...any)
}

// HoldToTheirWord fails for each fixture whose hash is not the one recorded for it, under its name,
// at the version of kind wanted of its file (wanted.Wanted, the newest of its tracks' where it has
// several), and for each name recorded that no fixture has (D649 §7). The recorded hashes are the
// test's, by fixture and then version; a version is added with each raise that concerns the
// fixture, and never changed after.
func HoldToTheirWord(test Failer, wanted raises.Set, kind raises.Kind, recorded map[string]map[int]string,
	fixtures []Fixture,
) {
	test.Helper()
	names := make([]string, 0, len(fixtures))
	for _, fixture := range fixtures {
		names = append(names, fixture.Name)
		version := 0
		for _, facts := range fixture.Facts {
			version = max(version, wanted.Wanted(kind, facts))
		}
		if want, isRecorded := recorded[fixture.Name][version]; !isRecorded || want != fixture.Hash {
			test.Errorf("%s's fixture %q builds arguments %s; %s %d records %q for it. A change to its "+
				"arguments raises %s for the files it concerns, and its arguments at the version raised "+
				"to are recorded; one the newest raise does not concern is a change to work its files "+
				"keep", kind, fixture.Name, fixture.Hash, kind, version, want, kind)
		}
	}
	for name := range recorded {
		if !slices.Contains(names, name) {
			test.Errorf("%s records arguments for the fixture %q, which no run makes; a fixture is kept", kind, name)
		}
	}
}
