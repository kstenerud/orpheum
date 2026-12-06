// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/testutil"
)

// loggedPlaybackID is the playback number the log's "a playback started" line gives, which fails the
// test when there is none.
func loggedPlaybackID(t *testing.T, logged string) string {
	t.Helper()
	var started struct {
		PlaybackID int64 `json:"playbackId"`
	}
	if err := json.Unmarshal([]byte(testutil.LineWith(t, logged, "playbackStarted")), &started); err != nil ||
		started.PlaybackID == 0 {
		t.Fatalf("the playback started was logged without its number (%v):\n%s", err, logged)
	}
	return strconv.FormatInt(started.PlaybackID, 10)
}

// Every line about a playback carries its number and its file, so a playback can be put back together
// from the log: its start, its reports and its sound, and its player leaving (the logging audit of
// 2026-12-01, C1).
func TestPlaybackLog_EveryLineAboutAPlaybackCarriesItsNumberAndItsFile(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 4_000, 0)
	body["startup"] = map[string]any{
		"decidedAfterMs": 180, "firstDataAfterMs": 2400, "playingAfterMs": 3100,
		"sound": map[string]any{"isThroughWebAudio": false, "codecs": "audio mp4a.40.2"},
	}
	if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	leave := "/playback/" + playing.MediaToken + "?reason=left"
	if left := harness.do(t, http.MethodDelete, leave, user, nil); left.status != http.StatusNoContent {
		t.Fatalf("the leave: %d %s, want 204", left.status, left.body)
	}
	logged := harness.logs.String()
	playbackID := `"playbackId":` + loggedPlaybackID(t, logged) + `,`
	for _, event := range []string{"playbackStarted", "playbackPlaying", "playbackSound", "playerLeft"} {
		line := testutil.LineWith(t, logged, event)
		for _, want := range []string{playbackID, `"fileId":1,`} {
			if !strings.Contains(line, want) {
				t.Errorf("the %s line has no %s: %s", event, want, line)
			}
		}
	}
}

// A playback the admin stopped ends once, logged with how it ended, how long it ran and where it
// stood: no line said a playback had ended, and the log could not tell a playback stopped from one
// left or forgotten (the logging audit of 2026-12-01, A1).
func TestPlaybackLog_APlaybackStoppedByTheAdminIsLoggedEndedOnce(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, admin, chrome(1))
	if sent := harness.report(t, admin, playing, reportBody(1, 60_000, 0)); sent.status != http.StatusOK {
		t.Fatalf("a report = %d %s", sent.status, sent.body)
	}
	shown := harness.onlyPlaying(t, admin)
	if stopped := harness.do(t, http.MethodPost, fmt.Sprintf("/now-playing/%d/stop", shown.ID), admin,
		map[string]any{"message": "Going down."}); stopped.status != http.StatusNoContent {
		t.Fatalf("the stop = %d %s", stopped.status, stopped.body)
	}
	if told := harness.report(t, admin, playing, reportBody(2, 70_000, 0)); told.status != http.StatusOK {
		t.Fatalf("the report told to stop = %d %s", told.status, told.body)
	}
	playbackID := `"playbackId":` + loggedPlaybackID(t, harness.logs.String()) + `,`
	harness.logs.AwaitEvent(t, "playbackEnded", `"level":"INFO"`, playbackID, `"fileId":1,`,
		`"outcome":"stoppedByAdmin"`, `"durationMs":`, `"positionMs":70000`)
	harness.report(t, admin, playing, reportBody(3, 80_000, 0)) // gone: ends nothing more
	if lines := testutil.LinesWith(harness.logs.String(), "playbackEnded"); len(lines) != 1 {
		t.Errorf("the stopped playback was logged ended %d times; want once:\n%s", len(lines), harness.logs.String())
	}
}

