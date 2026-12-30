// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes_test

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/nodes/nodestest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// answers is an assignee's runner that hands the test each answer a job is resolved with.
type answers chan error

func (resolved answers) ResolveBy(_ context.Context, id int64, decide func(jobs.Job) error) (bool, error) {
	resolved <- decide(jobs.Job{ID: id, Kind: jobs.KindMakeChunks})
	return true, nil
}

// assignedRun is an assignee of runs of chunks whose answers name what decided them, and whose
// progress refuses a run said to go back.
func assignedRun(resolved answers, cancelled chan<- nodes.Attempt) nodes.Assignee {
	return nodes.Assignee{
		Runner: resolved,
		Answer: func(_ context.Context, _ jobs.Job, _ nodes.Attempt, result nodeproto.Result) error {
			if result.MakeChunks.State == nodeproto.RunDone {
				return nil
			}
			return errors.New("the node said " + string(result.MakeChunks.State))
		},
		Unanswered: func(_ context.Context, _ jobs.Job, _ nodes.Attempt, err error) error { return err },
		Progress: func(_ context.Context, _ nodes.Attempt, progress nodeproto.Progress) error {
			if progress.ChunksMadeThrough != nil && *progress.ChunksMadeThrough < 0 {
				return errors.New("a run cannot go back")
			}
			return nil
		},
		Cancelled: func(_ context.Context, attempt nodes.Attempt) error {
			cancelled <- attempt
			return nil
		},
	}
}

// assign gives job 7's run of chunks to node 1, and returns the command the node was sent.
func (bench exchangeBench) assign(t *testing.T) nodeproto.Command {
	t.Helper()
	command, answer := bench.assignJob(t, 7)
	if !jobqueue.IsAssigned(answer) {
		t.Fatalf("job 7 was answered %v, want it assigned", answer)
	}
	return command
}

// assignHeld gives job id's run of chunks to node 1, recorded in cache.db with who holds it as the
// queue's runner records it, and returns the command the node was sent.
func (bench exchangeBench) assignHeld(t *testing.T, id int64) nodeproto.Command {
	t.Helper()
	command, answer := bench.assignJob(t, id)
	storetest.HoldJob(t, bench.cache, id, jobs.KindMakeChunks, 0, answer)
	return command
}

// assignJob gives job id's run of chunks to node 1, and returns the command the node was sent and
// the answer the job's runner was given.
func (bench exchangeBench) assignJob(t *testing.T, id int64) (nodeproto.Command, error) {
	t.Helper()
	err := bench.exchanges.Assign(t.Context(), 1, jobs.Job{ID: id, Kind: jobs.KindMakeChunks}, runCommand)
	if !jobqueue.IsAssigned(err) {
		t.Fatalf("Assign answered %v, want the job assigned", err)
	}
	if len(bench.sender.sent) != 0 {
		t.Fatal("the node was sent the work before its job was recorded assigned")
	}
	jobqueue.HandOver(t.Context(), err) // as the runner does, once it recorded the job assigned
	return testutil.Receive(t, bench.sender.sent, "the run's command"), err
}

// A job given to a node is assigned, who holds its attempt given to the runner to keep in cache.db
// with the job's assignment, before the command is sent; the node's word on how it ended resolves
// it, with its kind's answer, and the attempt is forgotten: a second word on it resolves nothing
// (D234 §7).
func TestAssign_AJobGivenToANodeIsResolvedByItsWordAndForgotten(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved := make(answers, 2)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	sent, assigned := bench.assignJob(t, 7)
	if holder, isHeld := jobqueue.HolderOf(assigned); !isHeld || holder.AttemptToken != sent.AttemptToken ||
		holder.NodeID != 1 || holder.NodeStartID != "first start" {
		t.Fatalf("the runner was given the holder %+v (%v); want job 7's attempt on node 1's first start", holder,
			isHeld)
	}
	failed := nodeproto.Result{JobID: 7, AttemptToken: sent.AttemptToken, MakeChunks: &nodeproto.MakeChunksReport{
		State: nodeproto.RunFailed,
	}}
	deliver(t, bench.exchanges, 1, failed)
	answer := testutil.Receive(t, resolved, "job 7's answer")
	if answer == nil || answer.Error() != "the node said failed" {
		t.Errorf("job 7 was resolved with %v, want its kind's answer to the node's word", answer)
	}
	deliver(t, bench.exchanges, 1, failed)
	if isResolved, again := receivedAlready(resolved); isResolved {
		t.Errorf("job 7, once resolved, was resolved again with %v; want its attempt forgotten", again)
	}
}

