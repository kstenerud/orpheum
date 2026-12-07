// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/testutil"
)

// A start and a seek that waited for enough film loaded ahead before they played say so in their
// lines, with how much was loaded ahead as they played, so a log reader sees the start gate work: a
// Fire TV that played with 1.4 s loaded stalled (the owner's cast, staging, 2026-10-28).
func TestReport_AStartAndASeekSayHowMuchWasLoadedAheadAndThatTheyWaitedForIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 1_798_900, 0)
	body["startup"] = map[string]any{
		"decidedAfterMs": 180, "firstDataAfterMs": 2400, "playingAfterMs": 4700,
		"loadedAheadMs": 11_970, "waitedForAheadMs": 3450, "nextChunkLoadMs": 2300,
		"nextChunkLoadFrom": "remembered",
	}
	body["seeks"] = []map[string]any{{
		"fromPositionMs": 2_759_000, "toPositionMs": 1_461_000, "readyAfterMs": 6900,
		"loadedAheadMs": 10_400, "waitedForAheadMs": 10_000,
	}}
	if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	logged := harness.logs.String()
	for _, want := range []string{
		`"playingAfterMs":4700,"linkKbps":0,"preloadSteps":"","loadedAheadMs":11970,` +
			`"waitedForAheadMs":3450,"nextChunkLoadMs":2300,"nextChunkLoadFrom":"remembered"`,
		`"readyAfterMs":6900,"isPaused":false,"linkKbps":0,"loadedAheadMs":10400,"waitedForAheadMs":10000`,
	} {
		if !strings.Contains(logged, want) {
			t.Errorf("the log has no %s:\n%s", want, logged)
		}
	}
}

// A report whose frames dropped since the last are more than a small share of those shown is logged
// on a line of its own, where the player was, so a stutter shows near when it happened; one with a
// frame or two dropped is said at debug alone (the owner, 2026-10-28 and 2026-12-06).
func TestReport_DroppedFramesBeyondASmallShareAreLogged(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	few := reportBody(1, 10_000, 0)
	few["totalFrames"], few["droppedFrames"] = 240, 2
	if answer := harness.report(t, user, playing, few); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	if logged := harness.logs.String(); strings.Contains(logged, "a player dropped frames") {
		t.Errorf("two frames of 240 dropped were logged:\n%s", logged)
	}
	// A frame or two is said at debug, where a stutter here and there can be timed (the owner,
	// 2026-12-06).
	fewLines := testutil.LinesWith(harness.logs.String(), "framesDroppedFew")
	if len(fewLines) != 1 || !strings.Contains(fewLines[0], `"level":"DEBUG"`) ||
		!strings.Contains(fewLines[0], `"positionMs":10000,"droppedFrames":2,"totalFrames":240`) {
		t.Errorf("two frames of 240 dropped were not said once at debug, with where: %v", fewLines)
	}
	many := reportBody(2, 20_000, 0)
	many["totalFrames"], many["droppedFrames"] = 240, 31
	if answer := harness.report(t, user, playing, many); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	want := "framesDropped"
	if logged := harness.logs.String(); len(testutil.LinesWith(logged, want)) == 0 ||
		!strings.Contains(logged, `"positionMs":20000,"droppedFrames":31,"totalFrames":240`) {
		t.Errorf("the log has no %s with where and how many:\n%s", want, logged)
	}
	// Its player leaving says what its reports counted so far: its ended line comes hours on.
	left := harness.do(t, http.MethodDelete, "/playback/"+playing.MediaToken+"?reason=left", user, nil)
	if left.status != http.StatusNoContent {
		t.Fatalf("the leave: %d %s", left.status, left.body)
	}
	harness.logs.AwaitEvent(t, "playerLeft", `"frameReports":2,"totalFrames":480,"droppedFrames":33,`+
		`"reportsWithDroppedFrames":2,"mostDroppedInAReport":31`)
}

