// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"crypto/rand"
	"testing"
	"time"
)

// As the core stops, every playback live ends: one with no word of how ends as the core stopped, one
// whose player left as left, and one idle past its time as idle, as its next request would have found
// it (the owner, 2026-12-01).
func TestEndAll_EndsEveryPlaybackLiveAtTheCoresStopEachWithHow(t *testing.T) {
	t.Parallel()
	all, now, idle := newTokens(), time.Date(2026, 12, 1, 20, 0, 0, 0, time.UTC), time.Minute
	outcomeOf := map[int64]string{}
	all.onEnded = func(playback ended) { outcomeOf[playback.fileID] = playback.outcome }
	for fileID, issuedAt := range map[int64]time.Time{1: now, 2: now, 3: now.Add(-time.Hour)} {
		if _, _, err := all.issue(rand.Reader, tokenPlayback{fileID: fileID}, issuedAt, 2*time.Hour); err != nil {
			t.Fatal(err)
		}
	}
	all.mutex.Lock()
	for _, known := range all.playbackByToken {
		if known.fileID == 2 {
			known.interest.disposition = Left
		}
	}
	all.mutex.Unlock()
	all.endAll(now, idle)
	want := map[int64]string{1: EndedCoreStopped, 2: EndedLeft, 3: EndedIdle}
	for fileID, outcome := range want {
		if outcomeOf[fileID] != outcome {
			t.Errorf("file %d's playback ended %q; want %q (all: %v)", fileID, outcomeOf[fileID], outcome, outcomeOf)
		}
	}
	if len(all.playbackByToken) != 0 || len(outcomeOf) != len(want) {
		t.Errorf("after the stop, %d playbacks live and %d ended; want none and %d", len(all.playbackByToken),
			len(outcomeOf), len(want))
	}
}
