// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// A player's wait for a chunk being made, a HEAD beside its GET's quick 425, is held while the chunk is
// made, though chunkHoldSeconds holds no GET, and answered with the chunk's head, no body, once it is: the
// player asks for it again then, not on a timer, and the wait is apart from the GET hls.js times as the
// chunk's download (D625 §2, D250 §5).
func TestChunks_AWaitForAChunkBeingMadeIsHeldUntilItIsMadeAndAnsweredWithItsHead(t *testing.T) {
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
	target := nodeproto.PathBytesChunks + "1/chunks-q700k432p/" + harness.filmOnesStoreKey(t, "q700k432p",
		grid.ID()) + "/00001.m4s"
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.files[target] = "chunk one"
	harness.nodeBytes.asksBeforeFound = map[string]int{target: 3}
	harness.nodeBytes.mutex.Unlock()
	if asked := harness.getBytePath(t, base+"q700k432p/00001.m4s", user, true, ""); asked.status !=
		http.StatusTooEarly {
		t.Fatalf("a chunk not made, asked for: %d; want 425 at once, chunkHoldSeconds holding no GET", asked.status)
	}
	askedAt := harness.clock.Now()
	waited := harness.askBytePath(t, http.MethodHead, base+"q700k432p/00001.m4s", user, true, "")
	if waited.status != http.StatusOK || waited.body != "" || waited.header.Get("Content-Length") != "9" {
		t.Errorf("a wait for a chunk made while it was held: %d %v %q; want its head, no body",
			waited.status, waited.header, waited.body)
	}
	if held := harness.clock.Now().Sub(askedAt).Milliseconds(); held != 500 {
		t.Errorf("the wait was held %d ms; want 500, two asks of the node a quarter second apart", held)
	}
	harness.logs.AwaitEvent(t, "chunkWaited", `"wantedChunk":1,`, `"outcome":"served"`, `"heldMs":500,`,
		`"isHead":true`)
	harness.nodeBytes.mutex.Lock()
	defer harness.nodeBytes.mutex.Unlock()
	if last := harness.nodeBytes.asked[len(harness.nodeBytes.asked)-1]; last != target {
		t.Errorf("the node was last asked for %s; want the chunk", last)
	}
}

// A wait for a chunk that is not made in the core's longest hold, 30 s, is answered 425, as its GET
// was, so the player asks for it again; and a wait is no fetch of the chunk, so its playback's first
// chunk is still the first its player GETs (D625 §2).
func TestChunks_AWaitForAChunkNotMadeInTheLongestHoldIsTooEarly(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	base := api.Prefix + "/bytes/media/chunks/" + harness.play(t, user, chrome(1)).MediaToken + "/"
	harness.keepFilmOnesTimeline(t)
	late := harness.askBytePath(t, http.MethodHead, base+"q700k432p/00002.m4s", user, true, "")
	if late.status != http.StatusTooEarly || late.header.Get("Retry-After") != "1" {
		t.Errorf("a wait for a chunk not made in time: %d %v; want 425 with Retry-After 1", late.status, late.header)
	}
	logged := harness.logs.AwaitEvent(t, "chunkWaited", `"wantedChunk":2,`, `"outcome":"askAgain"`,
		`"heldMs":30000,`, `"isHead":true`)
	if strings.Contains(logged, "isFirstOfPlayback") {
		t.Errorf("a wait was logged as its playback's first fetch: %s", logged)
	}
	if first := harness.getBytePath(t, base+"q700k432p/00002.m4s", user, true, ""); first.status !=
		http.StatusTooEarly {
		t.Fatalf("the chunk not made, asked for: %d; want 425", first.status)
	}
	harness.logs.AwaitEvent(t, "chunkWaited", `"wantedChunk":2,`, `"heldMs":0,`, `"isFirstOfPlayback":true`)
}

// A wait held 2 s or more that ends told to ask again with no run covering its chunk says why at
// warn, once: the planner's judgement its noRunPlanned line says at debug, the players' interests and
// the chunk each stands on. A cast receiver sat black for 40 s on a chunk no run was planned for, and
// at info nothing said why (production, 2026-12-07). Every wait names its stream.
func TestChunks_AWaitThatEndsWithNoRunPlannedSaysWhyAtWarn(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.setSetting(t, "chunkKeptAheadSeconds", "2")
	token := harness.play(t, user, chrome(1)).MediaToken
	base := api.Prefix + "/bytes/media/chunks/" + token + "/"
	harness.keepFilmOnesTimeline(t)
	harness.measureFilmOnesLoudness(t)
	// Its sound asked for, as the cast receiver's was, and its picture's run not.
	if early := harness.getBytePath(t, base+"sound0-96k/00000.m4s", user, true, ""); early.status !=
		http.StatusTooEarly {
		t.Fatalf("the sound's first chunk, not made yet: %d %s; want 425", early.status, early.body)
	}
	paused := map[string]any{"pictureStream": "q700k432p", "positionMs": 0, "isPaused": true}
	if answer := harness.do(t, http.MethodPut, "/playback/"+token+"/wants", user, paused); answer.status !=
		http.StatusNoContent {
		t.Fatalf("the player's word, paused: %d %s; want 204", answer.status, answer.body)
	}
	late := harness.askBytePath(t, http.MethodHead, base+"q700k432p/00002.m4s", user, true, "")
	if late.status != http.StatusTooEarly {
		t.Fatalf("a wait for a chunk no player wants: %d; want 425", late.status)
	}
	harness.logs.AwaitEvent(t, "chunkWaited", `"stream":"q700k432p"`, `"wantedChunk":2,`, `"outcome":"askAgain"`,
		`"isCovered":false`)
	logged := harness.logs.AwaitEvent(t, "chunkWaitNeverCovered", `"level":"WARN"`, `"stream":"q700k432p"`,
		`"wantedChunk":2,`, `"isHead":true`, `"heldMs":30000,`, `"isNoRunPlannedSaid":true`,
		`"streamInterests":["stopped at 0 ms, keeping to 2000 ms"]`, `"filmInterestChunks":[0,0]`)
	if count := strings.Count(harness.logs.String(), `"logEvent":"chunkWaitNeverCovered"`); count != 1 {
		t.Errorf("the wait was said never covered %d times; want once: %s", count, logged)
	}
}
