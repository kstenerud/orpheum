// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// madeChunks plays film one on a ladder with its chunks 1 and 2 of q700k432p made, each "chunk one",
// and is the path its player asks them by, less the chunk's file name.
func (harness testHarness) madeChunks(t *testing.T, user string) string {
	t.Helper()
	harness.shelveFilms(t)
	token := harness.play(t, user, chrome(1)).MediaToken
	harness.keepFilmOnesTimeline(t)
	grid, _, err := harness.chunks.Grid(t.Context(), 1)
	if err != nil {
		t.Fatal(err)
	}
	store := nodeproto.PathBytesChunks + "1/chunks-q700k432p/" + harness.filmOnesStoreKey(t, "q700k432p", grid.ID())
	harness.nodeBytes.mutex.Lock()
	defer harness.nodeBytes.mutex.Unlock()
	harness.nodeBytes.files[store+"/00001.m4s"] = "chunk one"
	harness.nodeBytes.files[store+"/00002.m4s"] = "chunk one"
	return api.Prefix + "/bytes/media/chunks/" + token + "/q700k432p/"
}

// A chunk sent slowly, 2 s or more from its request to its last byte written, is said in full at
// info: its bytes written to the player's connection, how long it took, how much of that its node's
// answer was waited for and how much writes to the player held, so a slow node reads apart from a slow
// link (D761 §3). Here the node is slow to read: its writes to the player held nothing.
func TestChunks_ASlowChunkSentIsSaidInFullAtInfo(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	base := harness.madeChunks(t, user)
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.whenRead = func() { harness.clock.Advance(3 * time.Second) }
	harness.nodeBytes.mutex.Unlock()

	if sent := harness.getBytePath(t, base+"00001.m4s", user, true, ""); sent.status != http.StatusOK {
		t.Fatalf("a chunk made, asked for: %d; want 200", sent.status)
	}
	harness.logs.AwaitEvent(t, "chunkSent", `"level":"INFO"`, `"chunk":1,`, `"bytesWritten":9,`,
		`"tookMs":3000,`, `"waitedMs":0,`, `"sendMs":3000,`, `"writeBlockedMs":0,`,
		"not known delivered", `"over":"direct from`)
}

// A chunk sent quickly is said at debug alone, and summed up on its playback's line at info every 5
// minutes while it plays, and on its ended line (D761 §3).
func TestChunks_AQuickChunkSentIsSummedUpOnItsPlaybacksLines(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	base := harness.madeChunks(t, user)

	if sent := harness.getBytePath(t, base+"00001.m4s", user, true, ""); sent.status != http.StatusOK {
		t.Fatalf("a chunk made, asked for: %d; want 200", sent.status)
	}
	harness.logs.AwaitEvent(t, "chunkSent", `"level":"DEBUG"`, `"chunk":1,`, `"tookMs":0,`)
	harness.clock.Advance(5 * time.Minute)
	if sent := harness.getBytePath(t, base+"00002.m4s", user, true, ""); sent.status != http.StatusOK {
		t.Fatalf("a chunk made, asked for: %d; want 200", sent.status)
	}
	harness.logs.AwaitEvent(t, "playbackChunksSent", `"level":"INFO"`, `"chunksSent":2,`, `"bytesWritten":18,`,
		`"slowChunks":0,`, `"overMs":300000`)
	harness.clock.Advance(5 * time.Hour) // past mediaTokenIdleExpiryHours' starting 4: the next use ends it
	if answer := harness.getBytePath(t, base+"00001.m4s", user, true, ""); answer.status != http.StatusNotFound {
		t.Fatalf("a request idle past its time = %d; want 404, the playback ended", answer.status)
	}
	harness.logs.AwaitEvent(t, "playbackEnded", `"chunksSent":2,`, `"bytesWritten":18,`)
}