// A direct read the node refused, for its status or for its root's disk that does not answer, is
// said at warn with the node's answer, the node, the file and the playback; a read that broke off on
// the node's side as it was relayed is said at info with how much was sent and how long it took. A
// player's "it just spun" left nothing in the log for either (the logging drill of 2026-12-01, report 2).
func TestPlaybackLog_SaysADirectReadTheNodeRefusedOrThatBrokeOff(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	decided := harness.play(t, user, chrome(1))
	playbackID := `"playbackId":` + loggedPlaybackID(t, harness.logs.String())
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.status = http.StatusInternalServerError
	harness.nodeBytes.mutex.Unlock()
	if refused := harness.getBytePath(t, decided.URL, user, false, ""); refused.status == http.StatusOK {
		t.Fatalf("a read the node refused with 500 = %d, want a refusal", refused.status)
	}
	harness.logs.AwaitEvent(t, "nodeReadRefused", `"level":"WARN"`, `"nodeStatus":500`, `"nodeId":1,`,
		`"fileId":1,`, playbackID)
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.status, harness.nodeBytes.stalledRoot = 0, "/media"
	harness.nodeBytes.mutex.Unlock()
	stalled := harness.getBytePath(t, decided.URL, user, false, "")
	if stalled.status != http.StatusServiceUnavailable {
		t.Fatalf("a read on a stalled root = %d, want 503", stalled.status)
	}
	refusal := harness.logs.AwaitEvent(t, "nodeReadRefused", `"level":"WARN"`, `"nodeStatus":"rootStalled"`,
		`"nodeId":1,`, `"fileId":1,`, playbackID, fmt.Sprintf(`"rootId":%d,`, stalledRootID))
	if strings.Contains(refusal, "/media") {
		t.Errorf("the stalled root's refusal names its path: %s", refusal)
	}
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.stalledRoot, harness.nodeBytes.breaksAfter = "", 4
	harness.nodeBytes.mutex.Unlock()
	if broke := harness.getBytePath(t, decided.URL, user, false, ""); broke.body != "the " {
		t.Errorf("a read that broke off sent %q, want the bytes before the break", broke.body)
	}
	harness.logs.AwaitEvent(t, "nodeReadBroke", `"level":"INFO"`, `"bytes":4,`, `"elapsedMs":`, `"nodeId":1,`,
		`"fileId":1,`, playbackID)
}

// The chunks queued as a playback starts are logged by the number its other lines carry: the start
// queues them before its token is issued, and they said playbackId 0 (the Pixel walk of 2026-12-01).
func TestPlaybackLog_TheChunksQueuedAsAPlaybackStartsCarryItsNumber(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.keepFilmOnesTimeline(t)
	harness.measureFilmOnesLoudness(t)
	harness.play(t, user, chrome(1))
	harness.logs.AwaitEvent(t, "chunkRunQueued", `"fileId":1,`)
	logged := harness.logs.String()
	number := `"playbackId":` + loggedPlaybackID(t, logged) + `,`
	if queued := testutil.LineWith(t, logged, "chunkRunQueued"); !strings.Contains(queued, number) {
		t.Errorf("the run queued as the playback started does not carry %s:\n%s", number, queued)
	}
}

// A start's line says how long its handler took, its decision and, on a film's ladder, its starting
// playlists, so a start's wait in the core is told beside its player's (the owner, 2026-12-06).
func TestPlaybackLog_AStartSaysHowLongItsPartsTook(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.setSetting(t, "playLadderWaitMs", "1500")
	// The film is not cut yet: its decision waits playLadderWaitMs for its keyframes, on the fake clock.
	harness.play(t, user, chrome(1))
	line := testutil.LineWith(t, harness.logs.String(), "playbackStarted")
	for _, want := range []string{`"tookMs":1500,"decideMs":1500,`} {
		if !strings.Contains(line, want) {
			t.Errorf("the start's line has no %s: %s", want, line)
		}
	}
}

// A direct playback's first read its node answers with bytes is logged once, with how long the node
// took and where the read started; the reads after it are not (the owner, 2026-12-06).
func TestPlaybackLog_ADirectPlaybacksFirstByteIsLoggedOnce(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	decided := harness.play(t, user, chrome(1))
	playbackID := `"playbackId":` + loggedPlaybackID(t, harness.logs.String())
	for range 2 {
		read := harness.getBytePath(t, decided.URL, user, false, "bytes=2-")
		if read.status != http.StatusPartialContent && read.status != http.StatusOK {
			t.Fatalf("a direct read = %d %s, want its bytes", read.status, read.body)
		}
	}
	harness.logs.AwaitEvent(t, "directFirstByte", `"level":"INFO"`, playbackID, `"fileId":1,`, `"nodeId":1,`,
		`"tookMs":0,`, `"rangeStart":2`)
	if count := strings.Count(harness.logs.String(), "directFirstByte"); count != 1 {
		t.Errorf("%d first bytes logged; want 1, for the first read alone:\n%s", count, harness.logs.String())
	}
}
