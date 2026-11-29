// SPDX-License-Identifier: AGPL-3.0-or-later

package discoveryproto

import (
	"slices"
	"strconv"
	"strings"
)

// ParseVersion reads ProtocolHeader's "major.minor", and says whether it is one: a bare major, a
// sign, a space or a third part is not.
func ParseVersion(header string) (major, minor int, isVersion bool) {
	majorText, minorText, hasDot := strings.Cut(header, ".")
	major, majorErr := strconv.Atoi(majorText)
	minor, minorErr := strconv.Atoi(minorText)
	if !hasDot || majorErr != nil || minorErr != nil || major < 0 || minor < 0 ||
		strconv.Itoa(major) != majorText || strconv.Itoa(minor) != minorText {
		return 0, 0, false
	}
	return major, minor, true
}

// Serves reports whether a discovery serving majors answers a call that says header: any minor of a
// major it serves (the protocol's §5).
func Serves(majors []int, header string) bool {
	major, _, isVersion := ParseVersion(header)
	if !isVersion {
		return false
	}
	return slices.Contains(majors, major)
}

// ServedMajor is a major of the protocol a discovery answers, and the date after which it no longer
// does (DeprecatedHeader's value, a day as "2027-01-31"); "" for one with no end said.
type ServedMajor struct {
	Major int
	Until string
}

// Served is the majors a discovery answers, the oldest first.
type Served []ServedMajor

// majorsServedBefore is how many majors before its own a hosted discovery answers (D273 §7).
const majorsServedBefore = 2

// ServedOf is what a hosted discovery of major current answers: its own and the two before it
// (D273 §7, D586 §9), each with the date it ends where until names one.
func ServedOf(current int, until map[int]string) Served {
	served := Served{}
	for major := max(1, current-majorsServedBefore); major <= current; major++ {
		served = append(served, ServedMajor{Major: major, Until: until[major]})
	}
	return served
}

// Majors is the majors served, the oldest first.
func (served Served) Majors() []int {
	majors := make([]int, 0, len(served))
	for _, each := range served {
		majors = append(majors, each.Major)
	}
	return majors
}

// Answers reports whether a call that says header is answered, any minor of a major served (the
// protocol's §5), and the date its major ends, to be said in DeprecatedHeader; "" when it has none.
func (served Served) Answers(header string) (until string, isServed bool) {
	major, _, isVersion := ParseVersion(header)
	if !isVersion {
		return "", false
	}
	for _, each := range served {
		if each.Major == major {
			return each.Until, true
		}
	}
	return "", false
}
