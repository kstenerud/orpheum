// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"bytes"
	"cmp"
	"crypto/rand"
	"log/slog"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// Every path that forgets a playback says it ended, once, with how: a token idled out unused, one
// whose player left or went on to another film, and one the admin stopped and whose player was told;
// with how long it ran and where its reports last had it (the logging audit of 2026-12-01, A1).
func TestTokens_EachPlaybackForgottenIsSaidToHaveEndedOnceWithHow(t *testing.T) {
	t.Parallel()
	all, now, idle := newTokens(), time.Date(2026, 12, 1, 20, 0, 0, 0, time.UTC), time.Minute
	var said []ended
	all.onEnded = func(playback ended) { said = append(said, playback) }
	tokenOf := map[int64]string{}
	for _, fileID := range []int64{1, 2, 3, 4} {
		token, _, err := all.issue(rand.Reader, tokenPlayback{fileID: fileID}, now, idle)
		if err != nil {
			t.Fatal(err)
		}
		tokenOf[fileID] = token
	}
	all.mutex.Lock()
	all.playbackByToken[tokenOf[2]].interest.disposition = Left
	all.playbackByToken[tokenOf[3]].interest.disposition = Replaced
	stopped := all.playbackByToken[tokenOf[4]]
	stopped.positionMs, stopped.hasPlayed, stopped.lastUsedAt = 70_000, true, now.Add(30*time.Second)
	all.mutex.Unlock()
	all.stop(stopped.playbackID, "going down")
	all.end(tokenOf[4])
	all.end(tokenOf[4]) // ended already: says nothing more
	if _, found := all.use(tokenOf[1], Holder{}, now.Add(2*idle), idle); found {
		t.Fatal("a token idle past its time was used")
	}
	if _, _, err := all.issue(rand.Reader, tokenPlayback{fileID: 5}, now.Add(2*idle), idle); err != nil {
		t.Fatal(err)
	}
	outcomeOf := map[int64]ended{}
	for _, playback := range said {
		if _, isTwice := outcomeOf[playback.fileID]; isTwice {
			t.Errorf("file %d's playback was said to end twice: %+v", playback.fileID, said)
		}
		outcomeOf[playback.fileID] = playback
	}
	for fileID, want := range map[int64]string{1: EndedIdle, 2: EndedLeft, 3: EndedReplaced, 4: EndedStoppedByAdmin} {
		if got := outcomeOf[fileID]; got.outcome != want || got.playbackID == 0 {
			t.Errorf("file %d's playback ended %+v; want %s, with its number", fileID, got, want)
		}
	}
	if len(said) != 4 {
		t.Errorf("%d playbacks said to end; want 4, the new one still playing: %+v", len(said), said)
	}
	if got := outcomeOf[4]; got.durationMs != 30_000 || got.positionMs != 70_000 || !got.hasPlayed {
		t.Errorf("the stopped playback ended %+v; want 30 s long, at 70 s", got)
	}
}

// A playback's end is logged at info, as "playbackEnded", with its number, file, how it ended, how
// long it ran and, once it played, where.
func TestLogEnded_SaysHowAPlaybackEndedHowLongItRanAndWhere(t *testing.T) {
	t.Parallel()
	var logs bytes.Buffer
	logEnded(slog.New(slog.NewJSONHandler(&logs, nil)), ended{
		playbackID: 12, fileID: 1504, userID: 2, deviceID: 3, outcome: EndedLeft, durationMs: 90_000,
		positionMs: 61_000, hasPlayed: true,
	})
	for _, want := range []string{
		`"level":"INFO"`, testutil.EventInJSON("playbackEnded"), `"playbackId":12,`, `"fileId":1504,`,
		`"outcome":"left"`, `"durationMs":90000,`, `"positionMs":61000`,
	} {
		if !strings.Contains(logs.String(), want) {
			t.Errorf("the playback's end logged %s; want it to hold %s", logs.String(), want)
		}
	}
	logs.Reset()
	logEnded(slog.New(slog.NewJSONHandler(&logs, nil)), ended{playbackID: 13, outcome: EndedIdle})
	if strings.Contains(logs.String(), "positionMs") {
		t.Errorf("a playback that never played was logged with a position: %s", logs.String())
	}
}

// A playback whose notes told of chunks its page's long tasks excused ends saying how many and the
// longest task, the notes after the first not having been listed at info (the owner, 2026-12-01).
func TestLogEnded_CountsTheChunksLongTasksExcused(t *testing.T) {
	t.Parallel()
	var logs bytes.Buffer
	logEnded(slog.New(slog.NewJSONHandler(&logs, nil)), ended{
		playbackID: 12, outcome: EndedLeft, longTasks: longTaskTally{excused: 301, longestTaskMs: 2040},
	})
	for _, want := range []string{`"excusedLongTasks":301`, `"longestLongTaskMs":2040`} {
		if !strings.Contains(logs.String(), want) {
			t.Errorf("the playback's end logged %s; want it to hold %s", logs.String(), want)
		}
	}
}

// A playback that idled out says how long before then its last report arrived, read off the sanctioned
// clock's times: a player whose reports stopped while its requests went on (a freeze) then reads
// apart from one whose reports went on until the requests did (a walk-away). One with no report says
// none (the owner, 2026-12-01).
func TestTokens_AnIdlePlaybackSaysHowLongBeforeItIdledOutItsLastReportArrived(t *testing.T) {
	t.Parallel()
	all, now, idle := newTokens(), time.Date(2026, 12, 1, 20, 0, 0, 0, time.UTC), time.Minute
	var said []ended
	all.onEnded = func(playback ended) { said = append(said, playback) }
	holder := Holder{UserID: 1, SessionKey: "s", Reach: auth.EveryLibrary()}
	reported, _, err := all.issue(rand.Reader, tokenPlayback{fileID: 1, userID: 1, sessionKey: "s"}, now, idle)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err = all.issue(rand.Reader, tokenPlayback{fileID: 2}, now, idle); err != nil {
		t.Fatal(err)
	}
	if _, _, isFound := all.takeReport(reported, holder, 1, now.Add(10*time.Second), idle); !isFound {
		t.Fatal("the report was not taken")
	}
	if _, found := all.use(reported, holder, now.Add(40*time.Second), idle); !found {
		t.Fatal("the playback was not used")
	}
	if _, _, err = all.issue(rand.Reader, tokenPlayback{fileID: 3}, now.Add(time.Hour), idle); err != nil {
		t.Fatal(err)
	}
	if len(said) != 2 {
		t.Fatalf("%d playbacks ended; want 2: %+v", len(said), said)
	}
	slices.SortFunc(said, func(first, second ended) int { return cmp.Compare(first.fileID, second.fileID) })
	if got := said[0]; !got.hasReported || got.lastReportAgoMs != 90_000 {
		t.Errorf("the reported playback ended %+v; want its last report 90 s before it idled out", got)
	}
	if got := said[1]; got.hasReported {
		t.Errorf("a playback with no report ended %+v; want no last report", got)
	}
	var logs bytes.Buffer
	logEnded(slog.New(slog.NewJSONHandler(&logs, nil)), said[0])
	logEnded(slog.New(slog.NewJSONHandler(&logs, nil)), said[1])
	if lines := testutil.LinesWith(logs.String(), "playbackEnded"); len(lines) != 2 ||
		!strings.Contains(lines[0], `"lastReportAgoMs":90000`) || strings.Contains(lines[1], "lastReportAgoMs") {
		t.Errorf("the idle playbacks logged %s; want only the reported one's lastReportAgoMs, 90000", logs.String())
	}
}