// receivedAlready is whether resolved holds an answer now, without waiting, and the answer.
func receivedAlready(resolved answers) (bool, error) {
	select {
	case answer := <-resolved:
		return true, answer
	default:
		return false, nil
	}
}

// A node whose own code failed running a job says so: the attempt fails like any other, tried
// An attempt is kept, its lease running, before its command is queued, so a status that comes before
// then, its job's assignment still being recorded, does not judge it lost: only its lease lapsing does.
func TestAssign_AnAttemptIsNotJudgedByAStatusBeforeItsCommandIsQueued(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved := make(answers, 1)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	answer := bench.exchanges.Assign(t.Context(), 1, jobs.Job{ID: 7, Kind: jobs.KindMakeChunks}, runCommand)
	if !jobqueue.IsAssigned(answer) {
		t.Fatalf("Assign answered %v, want the job assigned", answer)
	}
	bench.exchanges.Reconcile(t.Context(), 1, nil, nil)
	if isResolved, settled := receivedAlready(resolved); isResolved {
		t.Errorf("job 7, its command not queued yet, was resolved with %v by a status; want it kept", settled)
	}
	if count := bench.exchanges.BrokenInvariants(1); count != 0 {
		t.Errorf("%d broken invariants for an attempt whose command is not queued yet; want none", count)
	}
}

// again and never kept as the file's, and its kind's answer is not asked (the owner, 2026-10-05).
func TestAssign_ANodesCrashOnAJobIsAnAttemptsFailureAndNotItsKinds(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved := make(answers, 1)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	sent := bench.assign(t)
	deliver(t, bench.exchanges, 1, nodeproto.Result{
		JobID: 7, AttemptToken: sent.AttemptToken, Crashed: "runtime error: index out of range [3] with length 2",
	})
	answer := testutil.Receive(t, resolved, "job 7's answer")
	if answer == nil || !strings.Contains(answer.Error(), "own code failed") ||
		!strings.Contains(answer.Error(), "index out of range") {
		t.Errorf("job 7 was resolved with %v; want an attempt's failure naming the crash", answer)
	}
	if _, isParked := jobqueue.ParkingOf(answer); isParked {
		t.Errorf("job 7 was parked by %v; want it failed and tried again", answer)
	}
}

// The attempts given to nodes outlive a core restart: loaded again, the node's word resolves its job
// as it would have before (S82).
func TestLoad_AnAttemptKeptThroughARestartIsResolvedByItsNodesWord(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	sent := bench.assignHeld(t, 7)
	restarted := nodestest.NewExchanges(t, nodes.ExchangeParts{
		Sender: bench.sender, Rooms: bench.sender, Clock: bench.now, Cache: bench.cache,
	})
	if err := restarted.Load(t.Context()); err != nil {
		t.Fatal(err)
	}
	resolved := make(answers, 1)
	restarted.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	deliver(t, restarted, 1, nodeproto.Result{
		JobID: 7, AttemptToken: sent.AttemptToken,
		MakeChunks: &nodeproto.MakeChunksReport{State: nodeproto.RunDone},
	})
	if answer := testutil.Receive(t, resolved, "job 7's answer"); answer != nil {
		t.Errorf("job 7, after a restart, was resolved with %v, want done", answer)
	}
}

