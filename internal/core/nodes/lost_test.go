// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes_test

import (
	"context"
	"errors"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// Work a node that started again lost is a loss, costing no attempt, its error kept; any other lost
// work too; a stall is still a stall and another error as it is (D640).
func TestUnansweredOutcome_WorkARestartedNodeLostIsALossThatCostsNoAttempt(t *testing.T) {
	t.Parallel()
	job := jobs.Job{ID: 7, Kind: jobs.KindMakeChunks}
	for _, lost := range []error{nodes.ErrNodeRestarted, nodes.ErrWorkLost} {
		answer := nodes.UnansweredOutcome(job, lost, nil)
		if !jobqueue.IsWorkLost(answer) || !errors.Is(answer, lost) {
			t.Errorf("UnansweredOutcome(%v) = %v, want it a loss keeping its error", lost, answer)
		}
	}
	if answer := nodes.UnansweredOutcome(job, nodes.ErrNotMoving, nil); jobqueue.IsWorkLost(answer) {
		t.Errorf("UnansweredOutcome(ErrNotMoving) = %v, want a stall, not a loss", answer)
	}
	other := errors.New("the node said no")
	if answer := nodes.UnansweredOutcome(job, other, nil); !errors.Is(answer, other) || jobqueue.IsWorkLost(answer) {
		t.Errorf("UnansweredOutcome(another error) = %v, want it as it is", answer)
	}
}

// givingUp is an assignee's runner that, as the queue does on a fifth loss in a row, tells the
// exchanges' hook the job was given up while it settles the job, then hands the test the answer.
type givingUp struct {
	exchanges *nodes.Exchanges
	resolved  answers
}

func (runner givingUp) ResolveBy(ctx context.Context, id int64, decide func(jobs.Job) error) (bool, error) {
	answer := decide(jobs.Job{ID: id, Kind: jobs.KindMakeChunks})
	if jobqueue.IsWorkLost(answer) {
		runner.exchanges.LossesGivenUp(ctx, id)
	}
	runner.resolved <- answer
	return true, nil
}

// A job the queue gives up for losses in a row is counted for the node that lost it, while its
// attempt is still held, and for no other (D640).
func TestExchanges_AJobGivenUpForLossesIsCountedForTheNodeThatLostIt(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved := make(answers, 1)
	assignee := assignedRun(resolved, nil)
	assignee.Runner = givingUp{exchanges: bench.exchanges, resolved: resolved}
	assignee.Unanswered = func(_ context.Context, job jobs.Job, _ nodes.Attempt, err error) error {
		return nodes.UnansweredOutcome(job, err, nil)
	}
	bench.exchanges.Handle(jobs.KindMakeChunks, assignee)
	if count := bench.exchanges.GivenUpForLosses(1); count != 0 {
		t.Fatalf("before any loss node 1 had %d jobs given up, want none", count)
	}
	bench.assign(t)
	bench.exchanges.Interrupt(t.Context(), 1, "started again")
	if answer := testutil.Receive(t, resolved, "job 7's answer"); !jobqueue.IsWorkLost(answer) {
		t.Fatalf("a node that started again resolved job 7 with %v, want a loss", answer)
	}
	if count := bench.exchanges.GivenUpForLosses(1); count != 1 {
		t.Errorf("node 1 had %d jobs given up for losses, want the one it lost", count)
	}
	if count := bench.exchanges.GivenUpForLosses(2); count != 0 {
		t.Errorf("node 2 had %d jobs given up for losses, want none: it lost nothing", count)
	}
}
