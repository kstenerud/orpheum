// SPDX-License-Identifier: AGPL-3.0-or-later

package jobqueue_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue/jobqueuetest"
)

// errRestarted is a node's word that it started again, losing the work it was given.
var errRestarted = errors.New("the node started again")

// loseAgain gives a's job to its node again once its back-off has run, and has the node lose it.
func (fixed fixture) loseAgain(t *testing.T, runner *jobqueue.Runner[target]) jobqueue.Row[target] {
	t.Helper()
	fixed.clock.Advance(25 * time.Hour)
	fixed.runDue(t, runner)
	assigned := fixed.row(t, "a")
	if assigned.State != jobqueue.StateAssigned {
		t.Fatalf("a after its back-off: %+v, want it given to its node again", assigned)
	}
	fixed.resolve(t, runner, assigned.ID, jobqueue.WorkLost(errRestarted))
	return fixed.row(t, "a")
}

// Five losses in a row give a job up: the owner's choice (D640), pinned so a change is the owner's.
func TestLossesInARowGivenUp_IsFive(t *testing.T) {
	t.Parallel()
	if jobqueue.LossesInARowGivenUp != 5 {
		t.Errorf("LossesInARowGivenUp = %d, want 5 (D640)", jobqueue.LossesInARowGivenUp)
	}
}

// Work its machine lost costs a job no attempt and is no tool's failure: it is tried again after the
// first retry delay, doubled for each loss in a row, saying the loss (D640).
func TestResolve_WorkLostCostsNoAttemptAndIsRetriedAfterADelayDoubledForEachLossInARow(t *testing.T) {
	t.Parallel()
	jobs := newFixture(t, jobqueuetest.Unjittered(), nil)
	jobs.enqueue(t, jobqueue.Request[target]{Kind: kindFetch, Target: "a"})
	var ran []target
	runner := assigningRunner(jobs, &ran)
	jobs.runDue(t, runner)
	now := jobs.clock.Now()
	loss := jobqueue.WorkLost(errRestarted)
	if !errors.Is(loss, errRestarted) || !jobqueue.IsWorkLost(loss) {
		t.Fatal("WorkLost does not keep its error, or is not known as a loss")
	}
	jobs.resolve(t, runner, jobs.row(t, "a").ID, jobqueue.WorkLost(errRestarted))
	lost := jobs.row(t, "a")
	if lost.State != jobqueue.StateQueued || lost.AttemptCount != 0 || lost.LossesInARow != 1 ||
		lost.LastAttemptToolFailed || lost.LastFailure != errRestarted.Error() ||
		!lost.RunnableAt.Equal(now.Add(firstRetryDelay)) {
		t.Errorf("after its node lost its work: %+v, want queued after %s, no attempt spent, one loss in a row, "+
			"no tool's failure, saying the loss", lost, firstRetryDelay)
	}
	wait := firstRetryDelay
	for losses := int64(2); losses < jobqueue.LossesInARowGivenUp; losses++ {
		wait *= 2
		lostAgain := jobs.loseAgain(t, runner)
		if lostAgain.State != jobqueue.StateQueued || lostAgain.AttemptCount != 0 || lostAgain.LossesInARow != losses ||
			!lostAgain.RunnableAt.Equal(jobs.clock.Now().Add(wait)) {
			t.Errorf("after loss %d in a row: %+v, want queued after %s with no attempt spent", losses, lostAgain, wait)
		}
	}
}

