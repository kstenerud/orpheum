// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"errors"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// slowLink is a player's connection whose writes hold each, its buffers full, until its link takes
// more; or, gone, fails them.
type slowLink struct {
	clock  *clocktest.Fake
	isGone bool
}

func (link *slowLink) Write(data []byte) (int, error) {
	link.clock.Advance(2 * time.Second)
	if link.isGone {
		return 0, errors.New("the player went away")
	}
	return len(data), nil
}

// A chunk's writes to a slow link count as held, its link's part of the time it took, apart from the
// time spent reading its node; and a write that fails is its player gone (D761 §3).
func TestTimedWriter_CountsTheTimeItsWritesHeldAndAPlayerGone(t *testing.T) {
	t.Parallel()
	clock := clocktest.NewFake(time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC))
	link := &slowLink{clock: clock}
	timed := timedWriter{clock: clock, writer: link}
	for range 3 {
		if _, err := timed.Write([]byte("chunk")); err != nil {
			t.Fatal(err)
		}
		clock.Advance(time.Second) // reading the node
	}
	if timed.bytes != 15 || timed.blocked != 6*time.Second || timed.hasPlayerGone {
		t.Errorf("wrote %d bytes, held %v, player gone %v; want 15, 6s, not gone",
			timed.bytes, timed.blocked, timed.hasPlayerGone)
	}
	if want := clock.Now().Add(-time.Second); !timed.lastWroteAt.Equal(want) {
		t.Errorf("last wrote at %v; want %v, the end of the last write", timed.lastWroteAt, want)
	}
	link.isGone = true
	if _, err := timed.Write([]byte("chunk")); err == nil || !timed.hasPlayerGone {
		t.Errorf("a failed write: %v, player gone %v; want the failure, and the player gone", err, timed.hasPlayerGone)
	}
}