// An attempt kept through a core restart keeps the start of the node it was given to: a hello from
// that start interrupts nothing, and a status of that start not holding it is lost, a broken
// invariant, as it would have been before the restart (D234 §4, §6); a hello from another start
// interrupts it, the node having started again, and is no broken invariant (D238 §3).
func TestLoad_AnAttemptKeptThroughARestartKeepsTheStartOfItsNode(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	bench.assignHeld(t, 7)
	second := bench.assignHeld(t, 8)
	if kept, err := bench.cache.Read().ListJobHolders(t.Context()); err != nil || len(kept) != 2 ||
		kept[0].NodeStartID != "first start" || kept[1].NodeStartID != "first start" {
		t.Fatalf("cache.db keeps %+v, %v; want each attempt with its node's start", kept, err)
	}
	restarted := nodestest.NewExchanges(t, nodes.ExchangeParts{
		Sender: bench.sender, Rooms: bench.sender, Clock: bench.now, Cache: bench.cache,
	})
	if err := restarted.Load(t.Context()); err != nil {
		t.Fatal(err)
	}
	resolved := make(answers, 2)
	restarted.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	restarted.Interrupt(t.Context(), 1, "first start")
	select {
	case answer := <-resolved:
		t.Fatalf("a hello from the start the work was given to resolved it with %v; want it held", answer)
	default:
	}
	held := []nodeproto.HeldAttempt{{JobID: 8, AttemptToken: second.AttemptToken, State: nodeproto.HeldRunning}}
	restarted.Reconcile(t.Context(), 1, held, nil)
	tick := make(chan time.Time)
	go restarted.Watch(t.Context(), tick)
	bench.now.Advance(30 * time.Second) // one lease from the restart, which heard of each attempt kept
	restarted.Reconcile(t.Context(), 1, held, nil)
	tick <- time.Time{}
	if lost := testutil.Receive(t, resolved, "the lost attempt's answer"); !errors.Is(lost, nodes.ErrWorkLost) ||
		errors.Is(lost, nodes.ErrNodeRestarted) {
		t.Errorf("an attempt its node's same start does not hold was resolved with %v; want it lost", lost)
	}
	if count := restarted.BrokenInvariants(1); count != 1 {
		t.Errorf("%d broken invariants, want 1: the attempt its node's same start lost", count)
	}
	restarted.Interrupt(t.Context(), 1, "second start")
	answer := testutil.Receive(t, resolved, "the held attempt's answer")
	if !errors.Is(answer, nodes.ErrNodeRestarted) {
		t.Errorf("an attempt given to the node's last start was resolved with %v, want ErrNodeRestarted", answer)
	}
	if count := restarted.BrokenInvariants(1); count != 1 {
		t.Errorf("%d broken invariants after the node started again, want still 1: a restart is not one", count)
	}
}

// A kept attempt whose work no longer reads as this core's, a field whose type an upgrade changed, is forgotten,
// and the core starts all the same with the others: one such row stopped every start until cache.db's
// attempts were cleared (the queue audit, 2026-11-23). Its job fails when its time runs out, and its
// holder goes with the job's assignment.
func TestLoad_AnAttemptWhoseWorkNoLongerReadsIsForgottenAndTheRestAreLoaded(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	kept := bench.assignHeld(t, 7)
	ctx := t.Context()
	storetest.HoldJob(t, bench.cache, 8, jobs.KindMakeChunks, 0, jobqueue.AssignTo(bench.now.Now(), jobqueue.Holder{
		AttemptToken: "0123456789abcdef0123456789abcdef", NodeID: 1, NodeStartID: "first start",
		WorkJSON: `{"type":"makeChunks","makeChunks":"an object before an upgrade"}`, SentAt: bench.now.Now(),
	}, func(context.Context) {}))
	restarted := nodestest.NewExchanges(t, nodes.ExchangeParts{
		Sender: bench.sender, Rooms: bench.sender, Clock: bench.now, Cache: bench.cache,
	})
	if err := restarted.Load(ctx); err != nil {
		t.Fatalf("Load = %v; want the core to start, the unreadable attempt forgotten", err)
	}
	if rows, err := bench.cache.Read().ListJobHolders(ctx); err != nil || len(rows) != 2 ||
		rows[0].AttemptToken != kept.AttemptToken {
		t.Errorf("cache.db keeps %+v, %v; want both jobs' holders, job 8's until its time runs out", rows, err)
	}
	resolved := make(answers, 1)
	restarted.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	deliver(t, restarted, 1, nodeproto.Result{
		JobID: 7, AttemptToken: kept.AttemptToken, MakeChunks: &nodeproto.MakeChunksReport{State: nodeproto.RunDone},
	})
	if answer := testutil.Receive(t, resolved, "job 7's answer"); answer != nil {
		t.Errorf("the readable attempt, loaded beside the unreadable one, was resolved with %v, want done", answer)
	}
}

