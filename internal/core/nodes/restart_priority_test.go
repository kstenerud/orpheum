// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes_test

import (
	"maps"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/nodes/nodestest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// playedRunOf is a played film's run of chunks under /media: it reads tank.
func playedRunOf() nodeproto.Command {
	return nodeproto.Command{Work: nodeproto.Work{Type: nodeproto.CommandMakeChunks, MakeChunks: &nodeproto.MakeChunks{
		Video:  nodeproto.BytesFile{RootPath: "/media", Path: []byte("films/Film.mkv")},
		Stream: nodeproto.ChunkStream{Kind: nodeproto.StreamQuality}, StoreDir: "/prepared/1/q",
	}}}
}

// restart gives the bench a core that started again over the same cache.db: its exchanges load the
// attempts kept there, each job given recorded assigned with its holder as the queue's runner records
// it, and resolve read-throughs and examinings as before.
func (bench *bumpBench) restart() {
	bench.t.Helper()
	for _, id := range slices.Sorted(maps.Keys(bench.given)) { // HoldJob takes the cache's next id
		given := bench.given[id]
		storetest.HoldJob(bench.t, bench.cache, id, given.job.Kind, given.job.Priority, given.answer)
	}
	restarted := nodestest.NewExchanges(bench.t, nodes.ExchangeParts{
		Sender: bench.sender, Rooms: bench.sender, Clock: bench.now, Cache: bench.cache,
	})
	restarted.Handle(jobs.KindReadThrough, assignedRun(bench.resolved, nil))
	restarted.Handle(jobs.KindExamine, assignedRun(bench.resolved, nil))
	restarted.Handle(jobs.KindMakeChunks, assignedRun(bench.resolved, nil))
	restarted.Handle(jobs.KindTrickplay, assignedRun(bench.resolved, nil))
	if err := restarted.Load(bench.t.Context()); err != nil {
		bench.t.Fatal(err)
	}
	bench.exchanges = restarted
}

// tankFullBesideAPlay fills tank's window, its one reader and one more: a read-through someone showed
// interest in (job 1) and, a second later, a played film's run of chunks (job 2).
func tankFullBesideAPlay(t *testing.T) *bumpBench {
	t.Helper()
	bench := newBumpBench(t)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(bench.resolved, nil))
	answer := bench.assign(1, jobs.KindReadThrough, jobs.PriorityShownInterest, readThroughOf("/media"))
	if !jobqueue.IsAssigned(answer) {
		t.Fatalf("the read-through was answered %v; want it given", answer)
	}
	bench.now.Advance(time.Second)
	answer = bench.assign(2, jobs.KindMakeChunks, jobs.PriorityPlayNow, playedRunOf())
	if !jobqueue.IsAssigned(answer) {
		t.Fatalf("the played run beside the read-through was answered %v; want it given", answer)
	}
	return bench
}

// A core that started again loads the attempts its nodes hold from cache.db at their jobs' priority,
// read from each job's row: a played film's run comes back at a play's, so work of a higher tier
// takes the room of the read-through beside it, as the same core before its restart chose (D1 of
// node-work-design-2026-12-07, phase 2). Before, the attempt kept no priority and came back at 0,
// the background's, and the played run's room was taken, the core and the node then disagreeing.
func TestAssign_AfterACoreRestartAPlayedRunKeepsAPlaysPriority(t *testing.T) {
	t.Parallel()
	before := tankFullBesideAPlay(t)
	answer := before.assign(3, jobs.KindExamine, jobs.PriorityBackground, examineOf())
	if !jobqueue.IsAssigned(answer) {
		t.Fatalf("an examining on full tank was answered %v; want it given in another's place", answer)
	}
	before.wantRoomTaken(1, 3, "the examining before a restart")

	after := tankFullBesideAPlay(t)
	after.restart()
	if answer = after.assign(3, jobs.KindExamine, jobs.PriorityBackground, examineOf()); !jobqueue.IsAssigned(answer) {
		t.Fatalf("an examining on full tank after a restart was answered %v; want it given in another's place",
			answer)
	}
	readThrough := after.sent[1].AttemptToken
	if took := after.sent[3].TakesRoomOf; !slices.Equal(took, []string{readThrough}) {
		t.Errorf("after a restart the examining takes the room of %v; want the read-through's, %s, the played "+
			"run kept at a play's priority (D1)", took, readThrough)
	}
}

// A core that started again loads a played film's trickplay run as play-driven, as its node was told:
// not idle work, it keeps its disk's reader from a read-through in the background (D580, D739).
func TestAssign_AfterACoreRestartAPlayedFilmsTrickplayKeepsItsReader(t *testing.T) {
	t.Parallel()
	bench := newBumpBench(t)
	bench.exchanges.Handle(jobs.KindTrickplay, assignedRun(bench.resolved, nil))
	// Tank's one reader and one more: a played film's trickplay run and a read-through.
	bench.mustAssign(1, jobs.KindTrickplay, jobs.PriorityPlayNow, trickplayOf())
	bench.mustAssign(2, jobs.KindReadThrough, jobs.PriorityBackground, readThroughOf("/media"))
	bench.restart()
	answer := bench.assign(3, jobs.KindReadThrough, jobs.PriorityBackground, readThroughOf("/media"))
	if parking, _ := jobqueue.ParkingOf(answer); parking.Destination != jobs.ReaderDestination(1, "zfs:tank") {
		t.Errorf("after a restart a read-through on full tank was answered %v; want it waiting on tank's readers, "+
			"the played film's trickplay kept play-driven", answer)
	}
}
