// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes_test

import (
	"errors"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// An attempt the core told its node to stop, which the node still lists, is its cancel on its way
// for one lease (thirty seconds at nodeSilentAfterSeconds' starting value), where it was a stopping
// grace of two minutes, and from then a broken invariant, the node told again.
func TestReconcile_AStoppedAttemptItsNodeStillListsIsABrokenInvariantFromTheGrace(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(make(answers, 1), make(chan nodes.Attempt, 1)))
	sent := bench.assign(t)
	bench.exchanges.Cancelled(t.Context(), 7)
	bench.wantToldToStop(t, sent)
	stillListed := []nodeproto.HeldAttempt{{JobID: 7, AttemptToken: sent.AttemptToken, State: nodeproto.HeldRunning}}
	bench.now.Advance(30*time.Second - time.Second)
	bench.exchanges.Reconcile(t.Context(), 1, stillListed, nil)
	if count := bench.exchanges.BrokenInvariants(1); count != 0 {
		t.Errorf("%d broken invariants a second before the lease; want none, the cancel on its way", count)
	}
	bench.now.Advance(time.Second)
	bench.exchanges.Reconcile(t.Context(), 1, stillListed, nil)
	if count := bench.exchanges.BrokenInvariants(1); count != 1 {
		t.Errorf("%d broken invariants at the lease; want 1", count)
	}
	bench.wantToldToStop(t, sent)
}

// An attempt its node says nothing of is settled when its lease lapses (thirty seconds at
// nodeSilentAfterSeconds' starting value), where it was the exchanges' silence limit (MaxSilence,
// five minutes as assembled), and not a second before: lost, its node connected (B3 of
// node-work-design-2026-12-07).
func TestWatch_AnAttemptIsSettledWhenItsLeaseLapsesAndNotBefore(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved := make(answers, 1)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	bench.assign(t)
	tick := make(chan time.Time)
	go bench.exchanges.Watch(t.Context(), tick)
	bench.now.Advance(30*time.Second - time.Second)
	bench.exchanges.Reconcile(t.Context(), 1, nil, nil) // the node's status, which does not list job 7
	tick <- time.Time{}
	tick <- time.Time{} // the first tick's settling is done once the second is taken
	select {
	case answer := <-resolved:
		t.Fatalf("job 7 was settled with %v a second before its lease lapsed", answer)
	default:
	}
	bench.now.Advance(time.Second)
	tick <- time.Time{}
	if answer := testutil.Receive(t, resolved, "job 7's answer as its lease lapsed"); !errors.Is(answer,
		nodes.ErrWorkLost) {
		t.Errorf("job 7, its lease lapsed, its node connected, was resolved with %v; want it lost", answer)
	}
}

// An attempt whose lease lapsed on a node that has given no status since it last listed it is not
// lost: the node is going away, and is judged when it is away, which parks the job, or when it gives
// a status. Staging, 2026-12-07: a node stopped with work waiting was heard a last time, a poll, two
// seconds after its last status, so the work's lease lapsed two seconds before the node was silent,
// and the work was counted lost by a connected node, a broken invariant that was none.
func TestWatch_AnAttemptItsNodeGaveNoStatusSinceIsNotLostWhenItsLeaseLapses(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved := make(answers, 1)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	sent := bench.assign(t)
	listed := []nodeproto.HeldAttempt{{JobID: 7, AttemptToken: sent.AttemptToken, State: nodeproto.HeldWaiting}}
	bench.exchanges.Reconcile(t.Context(), 1, listed, nil)
	tick := make(chan time.Time)
	go bench.exchanges.Watch(t.Context(), tick)
	bench.now.Advance(30 * time.Second)
	tick <- time.Time{}
	tick <- time.Time{} // the first tick's settling is done once the second is taken
	select {
	case answer := <-resolved:
		t.Fatalf("job 7 was settled with %v as its lease lapsed, its node having given no status since", answer)
	default:
	}
	if count := bench.exchanges.BrokenInvariants(1); count != 0 {
		t.Errorf("%d broken invariants; want none: the node has not said it does not hold job 7", count)
	}
	bench.exchanges.Reconcile(t.Context(), 1, nil, nil)
	tick <- time.Time{}
	if answer := testutil.Receive(t, resolved, "job 7's answer after a status without it"); !errors.Is(answer,
		nodes.ErrWorkLost) {
		t.Errorf("job 7, its lease lapsed and its node's next status not listing it, was resolved with %v; "+
			"want it lost", answer)
	}
}

// A node's status and its result travel apart, so a status read while the work ran can arrive after
// the result settled it, still listing it running: that is the status's age, not work no job wants,
// for one lease, and only from then a broken invariant (production, 2026-12-31: a finished run of
// chunks counted as one, 21 ms after its result).
func TestReconcile_AStatusReadBeforeItsWorkEndedArrivingAfterItsResultBreaksNothing(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved := make(answers, 1)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	sent := bench.assign(t)
	err := bench.exchanges.Deliver(t.Context(), 1, nodeproto.Result{
		JobID: 7, AttemptToken: sent.AttemptToken, Work: &sent.Work, WorkSeal: sent.WorkSeal,
		MakeChunks: &nodeproto.MakeChunksReport{State: nodeproto.RunDone},
	})
	if err != nil {
		t.Fatalf("node 1's result was refused: %v", err)
	}
	if answer := testutil.Receive(t, resolved, "job 7's answer"); answer != nil {
		t.Fatalf("job 7 was resolved with %v, want its result", answer)
	}
	stale := []nodeproto.HeldAttempt{{JobID: 7, AttemptToken: sent.AttemptToken, State: nodeproto.HeldRunning}}
	bench.exchanges.Reconcile(t.Context(), 1, stale, nil)
	if count := bench.exchanges.BrokenInvariants(1); count != 0 {
		t.Errorf("%d broken invariants from a status older than the result; want none", count)
	}
	bench.wantNothingSent(t, "a settled attempt a stale status lists is not told to stop")
	bench.now.Advance(30 * time.Second)
	bench.exchanges.Reconcile(t.Context(), 1, stale, nil)
	if count := bench.exchanges.BrokenInvariants(1); count != 1 {
		t.Errorf("%d broken invariants with the settled attempt still listed a lease on; want 1", count)
	}
}