// An attempt whose kind no assignee resolves, a kind this core no longer runs, is forgotten once the
// assignees are named, and its node told to stop: kept, it was never resolved, and filled its node's
// window for good (the queue audit, 2026-11-23). Its holder in cache.db goes with its job's
// assignment, when the job's time runs out, or with a discard of cache.db.
func TestWatch_AnAttemptWhoseKindNoAssigneeResolvesIsForgottenAndItsNodeToldToStop(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	ctx := t.Context()
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(make(answers, 1), nil))
	err := bench.exchanges.Assign(ctx, 1, jobs.Job{ID: 7, Kind: jobs.Kind("retired_in_an_upgrade")}, runCommand)
	storetest.HoldJob(t, bench.cache, 7, "retired_in_an_upgrade", 0, err)
	jobqueue.HandOver(ctx, err)
	sent := testutil.Receive(t, bench.sender.sent, "the work's command")
	tick := make(chan time.Time)
	go bench.exchanges.Watch(ctx, tick)
	tick <- time.Time{}
	bench.wantToldToStop(t, sent)
	tick <- time.Time{} // taken once the first tick's work is done
	if rows, err := bench.cache.Read().ListJobHolders(ctx); err != nil || len(rows) != 1 {
		t.Errorf("cache.db keeps %+v, %v; want the job's holder kept until its assignment ends", rows, err)
	}
	if !strings.Contains(bench.logged.String(), `"level":"WARN"`) {
		t.Errorf("logged %s; want a warning naming the attempt forgotten", bench.logged)
	}
}

// A node's word on an attempt whose kind no runner resolves yet is not taken: it is sent again.
func TestDeliver_AResultBeforeItsKindIsResolvedIsNotTaken(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	sent := bench.assign(t)
	err := bench.exchanges.Deliver(t.Context(), 1, nodeproto.Result{
		JobID: 7, AttemptToken: sent.AttemptToken, Work: &sent.Work, WorkSeal: sent.WorkSeal,
		MakeChunks: &nodeproto.MakeChunksReport{State: nodeproto.RunDone},
	})
	if !errors.Is(err, nodes.ErrNotResolvedYet) {
		t.Errorf("a result before its kind resolves: %v, want ErrNotResolvedYet", err)
	}
}

