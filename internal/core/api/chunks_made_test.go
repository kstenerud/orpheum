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

// A chunk held for while its node makes it is asked of the node again as soon as the node says it
// made it, not at the request's next quarter-second ask: the node's word that a run made a chunk
// wakes the wait (the owner, 2026-12-06). Asked again only every chunkAskEvery, it lay at the node up to a quarter
// second more.
func TestChunks_AHeldChunkIsAskedAgainAsSoonAsItsNodeSaysItMadeIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	// Played before the film is cut, so not on its ladder: no run is started for its start (D260 §1).
	base := api.Prefix + "/bytes/media/chunks/" + harness.play(t, user, chrome(1)).MediaToken + "/"
	harness.keepFilmOnesTimeline(t)
	grid, _, err := harness.chunks.Grid(t.Context(), 1)
	if err != nil {
		t.Fatal(err)
	}
	// Asked for once not held, the chunk queues its run, which is given to the node.
	if first := harness.getBytePath(t, base+"q700k432p/00001.m4s", user, true, ""); first.status !=
		http.StatusTooEarly {
		t.Fatalf("a chunk not made, not held: %d; want 425", first.status)
	}
	harness.checkOneRunQueued(t, grid.ID())
	queued := harness.openJobs(t, jobs.KindMakeChunks)[0]
	job := jobs.Job{
		ID: queued.ID, Kind: jobs.KindMakeChunks, Target: jobs.Target{ChunkStoreID: *queued.ChunkStoreID},
		ArgsJSON: queued.ArgsJSON,
	}
	harness.nodes.commanded = make(chan nodeproto.Command, 1)
	finished := harness.handle(t, harness.chunks.HandleMakeChunks, job)
	command := harness.nextCommand(t)
	// Held now, the request finds the chunk not made at its first ask, during which its node says it
	// made it; the node has it at the next ask.
	harness.setSetting(t, "chunkHoldSeconds", "20")
	target := nodeproto.PathBytesChunks + "1/chunks-q700k432p/" + harness.filmOnesStoreKey(t, "q700k432p",
		grid.ID()) + "/00001.m4s"
	madeThrough, hasSaid := 1, false
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.files[target] = "chunk one"
	harness.nodeBytes.asksBeforeFound = map[string]int{target: 1}
	harness.nodeBytes.whenAsked = func(asked string) {
		if asked != target || hasSaid {
			return
		}
		hasSaid = true
		harness.exchanges.DeliverProgress(t.Context(), 1, nodeproto.Progress{
			JobID: job.ID, AttemptToken: command.AttemptToken, State: nodeproto.ProgressRunning,
			ChunksMadeThrough: &madeThrough,
		})
	}
	harness.nodeBytes.mutex.Unlock()
	askedAt := harness.clock.Now()
	chunk := harness.getBytePath(t, base+"q700k432p/00001.m4s", user, true, "")
	if chunk.status != http.StatusOK || chunk.body != "chunk one" {
		t.Errorf("a chunk its node said it made while held: %d %q; want it", chunk.status, chunk.body)
	}
	if held := harness.clock.Now().Sub(askedAt); held != 0 {
		t.Errorf("held %v after the node said it made the chunk; want none, the node asked again at once", held)
	}
	harness.logs.AwaitEvent(t, "chunkWaited", `"wantedChunk":1,`, `"outcome":"served"`, `"heldMs":0,`)
	harness.deliver(t, job.ID, nodeproto.Result{MakeChunks: &nodeproto.MakeChunksReport{
		State: nodeproto.RunDone, LastChunk: 2,
	}})
	if err := testutil.Receive(t, finished, "the run to end"); err != nil {
		t.Errorf("the run ended %v; want done", err)
	}
}
