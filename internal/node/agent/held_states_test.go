// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"log/slog"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// The status lists every attempt the node holds, whatever its state, waiting for a slot, running,
// paused for play-driven work, or ended with its result not yet acknowledged, so the core's lease on
// each is renewed by every status while the node has it (D234 §6; phase 3 of
// node-work-design-2026-12-07, which rests on it with no change of the wire).
func TestStatus_ListsEveryAttemptTheNodeHoldsInEveryState(t *testing.T) {
	t.Parallel()
	node := New("/nowhere", nodeproto.Hello{Name: "local", Capacity: testCapacity}, nil, Workers{},
		clocktest.NewFake(time.Date(2026, 12, 7, 12, 0, 0, 0, time.UTC)), slog.New(slog.DiscardHandler))
	blocking := newBlockingWork()
	node.work.hold(t.Context(), blocking.onDevice(1, nodeproto.SlotReadThrough, "zfs:tank", false))
	testutil.Receive(t, blocking.started, "job 1's start")
	node.work.hold(t.Context(), blocking.onDevice(2, nodeproto.SlotReadThrough, "zfs:other", false))
	node.work.hold(t.Context(), blocking.onDevice(3, nodeproto.SlotEncode, "zfs:tank", true))
	testutil.Receive(t, blocking.started, "job 3's start")
	node.ended.awaitAcknowledgement(attempt{jobID: 4, token: tokenOf(4)})
	states := map[string]nodeproto.HeldState{}
	for _, held := range node.held() {
		states[held.AttemptToken] = held.State
	}
	want := map[string]nodeproto.HeldState{
		tokenOf(1): nodeproto.HeldPaused, tokenOf(2): nodeproto.HeldWaiting, tokenOf(3): nodeproto.HeldRunning,
		tokenOf(4): nodeproto.HeldEnded,
	}
	if len(states) != len(want) {
		t.Errorf("the status lists %v; want %v", states, want)
	}
	for token, state := range want {
		if states[token] != state {
			t.Errorf("the status lists %s as %q; want %q (all: %v)", token, states[token], state, states)
		}
	}
	close(blocking.release)
}
