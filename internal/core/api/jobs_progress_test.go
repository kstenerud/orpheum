// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// listedProgressOf is how far the jobs view says job id is, nil when it says nothing, and its row's
// state in cache.db.
func (harness testHarness) listedProgressOf(t *testing.T, token string, id int64) (*float64, string) {
	t.Helper()
	state := ""
	for _, open := range harness.openJobs(t, jobs.KindMakeChunks) {
		if open.ID == id {
			state = open.State
		}
	}
	for _, open := range harness.openJobs(t, jobs.KindReadThrough) {
		if open.ID == id {
			state = open.State
		}
	}
	for _, job := range harness.listedJobs(t, token) {
		if job.ID == id {
			return job.ProgressFraction, state
		}
	}
	t.Fatalf("job %d is not in the view", id)
	return nil, state
}

// A run of chunks given to its node says, as it makes each chunk, the share of its chunks it has
// made, and the jobs API shows none of it: the queue keeps a job's progress only while its row is
// running, and a job given to a node is assigned (D234 §7), so the fraction is dropped. Pinned as it
// is, a defect awaiting the owner's word, so moving the fraction to the node shows what moved.
func TestJobs_ARunOfChunksGivenToItsNodeShowsNoShareOfItsChunksMade(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	// Played before the film is cut, so not on its ladder: no run is started for its start (D260 §1).
	base := api.Prefix + "/bytes/media/chunks/" + harness.play(t, admin, chrome(1)).MediaToken + "/"
	harness.keepFilmOnesTimeline(t)
	grid, _, err := harness.chunks.Grid(t.Context(), 1)
	if err != nil {
		t.Fatal(err)
	}
	if first := harness.getBytePath(t, base+"q700k432p/00001.m4s", admin, true, ""); first.status !=
		http.StatusTooEarly {
		t.Fatalf("a chunk not made: %d; want 425", first.status)
	}
	harness.checkOneRunQueued(t, grid.ID())
	harness.nodes.commanded = make(chan nodeproto.Command, 1)
	runner := harness.queue.NewRunner(jobs.KindMakeChunks, harness.chunks.HandleMakeChunks)
	if err := runner.RunDue(t.Context()); err != nil {
		t.Fatal(err)
	}
	command := harness.nextCommand(t)
	if command.Type != nodeproto.CommandMakeChunks || command.MakeChunks == nil {
		t.Fatalf("the node was sent %+v; want the run of chunks", command)
	}
	harness.exchanges.DeliverProgress(t.Context(), 1, chunksMadeThrough(command, 1))
	shown, state := harness.listedProgressOf(t, admin, command.JobID)
	if state != "assigned" || shown != nil {
		t.Errorf("a run of chunks 1 to 2 that made chunk 1 is %q and shows %v done; want assigned and "+
			"none shown, the queue keeping no assigned job's progress", state, shown)
	}
	harness.deliver(t, command.JobID, nodeproto.Result{MakeChunks: &nodeproto.MakeChunksReport{
		State: nodeproto.RunDone, LastChunk: 2,
	}})
}

// A read-through given to its node says how far into its film it has read, and the jobs API shows
// none of it, as for a run of chunks: a defect awaiting the owner's word, pinned as it is.
func TestJobs_AReadThroughGivenToItsNodeShowsNoShareOfItsFilmRead(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.shelveAudioStreams(t)
	harness.nodes.commanded = make(chan nodeproto.Command, 1)
	harness.play(t, admin, chrome(2)) // the film whose probe knows its length
	queued := newestReadThrough(t, harness.listedJobs(t, admin))
	runner := harness.queue.NewRunner(jobs.KindReadThrough, harness.readThrough.HandleReadThrough)
	ran := make(chan error, 1)
	go func() { ran <- runner.RunDue(t.Context()) }()
	command := harness.nextCommand(t)
	if command.Type != nodeproto.CommandReadThrough || command.ReadThrough == nil ||
		command.ReadThrough.DurationMs <= 0 {
		t.Fatalf("the node was sent %+v; want a read-through of a film of known length", command)
	}
	if err := testutil.Receive(t, ran, "the runner to give the read-through to its node"); err != nil {
		t.Fatal(err)
	}
	harness.exchanges.DeliverProgress(t.Context(), 1, readAQuarter(command))
	shown, state := harness.listedProgressOf(t, admin, queued.ID)
	if state != "assigned" || shown != nil {
		t.Errorf("a read-through a quarter into its film is %q and shows %v done; want assigned and none "+
			"shown, the queue keeping no assigned job's progress", state, shown)
	}
	harness.answerReadThrough(t, queued.ID, nodeproto.ReadThroughResult{})
}

// chunksMadeThrough is the progress a node says of the run command names once it has made chunk, how
// far it is as the node measures it.
func chunksMadeThrough(command nodeproto.Command, chunk int) nodeproto.Progress {
	return nodeproto.Progress{
		JobID: command.JobID, AttemptToken: command.AttemptToken, State: nodeproto.ProgressRunning,
		ChunksMadeThrough: &chunk, Fraction: command.MakeChunks.FractionMadeThrough(chunk),
	}
}

// readAQuarter is the progress a node says of the read-through command names a quarter into its
// film, as the node measures it.
func readAQuarter(command nodeproto.Command) nodeproto.Progress {
	return nodeproto.Progress{
		JobID: command.JobID, AttemptToken: command.AttemptToken, State: nodeproto.ProgressRunning,
		Fraction: command.ReadThrough.FractionReadAt(command.ReadThrough.DurationMs / 4),
	}
}
