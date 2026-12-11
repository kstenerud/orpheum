// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"crypto/rand"
	"log/slog"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/decide"
)

// askedFields is a fake FieldSamples that keeps each ask as {file, place}.
type askedFields struct {
	asked [][2]int64
}

func (fake *askedFields) Ask(_ context.Context, fileID, atMs int64) error {
	fake.asked = append(fake.asked, [2]int64{fileID, atMs})
	return nil
}

var (
	directPlay   = tokenPlayback{fileID: 1, decision: decide.Decision{Delivery: decide.Direct}}
	copiedLadder = tokenPlayback{
		fileID: 1, decision: decide.Decision{Delivery: decide.HLS}, isOnLadder: true, pictureStream: "picture",
	}
	convertedLadder = tokenPlayback{
		fileID: 1, decision: decide.Decision{Delivery: decide.HLS}, isOnLadder: true, pictureStream: "720",
	}
	convertedOffLadder = tokenPlayback{fileID: 1, decision: decide.Decision{Delivery: decide.HLS}}
)

// droppedReport is a report at 30 s whose frames dropped are dropped of 240.
func droppedReport(dropped int64) Report {
	return Report{PositionMs: 30_000, Frames: &FramesShown{Total: 240, Dropped: dropped}}
}

// A play that copies its film's picture, as the file's own bytes or as its ladder's copied picture,
// and whose report dropped more than a tenth of its frames with its buffer full (no stall, and no
// jump since the last) suspects interlaced fields; a converted picture, a tenth exactly, a stall or
// a jump does not (D676 §2).
func TestIsFieldsSuspected_APlayThatCopiesAndDropsMoreThanATenthWithItsBufferFull(t *testing.T) {
	t.Parallel()
	stalled := droppedReport(60)
	stalled.Stalls = []Stall{{PositionMs: 29_000}}
	seeked := droppedReport(60)
	seeked.Events = []Event{{Kind: EventSeeked, PositionMs: 30_000}}
	for _, test := range []struct {
		name     string
		playback tokenPlayback
		report   Report
		want     bool
	}{
		{"direct, a quarter dropped", directPlay, droppedReport(60), true},
		{"the ladder's copied picture, a quarter dropped", copiedLadder, droppedReport(60), true},
		{"the ladder's converted picture", convertedLadder, droppedReport(60), false},
		{"converted off the ladder", convertedOffLadder, droppedReport(60), false},
		{"a tenth exactly", directPlay, droppedReport(24), false},
		{"just over a tenth", directPlay, droppedReport(25), true},
		{"no frames counted", directPlay, Report{PositionMs: 30_000}, false},
		{"a stall", directPlay, stalled, false},
		{"a jump", directPlay, seeked, false},
	} {
		if got := isFieldsSuspected(test.playback, test.report); got != test.want {
			t.Errorf("%s: suspected %v; want %v", test.name, got, test.want)
		}
	}
}

// A play asks for a field sample of its film where it stands once, whatever the sample finds and
// however many of its reports drop frames after; another play of the film asks for its own (D676 §3).
func TestAskFieldsWhereSuspected_APlayAsksOnce(t *testing.T) {
	t.Parallel()
	asked := &askedFields{}
	service := &Service{tokens: newTokens(), fieldSamples: asked, logger: slog.New(slog.DiscardHandler)}
	now := time.Date(2026, 12, 11, 20, 0, 0, 0, time.UTC)
	first, _, err := service.tokens.issue(rand.Reader, directPlay, now, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	second, _, err := service.tokens.issue(rand.Reader, copiedLadder, now, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	later := droppedReport(120)
	later.PositionMs = 60_000
	service.askFieldsWhereSuspected(t.Context(), first, directPlay, droppedReport(2))
	service.askFieldsWhereSuspected(t.Context(), first, directPlay, droppedReport(60))
	service.askFieldsWhereSuspected(t.Context(), first, directPlay, later)
	service.askFieldsWhereSuspected(t.Context(), second, copiedLadder, later)
	want := [][2]int64{{1, 30_000}, {1, 60_000}}
	if !slices.Equal(asked.asked, want) {
		t.Errorf("asked %v; want %v: the first play once where it dropped, the second once", asked.asked, want)
	}
}

// A picture found interlaced moves every play copying it: its next report finds it gone, so its page
// asks again where it stands and is given the converted twin; a play of the converted picture, or of
// another film, goes on (D676 §6).
func TestMoveCopiesOf_APlayCopyingAPictureFoundInterlacedIsGoneAtItsNextReport(t *testing.T) {
	t.Parallel()
	service := &Service{tokens: newTokens(), logger: slog.New(slog.DiscardHandler)}
	now, idle := time.Date(2026, 12, 11, 20, 0, 0, 0, time.UTC), time.Minute
	holder := Holder{UserID: 1, SessionKey: "s", Reach: auth.EveryLibrary()}
	issue := func(playback tokenPlayback) string {
		playback.userID, playback.sessionKey = 1, "s"
		token, _, err := service.tokens.issue(rand.Reader, playback, now, idle)
		if err != nil {
			t.Fatal(err)
		}
		return token
	}
	otherFilm := directPlay
	otherFilm.fileID = 2
	plays := map[string]struct {
		token  string
		isGone bool
	}{
		"direct":                 {issue(directPlay), true},
		"the copied picture":     {issue(copiedLadder), true},
		"the converted picture":  {issue(convertedLadder), false},
		"another film, directly": {issue(otherFilm), false},
	}
	service.MoveCopiesOf(t.Context(), 1)
	for name, play := range plays {
		_, _, isFound := service.tokens.takeReport(play.token, holder, 1, now.Add(time.Second), idle)
		if isFound == play.isGone {
			t.Errorf("a play of %s is found at its next report: %v; want %v", name, isFound, !play.isGone)
		}
	}
}
