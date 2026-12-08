// SPDX-License-Identifier: AGPL-3.0-or-later

package raisestest

import (
	"fmt"
	"testing"

	"github.com/kstenerud/orpheum/internal/raises"
)

// failures records what HoldToTheirWord reports.
type failures []string

func (*failures) Helper() {}

func (recorded *failures) Errorf(format string, arguments ...any) {
	*recorded = append(*recorded, fmt.Sprintf(format, arguments...))
}

var (
	hevc = raises.Facts{"picture.codec": `"hevc"`}
	h264 = raises.Facts{"picture.codec": `"h264"`}
)

// raisedForHEVC is the shipped raises with the frame still's recipe raised for HEVC pictures alone.
func raisedForHEVC(t *testing.T) (raises.Set, int) {
	t.Helper()
	newer := raises.Newest(raises.FrameStillRecipe) + 1
	set, err := raises.Set{}.Raised(raises.FrameStillRecipe, raises.Raise{
		Version: newer, Why: "a test's: HEVC stills anew",
		Concerns: []raises.Concern{{Facts: map[string][]string{"picture.codec": {"hevc"}}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	return set, newer
}

func TestHoldToTheirWord_AChangeTheNewestRaiseDoesNotConcernFails(t *testing.T) {
	t.Parallel()
	set, newer := raisedForHEVC(t)
	older := raises.Newest(raises.FrameStillRecipe)
	recorded := map[string]map[int]string{"h264": {older: "a"}, "hevc": {older: "b", newer: "c"}}
	var got failures
	HoldToTheirWord(&got, set, raises.FrameStillRecipe, recorded, []Fixture{
		{Name: "h264", Facts: []raises.Facts{h264}, Hash: "changed"},
		{Name: "hevc", Facts: []raises.Facts{hevc}, Hash: "c"},
	})
	if len(got) != 1 {
		t.Errorf("reported %q; want the H.264 fixture's change alone, which the raise does not concern", got)
	}
}

func TestHoldToTheirWord_AChangeTheNewestRaiseConcernsWantsItsHashAtTheNewVersion(t *testing.T) {
	t.Parallel()
	set, newer := raisedForHEVC(t)
	older := raises.Newest(raises.FrameStillRecipe)
	fixtures := []Fixture{
		{Name: "h264", Facts: []raises.Facts{h264}, Hash: "a"},
		{Name: "both", Facts: []raises.Facts{h264, hevc}, Hash: "d"},
		{Name: "hevc", Facts: []raises.Facts{hevc}, Hash: "c"},
	}
	var unrecorded failures
	HoldToTheirWord(&unrecorded, set, raises.FrameStillRecipe,
		map[string]map[int]string{"h264": {older: "a"}, "both": {older: "e"}, "hevc": {older: "b"}}, fixtures)
	if len(unrecorded) != 2 {
		t.Errorf("reported %q; want the HEVC fixtures', with no hash at the version raised to", unrecorded)
	}
	var recorded failures
	HoldToTheirWord(&recorded, set, raises.FrameStillRecipe, map[string]map[int]string{
		"h264": {older: "a"}, "both": {older: "e", newer: "d"}, "hevc": {older: "b", newer: "c"},
	}, fixtures)
	if len(recorded) != 0 {
		t.Errorf("reported %q; want nothing once the new hashes are recorded", recorded)
	}
}

func TestHoldToTheirWord_ARecordedFixtureNoLongerRunFails(t *testing.T) {
	t.Parallel()
	older := raises.Newest(raises.FrameStillRecipe)
	var got failures
	HoldToTheirWord(&got, raises.Set{}, raises.FrameStillRecipe,
		map[string]map[int]string{"h264": {older: "a"}, "gone": {older: "b"}},
		[]Fixture{{Name: "h264", Facts: []raises.Facts{h264}, Hash: "a"}})
	if len(got) != 1 {
		t.Errorf("reported %q; want the recorded fixture no run makes", got)
	}
}
