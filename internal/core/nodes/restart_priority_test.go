// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes_test

import (
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/nodes/nodestest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
)

// playedRunOf is a played film's run of chunks under /media: it reads tank.
func playedRunOf() nodeproto.Command {
	return nodeproto.Command{Work: nodeproto.Work{Type: nodeproto.CommandMakeChunks, MakeChunks: &nodeproto.MakeChunks{
		Video:  nodeproto.BytesFile{RootPath: "/media", Path: []byte("films/Film.mkv")},
		Stream: nodeproto.ChunkStream{Kind: nodeproto.StreamQuality}, StoreDir: "/prepared/1/q",
	}}}
}

// restart gives the bench a core that started again over the same cache.db: its exchanges load the
// attempts kept there, and resolve read-throughs and examinings as before.
func (bench *bumpBench) restart() {
	bench.t.Helper()
	restarted := nodestest.NewExchanges(bench.t, nodes.ExchangeParts{
		Sender: bench.sender, Rooms: bench.sender, Clock: bench.now, Cache: bench.cache,
	})
	restarted.Handle(jobs.KindReadThrough, assignedRun(bench.resolved, nil))
	restarted.Handle(jobs.KindExamine, assignedRun(bench.resolved, nil))
	restarted.Handle(jobs.KindMakeChunks, assignedRun(bench.resolved, nil))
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

// A core that started again loads the attempts its nodes hold from cache.db without their priority,
// which it keeps none of: a played film's run comes back at 0, the background's, as the read-through
// beside it does, so work of a higher tier takes the room of the newer of the two, the played run,
// where the same core before its restart chose the read-through
// (D1 of node-work-design-2026-12-07, awaiting its phase 2: the core and the node then disagree, the
// node protecting the played run, which yields to none). This pins today's behaviour.
func TestAssign_AfterACoreRestartAPlayedRunIsBumpedAsBackgroundWork(t *testing.T) {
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
	played := after.sent[2].AttemptToken
	if took := after.sent[3].TakesRoomOf; !slices.Equal(took, []string{played}) {
		t.Errorf("after a restart the examining takes the room of %v; today it takes the played run's, %s "+
			"(D1, awaiting phase 2)", took, played)
	}
}