// An assigned job its node says nothing of for its lease is unanswered, lost, its node connected, and
// the node told to stop; its progress keeps it heard of; progress its kind refuses ends it, the node told to stop.
func TestWatch_ASilentAttemptIsUnansweredAndProgressKeepsItHeard(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved := make(answers, 1)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	sent := bench.assign(t)
	tick := make(chan time.Time)
	go bench.exchanges.Watch(t.Context(), tick)
	running := func(through int) {
		bench.exchanges.DeliverProgress(t.Context(), 1, nodeproto.Progress{
			JobID: 7, AttemptToken: sent.AttemptToken, State: nodeproto.ProgressRunning, ChunksMadeThrough: &through,
		})
	}
	for range 3 {
		bench.now.Advance(40 * time.Second)
		running(10)
		tick <- time.Time{}
	}
	select {
	case answer := <-resolved:
		t.Fatalf("job 7 was resolved with %v while its node said where it is", answer)
	default:
	}
	bench.now.Advance(2 * time.Minute)
	tick <- time.Time{}
	if answer := testutil.Receive(t, resolved, "job 7's answer"); !errors.Is(answer, nodes.ErrWorkLost) {
		t.Errorf("a silent attempt, its node connected, was resolved with %v, want ErrWorkLost", answer)
	}
	if stop := testutil.Receive(t, bench.sender.sent, "the cancel"); stop.Type != nodeproto.CommandCancel ||
		stop.AttemptToken != sent.AttemptToken {
		t.Errorf("the node was sent %+v, want told to stop job 7's attempt", stop)
	}
	again := bench.assign(t)
	sent = again
	running(-1)
	if stop := testutil.Receive(t, bench.sender.sent, "the cancel"); stop.Type != nodeproto.CommandCancel {
		t.Errorf("the node was sent %+v, want told to stop the attempt its progress ended", stop)
	}
	refused := testutil.Receive(t, resolved, "the answer")
	if refused == nil || refused.Error() != "a run cannot go back" {
		t.Errorf("progress its kind refused resolved the job with %v, want the refusal", refused)
	}
}

// A job cancelled while its node holds its work has the node told to stop it, and its kind told
// (S91); a node that started again resolves its jobs as interrupted (D238 §3).
func TestCancelledAndInterrupt_EndTheAttemptsOfTheirJobAndNode(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved, cancelled := make(answers, 1), make(chan nodes.Attempt, 1)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(resolved, cancelled))
	sent := bench.assign(t)
	bench.exchanges.Cancelled(t.Context(), 7)
	if stop := testutil.Receive(t, bench.sender.sent, "the cancel"); stop.Type != nodeproto.CommandCancel ||
		stop.AttemptToken != sent.AttemptToken {
		t.Errorf("a cancel sent the node %+v, want told to stop job 7's attempt", stop)
	}
	if attempt := testutil.Receive(t, cancelled, "the kind told of the cancel"); attempt.JobID != 7 {
		t.Errorf("the kind was told of job %d's cancel, want job 7's", attempt.JobID)
	}
	again := bench.assign(t)
	bench.sender.withdrawn = nil
	bench.exchanges.Interrupt(t.Context(), 1, "started again")
	if answer := testutil.Receive(t, resolved, "job 7's answer"); !errors.Is(answer, nodes.ErrNodeRestarted) {
		t.Errorf("a node that started again resolved job 7 with %v, want ErrNodeRestarted", answer)
	}
	// Its commands not yet taken are withdrawn: the node that started again is not sent them (G4).
	if !slices.Equal(bench.sender.withdrawn, []string{again.AttemptToken}) {
		t.Errorf("withdrawn %v after the restart, want job 7's attempt %s", bench.sender.withdrawn, again.AttemptToken)
	}
}

