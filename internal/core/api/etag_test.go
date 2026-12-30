// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// A GET's JSON answer carries a strong ETag, the same while the answer is; asked again naming it,
// it is answered 304 with no body, and once the answer changes, 200 with the new one and a new tag
// (D891 §3). A gzipped answer's tag is not the uncompressed one's: a strong tag names the bytes.
func TestETag_AnUnchangedAnswerIsNotSentAgain(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	token := harness.createAdminAndSignIn(t)
	identity := http.Header{"Accept-Encoding": {"identity"}}
	first := harness.doWithHeader(t, http.MethodGet, "/config", token, identity, nil)
	tag := first.header.Get("ETag")
	if first.status != http.StatusOK || !strings.HasPrefix(tag, `"`) || !strings.HasSuffix(tag, `"`) {
		t.Fatalf("/config: %d, ETag %q; want 200 with a strong, quoted tag", first.status, tag)
	}
	again := harness.doWithHeader(t, http.MethodGet, "/config", token, identity, nil)
	if again.header.Get("ETag") != tag {
		t.Errorf("/config asked again has ETag %q; want the unchanged answer's %q", again.header.Get("ETag"), tag)
	}
	unchanged := harness.doWithHeader(t, http.MethodGet, "/config", token,
		http.Header{"Accept-Encoding": {"identity"}, "If-None-Match": {`"other", ` + tag}}, nil)
	if unchanged.status != http.StatusNotModified || unchanged.body != "" || unchanged.header.Get("ETag") != tag ||
		unchanged.header.Get("Content-Type") != "" {
		t.Errorf("/config naming its tag: %d %v %q; want 304, its tag, no body", unchanged.status,
			unchanged.header, unchanged.body)
	}
	expectATagOfItsOwn(t, harness, token, tag)
}

// expectATagOfItsOwn checks that /config, gzipped or changed, is answered whole under a tag other
// than tag, the uncompressed unchanged answer's.
func expectATagOfItsOwn(t *testing.T, harness testHarness, token, tag string) {
	t.Helper()
	zipped := harness.doWithHeader(t, http.MethodGet, "/config", token,
		http.Header{"Accept-Encoding": {"gzip"}, "If-None-Match": {tag}}, nil)
	if zipped.status != http.StatusOK || zipped.header.Get("Content-Encoding") != "gzip" ||
		zipped.header.Get("ETag") == tag || zipped.header.Get("ETag") == "" {
		t.Errorf("/config gzipped, naming the uncompressed tag: %d %v; want 200 under a tag of its own",
			zipped.status, zipped.header)
	}
	harness.setSetting(t, "chunkHoldSeconds", "20")
	changed := harness.doWithHeader(t, http.MethodGet, "/config", token,
		http.Header{"Accept-Encoding": {"identity"}, "If-None-Match": {tag}}, nil)
	if changed.status != http.StatusOK || changed.body == "" || changed.header.Get("ETag") == tag {
		t.Errorf("/config changed, naming the old tag: %d, ETag %q; want 200 with a new tag", changed.status,
			changed.header.Get("ETag"))
	}
}

// An error, a POST and a chunk carry no ETag of the tagging's, and are never answered 304: only a
// GET's successful JSON or playlist is held to be tagged, and a chunk passes through as it streams.
// A playlist is tagged and answered 304 like JSON (D891 §3).
func TestETag_APlaylistIsTaggedAndAChunkPassesThrough(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	if refused := harness.doWithHeader(t, http.MethodGet, "/config", "", http.Header{"If-None-Match": {"*"}},
		nil); refused.status != http.StatusUnauthorized || refused.header.Get("ETag") != "" {
		t.Errorf("a refused GET naming any tag: %d %v; want 401, untagged", refused.status, refused.header)
	}
	harness.shelveFilms(t)
	media := harness.play(t, user, chrome(1)).MediaToken
	harness.keepFilmOnesTimeline(t)
	path := "/bytes/media/chunks/" + media + "/q1200k480p/stream.m3u8"
	playlist := harness.doWithHeader(t, http.MethodGet, path, user, nil, nil)
	tag := playlist.header.Get("ETag")
	if playlist.status != http.StatusOK || tag == "" {
		t.Fatalf("a quality's playlist: %d %v; want 200, tagged", playlist.status, playlist.header)
	}
	if again := harness.doWithHeader(t, http.MethodGet, path, user, http.Header{"If-None-Match": {tag}},
		nil); again.status != http.StatusNotModified || again.body != "" {
		t.Errorf("the playlist naming its tag: %d %q; want 304, no body", again.status, again.body)
	}
	grid, _, err := harness.chunks.Grid(t.Context(), 1)
	if err != nil {
		t.Fatal(err)
	}
	store := nodeproto.PathBytesChunks + "1/chunks-q1200k480p/" + harness.filmOnesStoreKey(t, "q1200k480p",
		grid.ID()) + "/"
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.files[store+"00000.m4s"] = "chunk zero"
	harness.nodeBytes.mutex.Unlock()
	chunk := harness.doWithHeader(t, http.MethodGet, "/bytes/media/chunks/"+media+"/q1200k480p/00000.m4s", user,
		http.Header{"If-None-Match": {"*"}}, nil)
	if chunk.status != http.StatusOK || chunk.body != "chunk zero" {
		t.Errorf("a chunk naming any tag: %d %q; want 200 and its bytes, untouched by the tagging",
			chunk.status, chunk.body)
	}
}
