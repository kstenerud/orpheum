// SPDX-License-Identifier: AGPL-3.0-or-later

package jobs

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
)

// Work its node lost costs no attempt, losses are counted in a row on the job's row until any other
// end of an attempt, and the fifth in a row fails the job, however few of its attempts it spent (D640).
func TestRunDue_WorkLostCostsNoAttemptAndTheFifthLossInARowFailsTheJob(t *testing.T) {
	t.Parallel()
	jobs := newFixture(t)
	jobs.enqueue(t, 1, 0)
	lost := func() error { return MarkWorkLost(errors.New("the node started again")) }
	answers := []error{lost(), lost(), errors.New("the provider answered 500"), lost(), lost(), lost(), lost(), lost()}
	var attempts []int64
	runner := jobs.queue.NewRunner(KindFetchMetadata, func(_ context.Context, job Job) error {
		attempts = append(attempts, job.AttemptNumber)
		answer := answers[0]
		answers = answers[1:]
		return answer
	})
	// The first loss of a run is tried again at once, so the pass that meets it runs two attempts.
	var losses []int64
	for len(answers) > 0 {
		if err := runner.RunDue(t.Context()); err != nil {
			t.Fatal(err)
		}
		losses = append(losses, jobs.job(t, 1).LossesInARow)
		jobs.clock.Advance(25 * time.Hour)
	}
	if want := []int64{1, 1, 1, 2, 2, 2, 2, 2}; !slices.Equal(attempts, want) {
		t.Errorf("the attempts were numbered %v, want %v: a loss costs none", attempts, want)
	}
	if want := []int64{2, 0, 2, 3, 4, 5}; !slices.Equal(losses, want) {
		t.Errorf("losses in a row after each pass were %v, want %v", losses, want)
	}
	if job := jobs.job(t, 1); job.State != "failed" || job.LastFailure == nil ||
		!strings.Contains(*job.LastFailure, "lost its work 5 times in a row") {
		t.Errorf("the job ended %+v, want failed, saying its node lost its work 5 times in a row", job)
	}
}

// A job back in the queue shows no progress: how far the attempt it lost was says nothing of the one
// to come, and the jobs view showed a queued job part done (seen on staging, 2026-12-07).
func TestRunDue_AJobBackInTheQueueForgetsHowFarItsLastAttemptWas(t *testing.T) {
	t.Parallel()
	jobs := newFixture(t)
	jobs.enqueue(t, 1, 0)
	runner := jobs.queue.NewRunner(KindFetchMetadata, func(ctx context.Context, job Job) error {
		if err := jobs.queue.SetProgress(ctx, job.ID, 0.75); err != nil {
			t.Error(err)
		}
		return errors.New("the provider answered 500")
	})
	if err := runner.RunDue(t.Context()); err != nil {
		t.Fatal(err)
	}
	if view := jobs.view(t, jobs.job(t, 1).ID); view.State != "queued" || view.ProgressFraction != nil {
		t.Errorf("after a failed attempt three quarters done the job is %s and shows %v done; want queued "+
			"and nothing", view.State, view.ProgressFraction)
	}
}
