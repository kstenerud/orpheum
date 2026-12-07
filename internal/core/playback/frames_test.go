// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"bytes"
	"crypto/rand"
	"log/slog"
	"strings"
	"testing"
	"time"
)

// A playback's ended line counts the frames its reports said it showed and dropped, the reports that
// held a drop and the most one report dropped, so a frame dropped here and there, under what a
// report's own line says, is still on the log (the owner, 2026-12-06). A report sent with no count
// adds nothing.
func TestTokens_APlaybacksEndCountsTheFramesItsReportsSaid(t *testing.T) {
	t.Parallel()
	all, now, idle := newTokens(), time.Date(2026, 12, 6, 20, 0, 0, 0, time.UTC), time.Minute
	var said []ended
	all.onEnded = func(playback ended) { said = append(said, playback) }
	token, _, err := all.issue(rand.Reader, tokenPlayback{fileID: 1}, now, idle)
	if err != nil {
		t.Fatal(err)
	}
	reported := []*FramesShown{{Total: 240, Dropped: 0}, {Total: 239, Dropped: 2}, nil, {Total: 241, Dropped: 1}}
	for _, frames := range reported {
		all.countFrames(token, frames)
	}
	all.endAll(now, 0)
	if len(said) != 1 {
		t.Fatalf("%d playbacks said to end; want 1", len(said))
	}
	want := frameTally{reports: 3, reportsWithDrops: 2, total: 720, dropped: 3, mostDropped: 2}
	if got := said[0].frames; got != want {
		t.Errorf("the playback ended with the frames %+v; want %+v", got, want)
	}
}

// The ended line of a playback that played says its frames, and one whose player counted none says
// so, which is not the same as none dropped: a Chromecast's playback logged no dropped frame and
// nothing said whether it counted any (the owner, 2026-12-06).
func TestLogEnded_SaysTheFramesCountedOrThatNoneWere(t *testing.T) {
	t.Parallel()
	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	logEnded(logger, ended{
		playbackID: 12, outcome: EndedLeft, hasPlayed: true,
		frames: frameTally{reports: 3, reportsWithDrops: 2, total: 720, dropped: 3, mostDropped: 2},
	})
	for _, want := range []string{
		`"frameReports":3`, `"totalFrames":720`, `"droppedFrames":3`, `"reportsWithDroppedFrames":2`,
		`"mostDroppedInAReport":2`,
	} {
		if !strings.Contains(logs.String(), want) {
			t.Errorf("the playback's end logged %s; want it to hold %s", logs.String(), want)
		}
	}
	logs.Reset()
	logEnded(logger, ended{playbackID: 13, outcome: EndedLeft, hasPlayed: true})
	if !strings.Contains(logs.String(), `"frameReports":0`) || strings.Contains(logs.String(), "totalFrames") {
		t.Errorf("a playback whose player counted no frames ended %s; want frameReports 0 alone", logs.String())
	}
}

// A playback's report that counted no frames is said the first time alone: no count at all, or a
// count of none shown while its position moved on; a count of none where it stood still, as a paused
// or starting player's is, says nothing, nor does a token not known (production, 2026-12-07).
func TestTokens_AReportCountingNoFramesIsSaidOnceAPlayback(t *testing.T) {
	t.Parallel()
	all, now, idle := newTokens(), time.Date(2026, 12, 7, 20, 0, 0, 0, time.UTC), time.Minute
	issued := func() string {
		token, _, err := all.issue(rand.Reader, tokenPlayback{fileID: 1}, now, idle)
		if err != nil {
			t.Fatal(err)
		}
		return token
	}
	absent, zero := issued(), issued()
	none := &FramesShown{}
	for _, step := range []struct {
		token       string
		frames      *FramesShown
		hasAdvanced bool
		want        FramesNotCounted
	}{
		{"unknown", nil, true, FramesCounted},
		{absent, &FramesShown{Total: 240}, true, FramesCounted},
		{absent, nil, false, FramesAbsent},
		{absent, nil, true, FramesCounted},
		{zero, none, false, FramesCounted},
		{zero, none, true, FramesZeroTotal},
		{zero, nil, true, FramesCounted},
	} {
		if got := all.framesNotCounted(step.token, step.frames, step.hasAdvanced); got != step.want {
			t.Errorf("framesNotCounted(%.8s, %+v, %t) = %q; want %q",
				step.token, step.frames, step.hasAdvanced, got, step.want)
		}
	}
}
