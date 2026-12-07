// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/nodes/nodestest"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue/jobqueuetest"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// unreadableSettings is a database that cannot be read.
type unreadableSettings struct{}

func (unreadableSettings) Duration(context.Context, settings.Key) (time.Duration, error) {
	return 0, errors.New("database is locked")
}

// A loop's wait is its setting, read afresh; when the setting cannot be read, the loop goes on at
// the registry's starting value, not a copy of it.
func TestLengthOrStarting_IsTheSettingOrElseItsStartingValue(t *testing.T) {
	t.Parallel()
	config := settingstest.Seeded(t, storetest.OpenMigrated(t))
	settingstest.Set(t, config, settings.ReadThroughSweepEveryHours, "3")
	logger := slog.New(slog.DiscardHandler)
	if got := lengthOrStarting(t.Context(), config, settings.ReadThroughSweepEveryHours, logger); got != 3*time.Hour {
		t.Errorf("readThroughSweepEveryHours at 3: a wait of %v, want 3h", got)
	}
	for _, check := range []struct {
		key  settings.Key
		want time.Duration
	}{
		{settings.MetadataRefreshCheckEveryHours, 24 * time.Hour},
		{settings.ArtworkServedAtFlushEverySeconds, time.Hour},
	} {
		if got := lengthOrStarting(t.Context(), unreadableSettings{}, check.key, logger); got != check.want {
			t.Errorf("%s unreadable: a wait of %v, want its starting value, %v", check.key, got, check.want)
		}
	}
}

// The jobs no one waits for are looked for at most half the shortest play priority an admin may set
// apart, so a job keeps play priority at most half as long again as its setting says (D234 §3).
func TestDemoteUnwantedEvery_IsAtMostHalfTheShortestPlayPriorityKept(t *testing.T) {
	t.Parallel()
	kept, isDefined := settings.Lookup(settings.PlayPriorityKeptSeconds)
	if !isDefined {
		t.Fatal("playPriorityKeptSeconds is not a setting")
	}
	if shortest := time.Duration(kept.Minimum) * kept.Unit; demoteUnwantedEvery > shortest/2 {
		t.Errorf("demoteUnwantedEvery is %v, against playPriorityKeptSeconds' shortest, %v; want at most "+
			"half of it", demoteUnwantedEvery, shortest)
	}
}

// The job view hears from the exchanges where the node holding a job's work last said it is: here
// its status, which lists the attempt paused (D240 §6).
func TestReportedProgressOf_IsWhereTheNodeHoldingAJobsWorkLastSaidItIs(t *testing.T) {
	t.Parallel()
	cache := storetest.OpenCache(t)
	storetest.HoldJob(t, cache, 7, jobs.KindReadThrough, 0, jobs.AssignTo(time.UnixMilli(1).Add(time.Hour),
		jobqueue.Holder{
			AttemptToken: "attempt-7", NodeID: 1, WorkJSON: `{"type":"readThrough"}`, SentAt: time.UnixMilli(1),
		},
		func(context.Context) {}))
	wantHeldBy(t, cache, 7, "attempt-7")
	exchanges := nodestest.NewExchanges(t, nodes.ExchangeParts{
		Clock: clocktest.NewFake(time.Date(2026, 10, 2, 12, 0, 0, 0, time.UTC)), Cache: cache,
	})
	if err := exchanges.Load(t.Context()); err != nil {
		t.Fatal(err)
	}
	words := reportedProgressOf(exchanges)
	if word, isSaid := words(7); isSaid {
		t.Errorf("before its node spoke of job 7 its word is %q, want none", word)
	}
	exchanges.Reconcile(t.Context(), 1,
		[]nodeproto.HeldAttempt{{JobID: 7, AttemptToken: "attempt-7", State: nodeproto.HeldPaused}}, nil)
	if word, isSaid := words(7); !isSaid || word != "paused" {
		t.Errorf("once its node's status listed job 7 paused, its word is %q (%v), want paused", word, isSaid)
	}
}

