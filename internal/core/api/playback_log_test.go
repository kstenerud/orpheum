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