// The core reconciles what it gave a node with what the node's status says it holds (D234 §6): an
// attempt held is heard of, its job adopted; one not held, its command taken or on its way, is judged
// by no status, and lost when its lease lapses, a broken invariant counted, its job resolved as the
// tool's failure; work held that no job was given is a broken invariant too, and the node told to drop it;
// work whose result is on its way is left to it.
func TestReconcile_ReconcilesWhatANodeWasGivenWithWhatItHolds(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved := make(answers, 2)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	sent := bench.assign(t)
	running := []nodeproto.HeldAttempt{{JobID: 7, AttemptToken: sent.AttemptToken, State: nodeproto.HeldRunning}}
	tick := make(chan time.Time)
	go bench.exchanges.Watch(t.Context(), tick)
	for range 3 {
		bench.now.Advance(40 * time.Second)
		bench.exchanges.Reconcile(t.Context(), 1, running, nil)
		tick <- time.Time{}
	}
	select {
	case answer := <-resolved:
		t.Fatalf("job 7, held by its node, was resolved with %v; want it adopted, heard of by each status", answer)
	default:
	}
	bench.exchanges.Reconcile(t.Context(), 1, nil, map[string]bool{sent.AttemptToken: true})
	select {
	case answer := <-resolved:
		t.Fatalf("job 7, its command on its way, was resolved with %v; want it not judged", answer)
	default:
	}
	if count := bench.exchanges.BrokenInvariants(1); count != 0 {
		t.Fatalf("%d broken invariants before any, want none", count)
	}
	bench.exchanges.Reconcile(t.Context(), 1, nil, nil)
	tick <- time.Time{} // the status's own judging is done once the tick is taken
	if isResolved, answer := receivedAlready(resolved); isResolved {
		t.Fatalf("job 7, not listed by one status, was resolved with %v; want it judged by its lease alone", answer)
	}
	bench.now.Advance(30 * time.Second) // one lease since a status last listed it
	tick <- time.Time{}
	if answer := testutil.Receive(t, resolved, "job 7's answer"); !errors.Is(answer, nodes.ErrWorkLost) {
		t.Errorf("job 7, its node not holding it, was resolved with %v, want ErrWorkLost", answer)
	}
	// A lapse tells the node to stop the attempt, in case it took it late, as a silence did.
	if stop := testutil.Receive(t, bench.sender.sent, "the lapsed attempt's cancel"); stop.Type !=
		nodeproto.CommandCancel || stop.AttemptToken != sent.AttemptToken {
		t.Errorf("the node was sent %+v, want told to stop job 7's lapsed attempt", stop)
	}
	stray := []nodeproto.HeldAttempt{
		{JobID: 9, AttemptToken: "stray", State: nodeproto.HeldRunning},
		{JobID: 10, AttemptToken: "ended", State: nodeproto.HeldEnded},
	}
	bench.exchanges.Reconcile(t.Context(), 1, stray, nil)
	if stop := testutil.Receive(t, bench.sender.sent, "the cancel"); stop.Type != nodeproto.CommandCancel ||
		stop.AttemptToken != "stray" {
		t.Errorf("the node was sent %+v, want told to drop the work no job was given", stop)
	}
	bench.wantNothingSent(t, "work whose result is on its way is left to the node")
	if count := bench.exchanges.BrokenInvariants(1); count != 2 {
		t.Errorf("%d broken invariants counted, want 2: the lost job and the stray work", count)
	}
}

// Where the node holding a job's work last said it is, by its progress or its status, is kept for
// the job view: waiting, running, or paused for play-driven work (D240 §6).
func TestReportedProgressOf_IsWhereTheNodeLastSaidAJobsWorkIs(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(make(answers, 2), nil))
	sent := bench.assign(t)
	if word, isSaid := bench.exchanges.ReportedProgressOf(7); isSaid {
		t.Errorf("before the node spoke of job 7 its word is %q, want none", word)
	}
	bench.exchanges.DeliverProgress(t.Context(), 1, nodeproto.Progress{
		JobID: 7, AttemptToken: sent.AttemptToken, State: nodeproto.ProgressWaiting,
	})
	if word, _ := bench.exchanges.ReportedProgressOf(7); word != nodeproto.ProgressWaiting {
		t.Errorf("after its progress said waiting, job 7's word is %q", word)
	}
	bench.exchanges.Reconcile(t.Context(), 1,
		[]nodeproto.HeldAttempt{{JobID: 7, AttemptToken: sent.AttemptToken, State: nodeproto.HeldPaused}}, nil)
	if word, _ := bench.exchanges.ReportedProgressOf(7); word != nodeproto.ProgressPaused {
		t.Errorf("after its status said paused, job 7's word is %q", word)
	}
}