// A start says where its time went, each step its player knew, beside its decision and its first
// data, so one start is attributed end to end from the core's log alone (the owner, 2026-12-06).
func TestReport_AStartSaysWhereItsTimeWent(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 10_000, 0)
	body["startup"] = map[string]any{
		"decidedAfterMs": 180, "firstDataAfterMs": 2400, "playingAfterMs": 4700,
		"pressedBeforeAskMs": 950, "screenCodeMs": 610, "mountedBeforeAskMs": 40,
		"manifestAfterMs": 420, "firstFragmentAfterMs": 1900, "firstFragmentLoadMs": 1300,
		"firstAppendAfterMs": 2100,
	}
	if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	want := `"pressedBeforeAskMs":950,"screenCodeMs":610,"mountedBeforeAskMs":40,"manifestAfterMs":420,` +
		`"firstFragmentAfterMs":1900,"firstFragmentLoadMs":1300,"firstAppendAfterMs":2100`
	if logged := harness.logs.String(); len(testutil.LinesWith(logged, "playbackPlaying")) == 0 ||
		!strings.Contains(logged, want) {
		t.Errorf("the log has no %s:\n%s", want, logged)
	}
	direct := reportBody(2, 20_000, 0)
	direct["startup"] = map[string]any{
		"decidedAfterMs": 90, "firstDataAfterMs": 800, "playingAfterMs": 900, "metadataAfterMs": 650,
	}
	if answer := harness.report(t, user, playing, direct); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	if logged := harness.logs.String(); !strings.Contains(logged, `"metadataAfterMs":650`) {
		t.Errorf("the log has no direct start's metadata time:\n%s", logged)
	}
}

// TestReport_AStartSaysItsAsksAgainAndItsLastStream: a chunked start's first media fragment first
// asked for, and the last of its streams' first fragment loaded, are logged in their place among its
// steps, so the time spent asking again after the core's 425 and waiting on the other stream shows.
func TestReport_AStartSaysItsAsksAgainAndItsLastStream(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 10_000, 0)
	body["startup"] = map[string]any{
		"decidedAfterMs": 110, "firstDataAfterMs": 2737, "playingAfterMs": 2737,
		"manifestAfterMs": 130, "firstFragmentAskedAfterMs": 140, "firstFragmentAfterMs": 1450,
		"firstFragmentLoadMs": 23, "lastFirstFragmentAfterMs": 2690, "firstAppendAfterMs": 2728,
	}
	if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	want := `"manifestAfterMs":130,"firstFragmentAskedAfterMs":140,"firstFragmentAfterMs":1450,` +
		`"firstFragmentLoadMs":23,"lastFirstFragmentAfterMs":2690,"firstAppendAfterMs":2728`
	if logged := harness.logs.String(); !strings.Contains(logged, want) {
		t.Errorf("the log has no %s:\n%s", want, logged)
	}
}

// A playback's first report that counted no frames is said once at info, with how: no count at all,
// or a count of none shown while its position moved on. An Android TV's cast receiver's playbacks
// ended frameReports=0 and nothing said which (production, 2026-12-07). A report with frames shown
// says nothing.
func TestReport_APlaybacksFirstReportCountingNoFramesSaysHowOnce(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	absent := harness.play(t, user, chrome(1))
	for sequence, positionMs := range []int64{10_000, 20_000} {
		body := reportBody(int64(sequence)+1, positionMs, 0)
		if answer := harness.report(t, user, absent, body); answer.status != http.StatusOK {
			t.Fatalf("the report: %d %s", answer.status, answer.body)
		}
	}
	harness.logs.AwaitEvent(t, "framesNotCounted", `"level":"INFO"`, `"frameCounts":"absent"`, `"positionMs":10000`)
	if lines := testutil.LinesWith(harness.logs.String(), "framesNotCounted"); len(lines) != 1 {
		t.Errorf("a playback's reports with no count were said %d times; want once: %v", len(lines), lines)
	}
	zero := harness.play(t, user, chrome(2))
	counted := reportBody(1, 0, 0)
	counted["totalFrames"], counted["droppedFrames"] = 0, 0
	if answer := harness.report(t, user, zero, counted); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	moved := reportBody(2, 15_000, 0)
	moved["totalFrames"], moved["droppedFrames"] = 0, 0
	if answer := harness.report(t, user, zero, moved); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "framesNotCounted", `"frameCounts":"zeroTotal"`, `"positionMs":15000`)
	if lines := testutil.LinesWith(harness.logs.String(), "framesNotCounted"); len(lines) != 2 {
		t.Errorf("a count of none was said %d times with the absent one; want once, as it moved: %v",
			len(lines), lines)
	}
}
