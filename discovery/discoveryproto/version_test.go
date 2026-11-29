// SPDX-License-Identifier: AGPL-3.0-or-later

package discoveryproto_test

import (
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
)

func TestParseVersion_ReadsMajorDotMinorOnly(t *testing.T) {
	t.Parallel()
	major, minor, isVersion := discoveryproto.ParseVersion(discoveryproto.ProtocolVersion)
	if !isVersion || major != discoveryproto.ProtocolMajor || minor != discoveryproto.ProtocolMinor {
		t.Errorf("ProtocolVersion %q reads as %d.%d (%t); want ProtocolMajor.ProtocolMinor",
			discoveryproto.ProtocolVersion, major, minor, isVersion)
	}
	for _, header := range []string{
		"", "1", "1.", ".1", "1.0.0", "v1.0", "+1.0", "-1.0", "01.0", "1.00", " 1.0", "a.b",
	} {
		if _, _, isVersion := discoveryproto.ParseVersion(header); isVersion {
			t.Errorf("ParseVersion(%q) is a version; want refused", header)
		}
	}
}

func TestServes_AnyMinorOfAServedMajorAndNothingElse(t *testing.T) {
	t.Parallel()
	served := []int{1}
	for header, want := range map[string]bool{
		"1.0": true, "1.7": true, "2.0": false, "0.9": false, "1": false, "": false,
	} {
		if got := discoveryproto.Serves(served, header); got != want {
			t.Errorf("Serves(%v, %q) = %t, want %t", served, header, got, want)
		}
	}
}

func TestServedOf_AHostedDiscoveryAnswersItsMajorAndTheTwoBeforeItAndSaysWhenOneEnds(t *testing.T) {
	t.Parallel()
	served := discoveryproto.ServedOf(4, map[int]string{2: "2027-01-31"})
	if got := served.Majors(); !slices.Equal(got, []int{2, 3, 4}) {
		t.Fatalf("a discovery of major 4 serves %v, want 2, 3 and 4", got)
	}
	for header, want := range map[string]struct {
		until    string
		isServed bool
	}{
		"4.0": {"", true}, "3.9": {"", true}, "2.1": {"2027-01-31", true},
		"1.0": {"", false}, "5.0": {"", false}, "4": {"", false}, "": {"", false},
	} {
		if until, isServed := served.Answers(header); until != want.until || isServed != want.isServed {
			t.Errorf("Answers(%q) = %q, %v, want %q, %v", header, until, isServed, want.until, want.isServed)
		}
	}
	// The first major has none before it.
	if got := discoveryproto.ServedOf(1, nil).Majors(); !slices.Equal(got, []int{1}) {
		t.Errorf("a discovery of major 1 serves %v, want 1 alone", got)
	}
}