// How long a job's work has run is from when its node first said it runs, by its progress or its
// status, never from its sending or its waiting there; it is not known before (D324 §6).
func TestRunningSinceOf_IsWhenTheNodeFirstSaidTheWorkRuns(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(make(answers, 2), nil))
	sent := bench.assign(t)
	say := func(state nodeproto.ProgressState) {
		bench.exchanges.DeliverProgress(t.Context(), 1, nodeproto.Progress{
			JobID: 7, AttemptToken: sent.AttemptToken, State: state,
		})
	}
	bench.now.Advance(time.Minute)
	say(nodeproto.ProgressWaiting)
	if since, isRunning := bench.exchanges.RunningSinceOf(7); isRunning {
		t.Errorf("waiting at its node, job 7 runs since %v; want it not running", since)
	}
	bench.now.Advance(time.Minute)
	began := bench.now.Now()
	say(nodeproto.ProgressRunning)
	bench.now.Advance(time.Minute)
	say(nodeproto.ProgressRunning)
	bench.exchanges.Reconcile(t.Context(), 1,
		[]nodeproto.HeldAttempt{{JobID: 7, AttemptToken: sent.AttemptToken, State: nodeproto.HeldRunning}}, nil)
	if since, isRunning := bench.exchanges.RunningSinceOf(7); !isRunning || !since.Equal(began) {
		t.Errorf("job 7 runs since %v (%t); want %v, when its node first said so", since, isRunning, began)
	}
	other := newExchanges(t)
	other.exchanges.Handle(jobs.KindMakeChunks, assignedRun(make(answers, 2), nil))
	held := other.assign(t)
	other.now.Advance(time.Minute)
	other.exchanges.Reconcile(t.Context(), 1,
		[]nodeproto.HeldAttempt{{JobID: 7, AttemptToken: held.AttemptToken, State: nodeproto.HeldRunning}}, nil)
	if since, isRunning := other.exchanges.RunningSinceOf(7); !isRunning || !since.Equal(other.now.Now()) {
		t.Errorf("by its status alone, job 7 runs since %v (%t); want %v", since, isRunning, other.now.Now())
	}
}

// The core holds work only while its node says it moves: running or waiting work the node says has
// not moved for the core's window is stopped and answered as not moving, the tool's failure, which a
// kind's UnansweredOutcome takes as a stall; under the window it is held (D233 §5).
func TestReconcile_WorkItsNodeSaysHasNotMovedForTheWindowIsStopped(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved := make(answers, 2)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	sent := bench.assign(t)
	held := func(sinceMoved time.Duration) []nodeproto.HeldAttempt {
		return []nodeproto.HeldAttempt{{
			JobID: 7, AttemptToken: sent.AttemptToken, State: nodeproto.HeldWaiting,
			SinceMovedMs: sinceMoved.Milliseconds(),
		}}
	}
	bench.exchanges.Reconcile(t.Context(), 1, held(29*time.Minute), nil)
	select {
	case answer := <-resolved:
		t.Fatalf("job 7, not moving for 29 minutes, was resolved with %v; want it held", answer)
	default:
	}
	bench.exchanges.Reconcile(t.Context(), 1, held(30*time.Minute), nil)
	answer := testutil.Receive(t, resolved, "job 7's answer")
	if !errors.Is(answer, nodes.ErrNotMoving) {
		t.Errorf("job 7, not moving for 30 minutes, was resolved with %v, want ErrNotMoving", answer)
	}
	if stop := testutil.Receive(t, bench.sender.sent, "the cancel"); stop.Type != nodeproto.CommandCancel ||
		stop.AttemptToken != sent.AttemptToken {
		t.Errorf("the node was sent %+v, want told to stop job 7's work", stop)
	}
	stalled := nodes.UnansweredOutcome(jobs.Job{ID: 7}, answer, nil)
	if !strings.HasPrefix(stalled.Error(), "stalled: ") {
		t.Errorf("a kind's outcome of work not moving = %v; want a stall, tried again at no cost", stalled)
	}
	twice := nodes.UnansweredOutcome(jobs.Job{ID: 7, PreviousAttemptToolFailed: true}, answer, nil)
	if !strings.Contains(twice.Error(), jobs.StalledTwice) {
		t.Errorf("a second in a row = %v; want the job's own failure", twice)
	}
}
