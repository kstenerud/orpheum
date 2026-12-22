// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes_test

import (
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// examineOf is a scan's examining of a film under /media.
func examineOf() nodeproto.Command {
	return nodeproto.Command{Work: nodeproto.Work{Type: nodeproto.CommandExamine, Examine: &nodeproto.Examine{
		RootPath: "/media", Files: []nodeproto.ExamineFile{{Path: nodeproto.Path{Text: "films/Film.mkv"}}},
	}}}
}

// bumpBench is exchanges whose node's one disk, tank, has one reader, recording each job's command,
// what else the node was sent before it, and the answers its jobs are resolved with.
type bumpBench struct {
	exchangeBench
	t        *testing.T
	resolved answers
	sent     map[int64]nodeproto.Command
	stops    []nodeproto.Command
	// given are the jobs given to the node, by id, with the answers their runners were given.
	given map[int64]givenJob
}

// givenJob is a job given to the node and the answer its runner was given.
type givenJob struct {
	job    jobs.Job
	answer error
}

func newBumpBench(t *testing.T) *bumpBench {
	t.Helper()
	bench := &bumpBench{
		exchangeBench: newExchanges(t), t: t, resolved: make(answers, 8), sent: map[int64]nodeproto.Command{},
	}
	bench.exchanges.Handle(jobs.KindReadThrough, assignedRun(bench.resolved, nil))
	bench.exchanges.Handle(jobs.KindExamine, assignedRun(bench.resolved, nil))
	bench.sender.resources = &nodes.Resources{
		Capacity:     nodeproto.Capacity{EncodeSlotCount: 4, RemuxSlotCount: 4},
		Devices:      nodeproto.Devices{{Key: "zfs:tank", MountPaths: []string{"/media"}}},
		ReaderLimits: map[string]int{"zfs:tank": 1},
	}
	return bench
}

// assign gives job id its command at priority, and says how it was answered. What else the node is
// sent before it, a stop or a hold-back, is kept in stops.
func (bench *bumpBench) assign(id int64, kind jobs.Kind, priority int64, command nodeproto.Command) error {
	bench.t.Helper()
	job := jobs.Job{ID: id, Kind: kind, Priority: priority}
	answer := bench.exchanges.Assign(bench.t.Context(), 1, job, command)
	if !jobqueue.IsAssigned(answer) {
		return answer
	}
	if bench.given == nil {
		bench.given = map[int64]givenJob{}
	}
	bench.given[id] = givenJob{job: job, answer: answer}
	jobqueue.HandOver(bench.t.Context(), answer)
	for {
		told := testutil.Receive(bench.t, bench.sender.sent, "the command")
		if told.JobID == id && told.Type != nodeproto.CommandCancel {
			bench.sent[id] = told
			return answer
		}
		bench.stops = append(bench.stops, told)
	}
}

// wantRoomTaken checks that job id, and only it, gave its room to job taker for the work named: the
// taker's command names its attempt, and it is neither told to stop nor answered (D582 §3).
func (bench *bumpBench) wantRoomTaken(id, taker int64, forWork string) {
	bench.t.Helper()
	if len(bench.stops) != 0 {
		bench.t.Fatalf("for %s, the node was also sent %+v; want nothing stopped", forWork, bench.stops)
	}
	if took := bench.sent[taker].TakesRoomOf; !slices.Equal(took, []string{bench.sent[id].AttemptToken}) {
		bench.t.Errorf("for %s, job %d's command takes the room of %v; want job %d's attempt alone, %s", forWork,
			taker, took, id, bench.sent[id].AttemptToken)
	}
	select {
	case answer := <-bench.resolved:
		bench.t.Errorf("for %s, a job was answered %v; want job %d left with its node, paused", forWork, answer, id)
	default:
	}
}

// Where a disk's readers are full, work of a higher tier takes the room of the lowest held there, the
// newest of it: its command names that attempt, which its node pauses while it holds the taker, and
// the attempt is neither told to stop nor answered, and counts for no room until the taker ends,
// when it holds its own again; work of the same tier or lower waits as it did (D255 §1, §2, D582 §3).
func TestAssign_WorkOfAHigherTierTakesTheRoomOfTheLowestWhichIsNotStopped(t *testing.T) {
	t.Parallel()
	bench := newBumpBench(t)
	// Tank's one reader and one more: two read-throughs, slow.
	for _, id := range []int64{1, 2} {
		answer := bench.assign(id, jobs.KindReadThrough, jobs.PriorityBackground, readThroughOf("/media"))
		if !jobqueue.IsAssigned(answer) {
			t.Fatalf("read-through %d within tank's readers was answered %v", id, answer)
		}
		if len(bench.sent[id].TakesRoomOf) != 0 {
			t.Errorf("read-through %d, given where there was room, takes the room of %v; want none", id,
				bench.sent[id].TakesRoomOf)
		}
		bench.now.Advance(time.Second)
	}
	// A scan's examining is fast: it takes the room of the newer read-through.
	if answer := bench.assign(3, jobs.KindExamine, jobs.PriorityBackground, examineOf()); !jobqueue.IsAssigned(answer) {
		t.Fatalf("an examining on full tank was answered %v; want it given, in a read-through's place", answer)
	}
	bench.wantRoomTaken(2, 3, "the examining")
	// Another read-through is slow, as one held is: it waits for tank's readers.
	wantWaiting := func(id int64, when string, full jobs.Destination) {
		t.Helper()
		answer := bench.assign(id, jobs.KindReadThrough, jobs.PriorityBackground, readThroughOf("/media"))
		if parking, _ := jobqueue.ParkingOf(answer); parking.Destination != full || !parking.IsBackPressure {
			t.Errorf("a read-through on full tank %s waits on %q, back-pressure %v; want %q, full and not down",
				when, parking.Destination, parking.IsBackPressure, full)
		}
		// What it waits on is said of the disk, not of its slot, which has room.
		said := "node 1 has no room for more work reading the disk: its window is full"
		if full == jobs.ReaderDestination(1, "zfs:tank") && answer.Error() != said {
			t.Errorf("a read-through on full tank %s says %q, want %q", when, answer, said)
		}
	}
	wantWaiting(4, "beside the examining", jobs.ReaderDestination(1, "zfs:tank"))
	// The examining ends: the read-through whose room it took holds it again, in the read-through
	// slot too, which the two fill as they did before.
	work := bench.sent[3].Work
	deliver(t, bench.exchanges, 1, nodeproto.Result{
		JobID: 3, AttemptToken: bench.sent[3].AttemptToken, Work: &work,
		MakeChunks: &nodeproto.MakeChunksReport{State: nodeproto.RunDone}, // what the bench's handler reads
	})
	if err := testutil.Receive(t, bench.resolved, "the examining's answer"); err != nil {
		t.Fatalf("the examining ended %v; want it done", err)
	}
	wantWaiting(6, "once the examining ended", jobs.SlotDestination(1, string(nodeproto.SlotReadThrough)))
	// A scan a person asked for takes the room of the lowest held, the newer read-through again.
	if answer := bench.assign(5, jobs.KindExamine, jobs.PriorityPersonsRequest, examineOf()); !jobqueue.IsAssigned(
		answer) {
		t.Fatalf("a person's examining on full tank was answered %v; want it given", answer)
	}
	bench.wantRoomTaken(2, 5, "the person's examining")
}

// lookOf is a look at the pixels of a film under /media (D721).
func lookOf() nodeproto.Command {
	return nodeproto.Command{Work: nodeproto.Work{
		Type: nodeproto.CommandSampleFields, SampleFields: &nodeproto.SampleFields{
			Video:         nodeproto.BytesFile{RootPath: "/media", Path: []byte("Film.mkv")},
			LooksAtPixels: true, DurationMs: 600_000,
		},
	}}
}

// A look at the pixels, which its node runs in the idle scheduling class, holds a disk's reader only
// until other work comes for it: a read-through in the background takes its room though the core's
// window has room for both, where on its node it would wait for a look starved of the CPU on a busy
// machine (D739 §1, §3). Another look, idle as it is, takes no one's room.
func TestAssign_SlowWorkTakesTheRoomOfAnIdleRunHoldingADisksReaders(t *testing.T) {
	t.Parallel()
	bench := newBumpBench(t)
	bench.exchanges.Handle(jobs.KindLookAtFields, assignedRun(bench.resolved, nil))
	bench.mustAssign(1, jobs.KindLookAtFields, jobs.PriorityBackground, lookOf())
	bench.now.Advance(time.Minute)
	bench.mustAssign(2, jobs.KindReadThrough, jobs.PriorityBackground, readThroughOf("/media"))
	bench.wantRoomTaken(1, 2, "the read-through")
	bench.mustAssign(3, jobs.KindLookAtFields, jobs.PriorityBackground, lookOf())
	if took := bench.sent[3].TakesRoomOf; len(took) != 0 {
		t.Errorf("a look beside the read-through takes the room of %v; want none", took)
	}
}

// An idle run its node says waits holds no reader there: work coming for the disk while the core's
// window has room takes nothing of it (D739 §3).
func TestAssign_AnIdleRunItsNodeSaysWaitsKeepsItsRoom(t *testing.T) {
	t.Parallel()
	bench := newBumpBench(t)
	bench.exchanges.Handle(jobs.KindLookAtFields, assignedRun(bench.resolved, nil))
	bench.mustAssign(1, jobs.KindLookAtFields, jobs.PriorityBackground, lookOf())
	bench.exchanges.DeliverProgress(t.Context(), 1, nodeproto.Progress{
		JobID: 1, AttemptToken: bench.sent[1].AttemptToken, State: nodeproto.ProgressWaiting,
	})
	bench.mustAssign(2, jobs.KindReadThrough, jobs.PriorityBackground, readThroughOf("/media"))
	if took := bench.sent[2].TakesRoomOf; len(took) != 0 {
		t.Errorf("a read-through beside a look its node says waits takes the room of %v; want none", took)
	}
}

// A played film's trickplay run, which its node runs in the idle scheduling class too, is not idle
// work: given played or raised to a play while held, it keeps its disk's reader from a read-through
// in the background, which waits (D580, D739).
func TestAssign_APlayedFilmsTrickplayKeepsItsReaderFromSlowWork(t *testing.T) {
	t.Parallel()
	bench := newBumpBench(t)
	bench.exchanges.Handle(jobs.KindTrickplay, assignedRun(bench.resolved, nil))
	// Tank's one reader and one more: a run given played, and one raised to a play once given.
	bench.mustAssign(1, jobs.KindTrickplay, jobs.PriorityPlayNow, trickplayOf())
	bench.mustAssign(2, jobs.KindTrickplay, jobs.PriorityBackground, trickplayOf())
	bench.exchanges.Reprioritize(t.Context(), 2, jobs.PriorityPlayNow)
	told := testutil.Receive(t, bench.sender.sent, "the played priority")
	if told.Type != nodeproto.CommandReprioritize {
		t.Fatalf("for the run raised to a play the node was told %+v; want its new priority", told)
	}
	answer := bench.assign(3, jobs.KindReadThrough, jobs.PriorityBackground, readThroughOf("/media"))
	if parking, _ := jobqueue.ParkingOf(answer); parking.Destination != jobs.ReaderDestination(1, "zfs:tank") {
		t.Errorf("a read-through on tank, its readers held by played films' trickplay, was answered %v; want it "+
			"waiting on tank's readers", answer)
	}
}

// Of the work held in one tier, the lowest priority gives its room before the newest: a read-through no
// one showed interest in goes before a newer one at the shown-interest rung (D324 §4). A looked-at
// film's read-through, slow work as they are, bumps neither and waits (D582 §2).
func TestAssign_OfOneTierTheLowestPriorityIsBumpedFirst(t *testing.T) {
	t.Parallel()
	bench := newBumpBench(t)
	for _, held := range []struct{ id, priority int64 }{
		{1, jobs.PriorityBackground}, {2, jobs.PriorityShownInterest},
	} {
		if answer := bench.assign(held.id, jobs.KindReadThrough, held.priority,
			readThroughOf("/media")); !jobqueue.IsAssigned(answer) {
			t.Fatalf("read-through %d within tank's readers was answered %v", held.id, answer)
		}
		bench.now.Advance(time.Second)
	}
	if _, isParked := jobqueue.ParkingOf(bench.assign(4, jobs.KindReadThrough, jobs.PriorityLookedAt,
		readThroughOf("/media"))); !isParked {
		t.Fatal("a looked-at film's read-through on full tank was not parked; want it waiting, bumping nothing")
	}
	if answer := bench.assign(3, jobs.KindReadThrough, jobs.PriorityPersonsRequest,
		readThroughOf("/media")); !jobqueue.IsAssigned(answer) {
		t.Fatalf("a read-through a person asked for on full tank was answered %v; want it given", answer)
	}
	bench.wantRoomTaken(1, 3, "the person's read-through")
}

// Two works taking room take that of two attempts: one that gave its room is not chosen again, so
// the second does not count room the first already took (the M4 closing audit, §6).
func TestAssign_TwoTakersTakeTheRoomOfTwoAttempts(t *testing.T) {
	t.Parallel()
	bench := newBumpBench(t)
	for _, id := range []int64{1, 2} { // tank's one reader and one more
		if answer := bench.assign(id, jobs.KindReadThrough, jobs.PriorityBackground,
			readThroughOf("/media")); !jobqueue.IsAssigned(answer) {
			t.Fatalf("read-through %d within tank's readers was answered %v", id, answer)
		}
		bench.now.Advance(time.Second)
	}
	for _, id := range []int64{3, 4} {
		if answer := bench.assign(id, jobs.KindExamine, jobs.PriorityBackground, examineOf()); !jobqueue.IsAssigned(
			answer) {
			t.Fatalf("examining %d on full tank was answered %v; want it given", id, answer)
		}
	}
	bench.wantRoomTaken(2, 3, "the first examining")
	bench.wantRoomTaken(1, 4, "the second examining")
	// Both read-throughs have given their room, and an examining takes none from another: a third waits.
	if _, isParked := jobqueue.ParkingOf(bench.assign(5, jobs.KindExamine, jobs.PriorityBackground,
		examineOf())); !isParked {
		t.Error("a third examining, with no lower work left holding room on tank, was given; want it waiting")
	}
}

// A job whose room was taken stays its node's, paused, and the core's: its node holding it, however
// long, breaks no invariant, as a bumped job held past its cancel's grace did (D255, D582 §3).
func TestReconcile_AJobWhoseRoomWasTakenIsHeldByItsNodeAndBreaksNothing(t *testing.T) {
	t.Parallel()
	bench := newBumpBench(t)
	for _, id := range []int64{1, 2} {
		if answer := bench.assign(id, jobs.KindReadThrough, jobs.PriorityBackground,
			readThroughOf("/media")); !jobqueue.IsAssigned(answer) {
			t.Fatalf("read-through %d was answered %v", id, answer)
		}
	}
	if answer := bench.assign(3, jobs.KindExamine, jobs.PriorityBackground, examineOf()); !jobqueue.IsAssigned(answer) {
		t.Fatalf("the examining was answered %v", answer)
	}
	if taken := bench.sent[3].TakesRoomOf; len(taken) != 1 {
		t.Fatalf("the examining was sent taking the room of %v; want one read-through's attempt", taken)
	}
	var stillHeld []nodeproto.HeldAttempt // the two it runs, and the one paused whose room was taken
	for _, id := range []int64{1, 2, 3} {
		stillHeld = append(stillHeld, nodeproto.HeldAttempt{
			JobID: id, AttemptToken: bench.sent[id].AttemptToken, State: nodeproto.HeldRunning,
		})
	}
	bench.exchanges.Reconcile(t.Context(), 1, stillHeld, nil)
	bench.now.Advance(3 * time.Minute)
	bench.exchanges.Reconcile(t.Context(), 1, stillHeld, nil)
	if count := bench.exchanges.BrokenInvariants(1); count != 0 {
		t.Errorf("%d broken invariants with the job whose room was taken held past the grace; want none", count)
	}
}
