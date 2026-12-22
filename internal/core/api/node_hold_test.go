// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// chunkedFilmOne plays film 1 cut into chunks, its node holding chunk 0 of its q700k432p stream: the
// base of its chunks' paths.
func (harness testHarness) chunkedFilmOne(t *testing.T, user string) string {
	t.Helper()
	base := api.Prefix + "/bytes/media/chunks/" + harness.play(t, user, chrome(1)).MediaToken + "/"
	harness.keepFilmOnesTimeline(t)
	grid, _, err := harness.chunks.Grid(t.Context(), 1)
	if err != nil {
		t.Fatal(err)
	}
	storeKey := harness.filmOnesStoreKey(t, "q700k432p", grid.ID())
	store := nodeproto.PathBytesChunks + "1/chunks-q700k432p/" + storeKey + "/"
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.files[store+"00000.m4s"] = "chunk zero"
	harness.nodeBytes.mutex.Unlock()
	return base
}

// A chunk asked for while its node does not answer, the node still counted as connected so its film
// can be read, is held and the node asked again until it answers, then relayed: a node whose container
// restarted is back within the time it counts as connected, and a 503 then stopped the player for
// good while the core said its film could be read (staging, 2026-12-07). Held for no longer than a
// chunk not made yet is: with no hold set, its player is told to ask again (425), as for one.
func TestNodeHold_AChunkAskedWhileItsNodeIsSilentIsRelayedOnceItAnswersAgain(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	base := harness.chunkedFilmOne(t, user)
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.silentAsks = 1
	harness.nodeBytes.mutex.Unlock()
	early := harness.getBytePath(t, base+"q700k432p/00000.m4s", user, true, "")
	if early.status != http.StatusTooEarly || early.header.Get("Retry-After") != "1" {
		t.Errorf("a chunk whose node did not answer, with no hold: %d %s, want 425 with Retry-After 1",
			early.status, early.body)
	}
	harness.logs.AwaitEvent(t, "nodeReadHeld", `"level":"INFO"`, `"nodeId":1,`, `"fileId":1,`, `"heldMs":0,`,
		`"endedBy":"askAgain"`)
	harness.setSetting(t, "chunkHoldSeconds", "20")
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.silentAsks = 8
	harness.nodeBytes.mutex.Unlock()
	chunk := harness.getBytePath(t, base+"q700k432p/00000.m4s", user, true, "")
	if chunk.status != http.StatusOK || chunk.body != "chunk zero" {
		t.Errorf("a chunk whose node answered again: %d %q, want 200 and the chunk", chunk.status, chunk.body)
	}
	// Eight asks unanswered, a quarter-second apart; one line for the hold, not one for each ask.
	harness.logs.AwaitEvent(t, "nodeReadHeld", `"heldMs":2000,`, `"endedBy":"answered"`)
	if lines := len(testutil.LinesWith(harness.logs.String(), "nodeReadHeld")); lines != 2 {
		t.Errorf("%d lines said a read was held; want 2, one for each hold", lines)
	}
}

// A chunk held for its silent node is answered 503 nodeSilent as soon as the node no longer counts as
// connected: its film can no longer be read, which is what its player then hears when it asks why.
func TestNodeHold_AChunkHeldForASilentNodeIs503OnceTheNodeNoLongerCountsAsConnected(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	base := harness.chunkedFilmOne(t, user)
	harness.setSetting(t, "chunkHoldSeconds", "20")
	asks := 0
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.isSilent = true
	harness.nodeBytes.whenSilent = func() {
		asks++
		if asks == 4 {
			harness.nodes.isAway.Store(true)
		}
	}
	harness.nodeBytes.mutex.Unlock()
	answer := harness.getBytePath(t, base+"q700k432p/00000.m4s", user, true, "")
	if answer.status != http.StatusServiceUnavailable || !strings.Contains(answer.body, `"code":"nodeSilent"`) {
		t.Errorf("a chunk whose node went away while held: %d %s, want 503 nodeSilent", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "nodeReadHeld", `"heldMs":750,`, `"endedBy":"unreadable"`)
	harness.nodeBytes.mutex.Lock()
	defer harness.nodeBytes.mutex.Unlock()
	if asks != 4 {
		t.Errorf("the node was asked %d times; want 4, the last as it stopped counting as connected", asks)
	}
}

// A read held for its silent node ends with its request: a direct film's, held for as long as its
// film can be read, ends as its player goes away, and is logged so.
func TestNodeHold_AReadHeldForASilentNodeEndsWithItsRequest(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	decided := harness.play(t, user, chrome(1))
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	asks := 0
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.isSilent = true
	harness.nodeBytes.whenSilent = func() {
		asks++
		if asks == 3 {
			cancel()
		}
	}
	harness.nodeBytes.mutex.Unlock()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, harness.httpServer.URL+decided.URL, http.NoBody)
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set("Authorization", "Bearer "+user)
	if answer, err := harness.httpServer.Client().Do(request); err == nil {
		_ = answer.Body.Close() //nolint:errcheck // unread
		t.Errorf("a read whose player went away was answered %d; want it never answered", answer.StatusCode)
	}
	harness.logs.AwaitEvent(t, "nodeReadHeld", `"endedBy":"playerGone"`)
}
