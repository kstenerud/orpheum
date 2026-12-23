// SPDX-License-Identifier: AGPL-3.0-or-later

package release

import (
	"errors"
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/kstenerud/orpheum/discovery/compat"
)

// Needs is what a release needs of the discovery its core is enrolled with (D586 §4): by a boundary's
// name as "are we compatible?" names it ("discovery-core"), the major of it the discovery must speak.
// A release that needs nothing has none. Values are kept as written, so a later kind of value a build
// cannot read is a need it cannot confirm met, never a record it refuses.
type Needs map[string]string

// needName is a boundary's name as a needs line may spell it: compat's own spelling.
var needName = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

// needValue is a need's value as a line may hold it: no space, no "=".
var needValue = regexp.MustCompile(`^[^ =]+$`)

// ErrNotANeed is a need that is not "<boundary>=<value>", or names its boundary twice.
var ErrNotANeed = errors.New("not a release's need: <boundary>=<major>, each boundary once, " +
	`a boundary in lower case and digits joined by "-"`)

// ParseNeeds reads "<boundary>=<major>" pairs, as a needs line holds them after its tag and the
// release workflow is given them: each boundary once.
func ParseNeeds(pairs []string) (Needs, error) {
	needs := Needs{}
	for _, pair := range pairs {
		name, value, hasEquals := strings.Cut(pair, "=")
		_, isRepeat := needs[name]
		if !hasEquals || isRepeat || !needName.MatchString(name) || !needValue.MatchString(value) {
			return nil, fmt.Errorf("%w: %q", ErrNotANeed, pair)
		}
		needs[name] = value
	}
	return needs, nil
}

// readNeeds reads the pairs of a signed record's needs line as a core reads them: a pair ParseNeeds
// would refuse, a boundary spelt in a way a later release may spell one or named twice (each pair
// naming it), is kept as a need of its own whole text with no value, which no discovery meets, so a
// record whose needs a core cannot read holds that release back instead of being refused whole (D785 §4). The writer,
// cmd/release-record, still refuses one (ParseNeeds).
// TestParse_ANeedTheCoreCannotReadIsNotMetAndTheRecordStillHolds.
func readNeeds(pairs []string) Needs {
	needs := Needs{}
	for _, pair := range pairs {
		read, err := ParseNeeds([]string{pair})
		name, _, _ := strings.Cut(pair, "=")
		if value, isRepeat := needs[name]; err != nil || isRepeat {
			if isRepeat && value != "" { // the first is unread too, kept as its text, or a second pair
				delete(needs, name) // that is the bare name would overwrite it
				needs[name+"="+value] = ""
			}
			needs[pair] = ""
			continue
		}
		needs[name] = read[name]
	}
	return needs
}

// Pairs are the needs as a needs line writes them, "<boundary>=<value>", in the boundaries' order; a
// need readNeeds could not read, which has no value, as the whole text it was read from, so a record
// read and written again keeps its needs line as its publisher signed it.
func (needs Needs) Pairs() []string {
	pairs := make([]string, 0, len(needs))
	for _, name := range slices.Sorted(maps.Keys(needs)) {
		if needs[name] == "" {
			pairs = append(pairs, name)
			continue
		}
		pairs = append(pairs, name+"="+needs[name])
	}
	return pairs
}

// MetBy is whether a discovery speaking speaks meets every need: it names each boundary needed, and
// its range there holds the major needed. A need whose value is no major, or a boundary the discovery
// does not name, is not met: nothing confirms it.
func (needs Needs) MetBy(speaks compat.Speaks) bool {
	for name, value := range needs {
		major, isMajor := majorOf(value)
		versions, isNamed := speaks[name]
		if !isMajor || !isNamed || major < versions.Oldest() || major > versions.Newest() {
			return false
		}
	}
	return true
}

// Raises is whether the needs ask more of the discovery than previous did: a boundary previous did
// not need, or a higher major of one it did. A value that is no major raises, since nothing shows
// it does not.
func (needs Needs) Raises(previous Needs) bool {
	for name, value := range needs {
		major, isMajor := majorOf(value)
		was, isNeeded := previous[name]
		wasMajor, wasReadable := majorOf(was)
		if !isMajor || !isNeeded || !wasReadable || major > wasMajor {
			return true
		}
	}
	return false
}

// majorOf reads a major written in plain digits: no sign, no space and no leading zero.
func majorOf(text string) (int, bool) {
	major, err := strconv.Atoi(text)
	if err != nil || major < 0 || strconv.Itoa(major) != text {
		return 0, false
	}
	return major, true
}