// Losses in a row are counted until any other end of an attempt that ran: the job's own failure, or
// its being done, sets them back to none; a park, which ran no attempt, keeps them (D640).
func TestResolve_AnotherEndOfAnAttemptEndsTheLossesInARowAndAParkKeepsThem(t *testing.T) {
	t.Parallel()
	jobs := newFixture(t, jobqueuetest.Unjittered(), nil)
	jobs.enqueue(t, jobqueue.Request[target]{Kind: kindFetch, Target: "a"})
	var ran []target
	runner := assigningRunner(jobs, &ran)
	jobs.runDue(t, runner)
	jobs.resolve(t, runner, jobs.row(t, "a").ID, jobqueue.WorkLost(errRestarted))
	jobs.loseAgain(t, runner)
	jobs.clock.Advance(25 * time.Hour)
	jobs.runDue(t, runner)
	parking := jobqueue.Parking{Destination: "node:1", Reason: "not connected", AwaitsSignal: true}
	jobs.resolve(t, runner, jobs.row(t, "a").ID, jobqueue.Park(parking, errors.New("gone")))
	if parked := jobs.row(t, "a"); parked.LossesInARow != 2 {
		t.Errorf("after a park: %d losses in a row, want the 2 kept", parked.LossesInARow)
	}
	jobs.clock.Advance(25 * time.Hour)
	jobs.queue.Unpark(t.Context(), "node:1")
	jobs.runDue(t, runner)
	jobs.resolve(t, runner, jobs.row(t, "a").ID, errors.New("FFmpeg failed"))
	if failed := jobs.row(t, "a"); failed.State != jobqueue.StateQueued || failed.LossesInARow != 0 ||
		failed.AttemptCount != 1 {
		t.Errorf("after its own failure: %+v, want queued, no losses in a row, its attempt spent", failed)
	}
	jobs.loseAgain(t, runner)
	jobs.clock.Advance(25 * time.Hour)
	jobs.runDue(t, runner)
	jobs.resolve(t, runner, jobs.row(t, "a").ID, nil)
	if done := jobs.row(t, "a"); done.State != jobqueue.StateDone || done.LossesInARow != 0 {
		t.Errorf("after it was done: %+v, want done with no losses in a row", done)
	}
}

// The fifth loss in a row fails the job as its own failure alone: no attempt spent, never its item's
// failure, told as a failure not known and to the queue's OnLossesGivenUp hook (D640).
func TestResolve_TheFifthLossInARowFailsTheJobAsItsOwnAndNotItsItems(t *testing.T) {
	t.Parallel()
	jobs := newFixture(t, jobqueuetest.Unjittered(), nil)
	told := &toldFailures{failed: map[target]string{}}
	jobs.queue.TellUnknownFailures(told)
	var givenUp []int64
	jobs.queue.OnLossesGivenUp(func(_ context.Context, id int64) { givenUp = append(givenUp, id) })
	jobs.enqueue(t, jobqueue.Request[target]{Kind: kindFetch, Target: "a"})
	var recorded []string
	keep := func(_ context.Context, _ jobqueue.Job[target], failure string) error {
		recorded = append(recorded, failure)
		return nil
	}
	var ran []target
	runner := assigningRunner(jobs, &ran).WithFailureRecorder(keep)
	jobs.runDue(t, runner)
	id := jobs.row(t, "a").ID
	jobs.resolve(t, runner, id, jobqueue.WorkLost(errRestarted))
	for range jobqueue.LossesInARowGivenUp - 2 {
		if lost := jobs.loseAgain(t, runner); lost.State != jobqueue.StateQueued {
			t.Fatalf("before its fifth loss in a row: %+v, want it queued again", lost)
		}
	}
	failed := jobs.loseAgain(t, runner)
	if failed.State != jobqueue.StateFailed || failed.AttemptCount != 0 ||
		!strings.Contains(failed.LastFailure, "lost its work 5 times in a row") {
		t.Errorf("after its fifth loss in a row: %+v, want failed with no attempt spent, saying 5 in a row", failed)
	}
	if len(recorded) != 0 {
		t.Errorf("its item's failure was recorded: %q; want the job's own failure alone", recorded)
	}
	if !strings.Contains(told.failed["a"], "5 times in a row") {
		t.Errorf("told as a failure not known: %q, want the five losses said", told.failed["a"])
	}
	if len(givenUp) != 1 || givenUp[0] != id {
		t.Errorf("the losses-given-up hook was told %v; want job %d once", givenUp, id)
	}
}
