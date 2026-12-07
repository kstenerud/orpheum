// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes_test

import (
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// Two of the core's preemptions of node work act on one node at once, and on one run, as they stand
// today (node-work-design-2026-12-07 D4, awaiting its phase 4): a read-through that gave its room to an
// examining (D582 §3) is held back with the rest when a played encode falls behind (D324 §5) and again
// to measure a played run alone (D572); the node is told the later hold, and, the measuring ended, the
// hold for the encode behind that still stands. Nothing is stopped and no job answered: the room taken
// stays taken, and work given meanwhile waits for the hold. The third, chunks' cancel of a run slower
// than playback (D250 §6), is asked only where chunks made no hold (internal/core/chunks keepRunsFast).
func TestPreemptions_ARunThatGaveItsRoomIsHeldBackWithTheRestAndNothingIsStopped(t *testing.T) {
	t.Parallel()
	bench := newBumpBench(t)
	for _, id := range []int64{1, 2} {
		answer := bench.assign(id, jobs.KindReadThrough, jobs.PriorityBackground, readThroughOf("/media"))
		if !jobqueue.IsAssigned(answer) {
			t.Fatalf("read-through %d within tank's readers was answered %v", id, answer)
		}
		bench.now.Advance(time.Second)
	}
	if answer := bench.assign(3, jobs.KindExamine, jobs.PriorityBackground, examineOf()); !jobqueue.IsAssigned(answer) {
		t.Fatalf("an examining on full tank was answered %v; want it given, in a read-through's place", answer)
	}
	bench.wantRoomTaken(2, 3, "the examining")

	now := bench.now.Now()
	if paused := bench.exchanges.HoldBackFor(t.Context(), 1, now.Add(time.Minute)); paused != 3 {
		t.Errorf("a hold for an encode behind playback paused %d attempts; want all three, the one that gave "+
			"its room among them", paused)
	}
	bench.wantHoldTold(testutil.Receive(t, bench.sender.sent, "the hold for the encode"), time.Minute)
	if paused := bench.exchanges.HoldBackToMeasure(t.Context(), 1, now.Add(2*time.Minute)); paused != 3 {
		t.Errorf("a hold to measure paused %d attempts; want the same three", paused)
	}
	bench.wantHoldTold(testutil.Receive(t, bench.sender.sent, "the later hold, to measure"), 2*time.Minute)
	bench.exchanges.EndHoldToMeasure(t.Context(), 1)
	bench.wantHoldTold(testutil.Receive(t, bench.sender.sent, "the hold that still stands"), time.Minute)

	answer := bench.exchanges.Assign(t.Context(), 1, jobs.Job{ID: 4, Kind: jobs.KindExamine}, examineOf())
	if _, isParked := jobqueue.ParkingOf(answer); !isParked {
		t.Errorf("work given while the hold stands was answered %v; want it parked", answer)
	}
	bench.wantRoomTaken(2, 3, "the examining, the holds made and one ended")
	bench.wantNothingSent(t, "a hold stops nothing")
}
