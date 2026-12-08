// SPDX-License-Identifier: AGPL-3.0-or-later

package raises

import "testing"

// TestSet_ARaisedSetWantsTheRaiseOfTheFilesItConcernsAlone: the zero Set is the shipped raises; one
// raised past them wants the new version of the files its concern names and the shipped newest of
// every other, leaves the Set it was raised from as it was, and is checked as raises.json is.
func TestSet_ARaisedSetWantsTheRaiseOfTheFilesItConcernsAlone(t *testing.T) {
	t.Parallel()
	shipped := Set{}
	newest := Newest(Trickplay)
	if shipped.Newest(Trickplay) != newest {
		t.Fatalf("the zero Set's newest = %d; want the shipped %d", shipped.Newest(Trickplay), newest)
	}
	raised, err := shipped.Raised(Trickplay, Raise{
		Version: newest + 1, Why: "MPEG-2's pictures drawn again",
		Concerns: []Concern{{Facts: map[string][]string{"picture.codec": {"mpeg2video"}}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	mpeg2 := mustFacts(t, pictureProbe("mpeg2video", "tt", "mpegts"))
	h264 := mustFacts(t, pictureProbe("h264", "progressive", "mov,mp4"))
	if got := raised.Wanted(Trickplay, mpeg2); got != newest+1 {
		t.Errorf("the raised set wants MPEG-2's pictures at %d; want %d", got, newest+1)
	}
	if got := raised.Wanted(Trickplay, h264); got != newest {
		t.Errorf("the raised set wants H.264's pictures at %d; want the shipped %d", got, newest)
	}
	if got := shipped.Wanted(Trickplay, mpeg2); got != newest {
		t.Errorf("raising changed the set it was raised from: it wants %d; want %d", got, newest)
	}
	if _, err := raised.Raised(Trickplay, Raise{Version: newest, Why: "lower"}); err == nil {
		t.Error("a raise below the newest was taken; want it refused as raises.json's is")
	}
	if _, err := shipped.Raised(Trickplay, Raise{
		Version: newest + 1, Why: "w",
		Concerns: []Concern{{Facts: map[string][]string{"picture.noSuchFact": {"x"}}}},
	}); err == nil {
		t.Error("a concern naming no fact of a probe was taken; want it refused")
	}
}
