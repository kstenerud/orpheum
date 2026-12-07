// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes_test

import (
	"context"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// cancelledJobs records the jobs cancelled through it, from any goroutine.
type cancelledJobs struct {
	mutex sync.Mutex
	ids   []int64
}

func (cancelled *cancelledJobs) Cancel(_ context.Context, id int64) error {
	cancelled.mutex.Lock()
	defer cancelled.mutex.Unlock()
	cancelled.ids = append(cancelled.ids, id)
	return nil
}

func (cancelled *cancelledJobs) all() []int64 {
	cancelled.mutex.Lock()
	defer cancelled.mutex.Unlock()
	return slices.Clone(cancelled.ids)
}

// Two cancels for room on one node at once, as two runs' progress judged together asks them, do one
// thing: one job is cancelled, the other cancel refused, and the node settles a window before the next
// is taken (node-work-design-2026-12-07 phase 4, D250 §6).
func TestCancelForRoom_TwoAtOnceOnOneNodeCancelOneJob(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	const settling = 30 * time.Second
	var cuts sync.WaitGroup
	isCut := make([]bool, 2)
	for index, jobID := range []int64{7, 8} {
		cuts.Go(func() {
			cut, err := bench.exchanges.CancelForRoom(t.Context(), 1, jobID, settling)
			if err != nil {
				t.Errorf("cancel job %d for room: %v", jobID, err)
			}
			isCut[index] = cut
		})
	}
	cuts.Wait()
	if cancelled := bench.cancelled.all(); len(cancelled) != 1 || isCut[0] == isCut[1] {
		t.Fatalf("two cancels for room at once cancelled %v, cut %v; want one job, one cancel refused",
			cancelled, isCut)
	}
	if !bench.exchanges.LastRoomGivenOn(1).Equal(bench.now.Now()) {
		t.Errorf("the node last gave room at %v; want now, %v", bench.exchanges.LastRoomGivenOn(1), bench.now.Now())
	}
	if cut, err := bench.exchanges.CancelForRoom(t.Context(), 2, 9, settling); err != nil || !cut {
		t.Errorf("a cancel on another node was cut %v (%v); want it, the first node's settling not its own", cut, err)
	}
	bench.now.Advance(settling)
	if cut, err := bench.exchanges.CancelForRoom(t.Context(), 1, 10, settling); err != nil || !cut {
		t.Errorf("a cancel once the node settled was cut %v (%v); want it", cut, err)
	}
	if cancelled := bench.cancelled.all(); len(cancelled) != 3 || !slices.Contains(cancelled, 10) {
		t.Errorf("the jobs cancelled = %v; want the first cut, 9 and 10", cancelled)
	}
}

// A node held back for a played encode behind playback (D324 §5) has given room: a cancel for room
// judged at the same moment, on progress read before the hold, is refused, and nothing is cancelled
// until the node has settled (node-work-design-2026-12-07 phase 4, D250 §6).
func TestCancelForRoom_IsRefusedWhileAHoldThatPausedWorkSettles(t *testing.T) {
	t.Parallel()
	bench := newBumpBench(t)
	answer := bench.assign(1, jobs.KindReadThrough, jobs.PriorityBackground, readThroughOf("/media"))
	if !jobqueue.IsAssigned(answer) {
		t.Fatalf("a read-through on an idle node was answered %v", answer)
	}
	const settling = 30 * time.Second
	now := bench.now.Now()
	if paused := bench.exchanges.HoldBackFor(t.Context(), 1, now.Add(settling)); paused != 1 {
		t.Fatalf("the hold paused %d attempts; want the read-through", paused)
	}
	testutil.Receive(t, bench.sender.sent, "the hold")
	if !bench.exchanges.LastHeldBackOn(1).Equal(now) || !bench.exchanges.LastRoomGivenOn(1).Equal(now) {
		t.Errorf("the node was last held back at %v, gave room at %v; want both now, %v",
			bench.exchanges.LastHeldBackOn(1), bench.exchanges.LastRoomGivenOn(1), now)
	}
	if cut, err := bench.exchanges.CancelForRoom(t.Context(), 1, 1, settling); err != nil || cut {
		t.Errorf("a cancel for room as the hold began was cut %v (%v); want it refused", cut, err)
	}
	if cancelled := bench.cancelled.all(); len(cancelled) != 0 {
		t.Errorf("while the hold settles, the jobs cancelled = %v; want none", cancelled)
	}
	bench.now.Advance(settling)
	if cut, err := bench.exchanges.CancelForRoom(t.Context(), 1, 1, settling); err != nil || !cut {
		t.Errorf("a cancel once the node settled was cut %v (%v); want it", cut, err)
	}
}
