// SPDX-License-Identifier: AGPL-3.0-or-later

package jobqueue_test

import (
	"context"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue/jobqueuetest"
)

// A job given back for want of a write waits GivenBackDelay, half a minute at its starting value,
// moved by the retry jitter's tenth either way and never further, before it is claimed again: a
// write that fails every time does not run its job in a loop (D540).
func TestResolve_AJobGivenBackWaitsHalfAMinuteJittered(t *testing.T) {
	t.Parallel()
	if jobqueue.GivenBackDelay != 30*time.Second {
		t.Errorf("GivenBackDelay is %v; want 30s", jobqueue.GivenBackDelay)
	}
	for _, jitter := range []struct {
		name   string
		random func() io.Reader
		least  time.Duration
		most   time.Duration
	}{
		{"unjittered", jobqueuetest.Unjittered, 30 * time.Second, 30 * time.Second},
		{"earliest", jobqueuetest.EarliestJitter, 27 * time.Second, 27 * time.Second},
		{"latest", jobqueuetest.LatestJitter, 33*time.Second - time.Millisecond, 33 * time.Second},
	} {
		if waited := givenBackWait(t, jitter.random()); waited < jitter.least || waited > jitter.most {
			t.Errorf("at the %s jitter, a job given back waits %v; want %v to %v",
				jitter.name, waited, jitter.least, jitter.most)
		}
	}
}

// givenBackWait is how long a job whose outcome's record failed for a cause not the storage's waits
// before its next claim, at the given random source.
func givenBackWait(t *testing.T, random io.Reader) time.Duration {
	t.Helper()
	ctx := t.Context()
	storage := &hookedStorage{Memory: &jobqueuetest.Memory[target]{}}
	fakeClock := clocktest.NewFake(time.Date(2026, 9, 30, 12, 0, 0, 0, time.UTC))
	queue := jobqueue.New(storage, fakeClock, jobqueue.Config{
		Policy: fixedPolicy{attemptLimit: attemptLimit, firstRetryDelay: firstRetryDelay},
		Random: random, Logger: slog.New(slog.DiscardHandler),
	})
	if _, err := queue.Enqueue(ctx, jobqueue.Request[target]{Kind: kindMake, Target: "film"}); err != nil {
		t.Fatal(err)
	}
	runner := queue.NewRunner(kindMake, func(context.Context, jobqueue.Job[target]) error {
		return jobqueue.Assign(fakeClock.Now().Add(time.Hour))
	})
	if err := runner.RunDue(ctx); err != nil {
		t.Fatal(err)
	}
	row := storage.Rows()[0]
	failOnce := true
	storage.beforeRecord = func(jobqueue.Outcome) error {
		if failOnce {
			failOnce = false
			return context.Canceled
		}
		return nil
	}
	if _, err := runner.Resolve(ctx, row.ID, nil); err == nil {
		t.Fatal("the resolve whose record failed answered no error")
	}
	row = storage.Rows()[0]
	if row.State != jobqueue.StateQueued {
		t.Fatalf("the job whose record failed is %s; want given back, queued", row.State)
	}
	return row.RunnableAt.Sub(fakeClock.Now())
}