// wantHeldBy checks that cache.db holds job id alone, by the attempt token.
func wantHeldBy(t *testing.T, cache *store.Cache, id int64, token string) {
	t.Helper()
	held, err := cache.Read().ListJobHolders(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(held) != 1 || held[0].JobID != id || held[0].AttemptToken != token {
		t.Fatalf("cache.db holds %+v; want job %d held by %s", held, id, token)
	}
}

// toldSender is a node that records what it is told, and has no work sent to it.
type toldSender struct{ told chan nodeproto.Command }

func (sender toldSender) Enqueue(_ int64, command nodeproto.Command) { sender.told <- command }

func (toldSender) Send(context.Context, int64, nodeproto.Command) error { return nil }

func (toldSender) ParkUnlessConnected(context.Context, int64) error { return nil }

func (toldSender) Withdraw(int64, string) bool { return false }

func (toldSender) StartOf(int64) string { return "" }

func (toldSender) Unanswered(_ context.Context, _ int64, err error) error { return err }

func (toldSender) Unpark(context.Context, jobs.Destination) {}

func (toldSender) Resources(context.Context, int64) (nodes.Resources, bool, error) {
	return nodes.Resources{}, false, nil
}

// A play's job no one waits for any more falls to background priority at the next look, and the
// node holding one given to it is told (D234 §3, S87).
func TestDemoteUnwanted_APlaysJobNoOneWaitsForFallsAndItsNodeIsTold(t *testing.T) {
	t.Parallel()
	cache := storetest.OpenCache(t)
	now := clocktest.NewFake(time.Date(2026, 10, 2, 12, 0, 0, 0, time.UTC))
	config := settingstest.Seeded(t, storetest.OpenMigrated(t))
	logger := slog.New(slog.DiscardHandler)
	queue := jobs.NewQueue(jobs.QueueParts{
		Cache: cache, Clock: now, Settings: config, Random: jobqueuetest.Unjittered(), Logger: logger,
	})
	if _, err := queue.Enqueue(t.Context(), jobs.Request{
		Kind: jobs.KindReadThrough, Target: jobs.Target{FileID: 4}, Priority: jobs.PriorityPlayNow, Reason: "test",
	}); err != nil {
		t.Fatal(err)
	}
	runner := queue.NewRunner(jobs.KindReadThrough, func(context.Context, jobs.Job) error {
		return jobs.AssignTo(now.Now().Add(time.Hour), jobqueue.Holder{
			AttemptToken: "attempt", NodeID: 1, WorkJSON: `{"type":"readThrough"}`, SentAt: time.UnixMilli(1),
		}, func(context.Context) {})
	})
	if err := runner.RunDue(t.Context()); err != nil {
		t.Fatal(err)
	}
	listed, err := cache.Read().ListJobs(t.Context(), cachegen.ListJobsParams{MaxRows: 1})
	if err != nil || len(listed) != 1 {
		t.Fatalf("the jobs are %+v (%v), want the one measurement", listed, err)
	}
	job := listed[0].ID
	wantHeldBy(t, cache, job, "attempt") // the runner's assignment, written with its holder
	told := toldSender{told: make(chan nodeproto.Command, 1)}
	exchanges := nodestest.NewExchanges(t, nodes.ExchangeParts{
		Sender: told, Rooms: told, Clock: now, Logger: logger, Cache: cache, Settings: config,
	})
	if err = exchanges.Load(t.Context()); err != nil {
		t.Fatal(err)
	}
	now.Advance(11 * time.Minute)
	tick := make(chan time.Time, 1)
	tick <- now.Now()
	ctx, stop := context.WithCancel(t.Context())
	done := make(chan struct{})
	go func() {
		defer close(done)
		demoteUnwanted(ctx, queue, exchanges, tick, logger)
	}()
	command := testutil.Receive(t, told.told, "the node told")
	stop()
	testutil.Receive(t, done, "the loop's end")
	if command.Type != nodeproto.CommandReprioritize || command.JobID != job ||
		command.Priority != jobs.PriorityShownInterest {
		t.Errorf("the node was told %+v, want job %d at the shown-interest priority", command, job)
	}
	// Someone wanted it, so it stays a rung above the background (D324).
	again, err := cache.Read().ListJobs(t.Context(), cachegen.ListJobsParams{MaxRows: 1})
	if err != nil || len(again) != 1 || again[0].Priority != jobs.PriorityShownInterest {
		t.Errorf("the job is %+v (%v), want it at the shown-interest priority", again, err)
	}
}

// The queue joined to the exchanges counts a job it gives up for losses against the node that lost
// it: System's count, which nothing fed while the two were apart (D640).
func TestJoinQueueToExchanges_AJobGivenUpForLossesIsCountedForItsNode(t *testing.T) {
	t.Parallel()
	cache := storetest.OpenCache(t)
	now := clocktest.NewFake(time.Date(2026, 10, 2, 12, 0, 0, 0, time.UTC))
	config := settingstest.Seeded(t, storetest.OpenMigrated(t))
	logger := slog.New(slog.DiscardHandler)
	queue := jobs.NewQueue(jobs.QueueParts{
		Cache: cache, Clock: now, Settings: config, Random: jobqueuetest.Unjittered(), Logger: logger,
	})
	told := toldSender{told: make(chan nodeproto.Command, 1)}
	exchanges := nodestest.NewExchanges(t, nodes.ExchangeParts{
		Sender: told, Rooms: told, Clock: now, Logger: logger, Cache: cache, Settings: config,
	})
	joinQueueToExchanges(queue, exchanges)
	if _, err := queue.Enqueue(t.Context(), jobs.Request{
		Kind: jobs.KindReadThrough, Target: jobs.Target{FileID: 4}, Priority: jobs.PriorityPlayNow, Reason: "test",
	}); err != nil {
		t.Fatal(err)
	}
	listed, err := cache.Read().ListJobs(t.Context(), cachegen.ListJobsParams{MaxRows: 1})
	if err != nil || len(listed) != 1 {
		t.Fatalf("the jobs are %+v (%v), want the one read-through", listed, err)
	}
	job := listed[0].ID
	assignments := 0
	runner := queue.NewRunner(jobs.KindReadThrough, func(context.Context, jobs.Job) error {
		assignments++
		return jobs.AssignTo(now.Now().Add(time.Hour), jobqueue.Holder{
			AttemptToken: fmt.Sprintf("attempt-%d", assignments), NodeID: 1, WorkJSON: `{"type":"readThrough"}`,
			SentAt: now.Now(),
		}, func(context.Context) {})
	})
	for loss := 1; loss <= jobqueue.LossesInARowGivenUp; loss++ {
		if err := runner.RunDue(t.Context()); err != nil {
			t.Fatal(err)
		}
		if err := exchanges.Load(t.Context()); err != nil {
			t.Fatal(err)
		}
		if count := exchanges.GivenUpForLosses(1); count != 0 {
			t.Fatalf("before loss %d node 1 had %d jobs given up, want none", loss, count)
		}
		lost := func(jobs.Job) error { return jobs.MarkWorkLost(errors.New("the node started again")) }
		if isResolved, err := runner.ResolveBy(t.Context(), job, lost); err != nil || !isResolved {
			t.Fatalf("loss %d of the job was resolved %v (%v), want it taken", loss, isResolved, err)
		}
		now.Advance(10 * time.Minute)
	}
	if count := exchanges.GivenUpForLosses(1); count != 1 {
		t.Errorf("node 1 had %d jobs given up for losses, want the one it lost %d times in a row", count,
			jobqueue.LossesInARowGivenUp)
	}
}
