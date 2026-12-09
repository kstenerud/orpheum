// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// A wait for a chunk whose run is measured slower than playback is answered at once, told to ask
// again with its playback's ceiling a quality below, its quality's players moved down, rather than
// held 30 s: production, 2026-12-09, a cast stepped up to 1080p, whose run made 0.87 times playback,
// had its wait for chunk 19 held 30161 ms and its picture stood 16 s (D662 §2).
func TestChunks_AWaitForAChunkOfARunMeasuredTooSlowIsAnsweredAtOnceWithTheQualityBelow(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.keepFilmOnesTimeline(t)
	base := api.Prefix + "/bytes/media/chunks/" + harness.play(t, user, chrome(1)).MediaToken + "/"
	if master := harness.getBytePath(t, base+"master.m3u8", user, true, ""); master.status != http.StatusOK {
		t.Fatalf("the master playlist: %d %s", master.status, master.body)
	}
	// The player steps up to q2000k540p and asks its chunk 1, whose run is queued and given the node.
	if first := harness.getBytePath(t, base+"q2000k540p/00001.m4s", user, true, ""); first.status !=
		http.StatusTooEarly {
		t.Fatalf("a chunk not made: %d; want 425", first.status)
	}
	var job jobs.Job
	for _, queued := range harness.openJobs(t, jobs.KindMakeChunks) {
		store, err := harness.cache.Read().GetChunkStore(t.Context(), *queued.ChunkStoreID)
		if err == nil && store.Stream == "q2000k540p" {
			job = jobs.Job{
				ID: queued.ID, Kind: jobs.KindMakeChunks, Target: jobs.Target{ChunkStoreID: *queued.ChunkStoreID},
				ArgsJSON: queued.ArgsJSON,
			}
		}
	}
	if job.ID == 0 {
		t.Fatal("no run of q2000k540p was queued")
	}
	harness.nodes.commanded = make(chan nodeproto.Command, 1)
	harness.handle(t, harness.chunks.HandleMakeChunks, job)
	command := harness.nextCommand(t)
	// Its node makes chunk 1, then nothing more for 12 s: measured over half the speed window, far
	// slower than playback.
	madeThrough := 1
	for step := range 2 {
		if step > 0 {
			harness.clock.Advance(12 * time.Second)
		}
		harness.exchanges.DeliverProgress(t.Context(), 1, nodeproto.Progress{
			JobID: job.ID, AttemptToken: command.AttemptToken, State: nodeproto.ProgressRunning,
			ChunksMadeThrough: &madeThrough,
		})
	}
	askedAt := harness.clock.Now()
	waited := harness.askBytePath(t, http.MethodHead, base+"q2000k540p/00002.m4s", user, true, "")
	if waited.status != http.StatusTooEarly || waited.header.Get("Retry-After") != "1" ||
		waited.header.Get(api.CeilingHeader) != "1296" {
		t.Errorf("a wait for a chunk of a run too slow: %d, ceiling %q; want 425 with the ceiling of the "+
			"quality below, 1296", waited.status, waited.header.Get(api.CeilingHeader))
	}
	if held := harness.clock.Now().Sub(askedAt); held != 0 {
		t.Errorf("the wait was held %v; want none, answered at once", held)
	}
	harness.logs.AwaitEvent(t, "chunkAskMovedDown", `"stream":"q2000k540p"`, `"wantedChunk":2,`,
		`"runSpeed":"0.00"`)
	harness.logs.AwaitEvent(t, "chunkWaited", `"wantedChunk":2,`, `"outcome":"movedDown"`, `"heldMs":0,`)
}
