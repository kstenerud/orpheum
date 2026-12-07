// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes_test

import (
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// An attempt the core told its node to stop, which the node still lists, is its cancel on its way
// until the stopping grace has passed, and from then a broken invariant, the node told again.
func TestReconcile_AStoppedAttemptItsNodeStillListsIsABrokenInvariantFromTheGrace(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(make(answers, 1), make(chan nodes.Attempt, 1)))
	sent := bench.assign(t)
	bench.exchanges.Cancelled(t.Context(), 7)
	bench.wantToldToStop(t, sent)
	stillListed := []nodeproto.HeldAttempt{{JobID: 7, AttemptToken: sent.AttemptToken, State: nodeproto.HeldRunning}}
	bench.now.Advance(2*time.Minute - time.Second)
	bench.exchanges.Reconcile(t.Context(), 1, stillListed, nil)
	if count := bench.exchanges.BrokenInvariants(1); count != 0 {
		t.Errorf("%d broken invariants a second before the grace; want none, the cancel on its way", count)
	}
	bench.now.Advance(time.Second)
	bench.exchanges.Reconcile(t.Context(), 1, stillListed, nil)
	if count := bench.exchanges.BrokenInvariants(1); count != 1 {
		t.Errorf("%d broken invariants at the grace; want 1", count)
	}
	bench.wantToldToStop(t, sent)
}

// An attempt its node says nothing of is settled at the silence limit, and not a second before.
func TestWatch_AnAttemptIsSettledAtTheSilenceLimitAndNotBefore(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved := make(answers, 1)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	bench.assign(t)
	tick := make(chan time.Time)
	go bench.exchanges.Watch(t.Context(), tick)
	bench.now.Advance(time.Minute - time.Second)
	tick <- time.Time{}
	tick <- time.Time{} // the first tick's settling is done once the second is taken
	select {
	case answer := <-resolved:
		t.Fatalf("job 7 was settled with %v a second before the silence limit", answer)
	default:
	}
	bench.now.Advance(time.Second)
	tick <- time.Time{}
	if answer := testutil.Receive(t, resolved, "job 7's answer at the silence limit"); answer == nil {
		t.Error("job 7, silent to the limit, was resolved done; want it unanswered")
	}
}
