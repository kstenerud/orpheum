// SPDX-License-Identifier: AGPL-3.0-or-later

package byteserver_test

import (
	"encoding/hex"
	"io/fs"
	"log/slog"
	"maps"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/byteserver"
	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/diskwatch"
	"github.com/kstenerud/orpheum/internal/node/folderid"
	"github.com/kstenerud/orpheum/internal/node/hash"
	"github.com/kstenerud/orpheum/internal/node/namedfile"
	"github.com/kstenerud/orpheum/internal/node/nodetest"
	"github.com/kstenerud/orpheum/internal/node/prepared"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// film is a root with one file in it, and the file's payload hash.
type film struct {
	root        *confine.MediaRoot
	path        string
	contents    []byte
	payloadHash string
}

func newFilm(t *testing.T, name string) film {
	t.Helper()
	directory := t.TempDir()
	contents := []byte(strings.Repeat("not a real film; hashed whole. ", 200))
	full := filepath.Join(directory, name)
	if err := os.MkdirAll(filepath.Dir(full), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(full, contents, 0o600); err != nil {
		t.Fatal(err)
	}
	root := nodetest.OpenMediaRoot(t, directory)
	file, err := root.Open(name)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = file.Close() }() //nolint:errcheck // read-only
	identity, err := hash.PayloadIdentity(file, int64(len(contents)))
	if err != nil {
		t.Fatal(err)
	}
	return film{root: root, path: name, contents: contents, payloadHash: hex.EncodeToString(identity.PayloadHash[:])}
}

func (movie film) target(path, payloadHash string) string {
	return nodeproto.BytesFile{RootPath: movie.root.Path(), Path: []byte(path), PayloadHash: payloadHash}.Target()
}

// get GETs the film's own path, naming payloadHash as its hash.
func (movie film) get(
	t *testing.T, handler http.Handler, payloadHash string, header http.Header,
) *httptest.ResponseRecorder {
	t.Helper()
	return request(t, handler, http.MethodGet, movie.target(movie.path, payloadHash), header)
}

func request(t *testing.T, handler http.Handler, method, target string, header http.Header) *httptest.ResponseRecorder {
	t.Helper()
	recorder := httptest.NewRecorder()
	built := httptest.NewRequestWithContext(t.Context(), method, target, nil)
	maps.Copy(built.Header, header)
	handler.ServeHTTP(recorder, built)
	return recorder
}

func TestServeFile_ServesTheBytesOfTheFileItsHashNames(t *testing.T) {
	t.Parallel()
	movie := newFilm(t, "Films/Film (1999)/Film (1999).mkv")
	handler := byteserver.New([]*confine.MediaRoot{movie.root}).Handler()
	whole := movie.get(t, handler, movie.payloadHash, nil)
	if whole.Code != http.StatusOK || whole.Body.String() != string(movie.contents) {
		t.Fatalf("GET = %d with %d bytes, want 200 with the file's %d",
			whole.Code, whole.Body.Len(), len(movie.contents))
	}
	if got := whole.Header().Get("ETag"); got != `"`+movie.payloadHash+`"` {
		t.Errorf("ETag %q, want the payload hash", got)
	}
	if got := whole.Header().Get("Accept-Ranges"); got != "bytes" {
		t.Errorf("Accept-Ranges %q, want bytes", got)
	}
	head := request(t, handler, http.MethodHead, movie.target(movie.path, strings.ToUpper(movie.payloadHash)), nil)
	if head.Code != http.StatusOK || head.Body.Len() != 0 {
		t.Errorf("HEAD with the hash in capitals = %d with %d bytes, want 200 and no body", head.Code, head.Body.Len())
	}
}

// The payload hashes the server remembers are the ones it is given, which the node's agent shares:
// a film a run hashed is not hashed again for a player's range requests, nor the other way round.
func TestServeFile_RemembersHashesInTheOnesItShares(t *testing.T) {
	t.Parallel()
	movie := newFilm(t, "film.mkv")
	shared := namedfile.NewHashes()
	handler := byteserver.New([]*confine.MediaRoot{movie.root}).SharingHashes(shared).Handler()
	for range 3 {
		if got := movie.get(t, handler, movie.payloadHash, nil); got.Code != http.StatusOK {
			t.Fatalf("GET = %d; want 200", got.Code)
		}
	}
	if computed := shared.Computed(); computed != 1 {
		t.Errorf("the shared hashes computed %d hashes over three GETs; want the film's one", computed)
	}
}

func TestServeFile_HonoursRangeAndIfRange(t *testing.T) {
	t.Parallel()
	movie := newFilm(t, "film.mkv")
	handler := byteserver.New([]*confine.MediaRoot{movie.root}).Handler()
	ranged := movie.get(t, handler, movie.payloadHash, http.Header{"Range": {"bytes=10-19"}})
	if ranged.Code != http.StatusPartialContent || ranged.Body.String() != string(movie.contents[10:20]) {
		t.Errorf("Range bytes=10-19 = %d %q, want 206 %q", ranged.Code, ranged.Body.String(), movie.contents[10:20])
	}
	stale := request(t, handler, http.MethodGet, movie.target(movie.path, movie.payloadHash),
		http.Header{"Range": {"bytes=10-19"}, "If-Range": {`"another"`}})
	if stale.Code != http.StatusOK || stale.Body.Len() != len(movie.contents) {
		t.Errorf("If-Range with another ETag = %d with %d bytes, want the whole file", stale.Code, stale.Body.Len())
	}
}

func TestServeFile_RefusesAFileThatIsNoLongerTheOneAskedFor(t *testing.T) {
	t.Parallel()
	movie := newFilm(t, "film.mkv")
	handler := byteserver.New([]*confine.MediaRoot{movie.root}).Handler()
	if got := movie.get(t, handler, movie.payloadHash, nil); got.Code != http.StatusOK {
		t.Fatalf("the first GET = %d, want 200", got.Code)
	}
	other := strings.Repeat("0", len(movie.payloadHash))
	if got := movie.get(t, handler, other, nil); got.Code != http.StatusConflict {
		t.Errorf("GET naming another hash = %d, want 409", got.Code)
	}
	// Replaced in place after its payload hash was remembered: the new size makes it hashed again.
	full := filepath.Join(movie.root.Path(), movie.path)
	if err := os.WriteFile(full, []byte("a different film"), 0o600); err != nil {
		t.Fatal(err)
	}
	later := time.Unix(2_000_000_000, 0) // any time but the one it was written at
	if err := os.Chtimes(full, later, later); err != nil {
		t.Fatal(err)
	}
	if got := movie.get(t, handler, movie.payloadHash, nil); got.Code != http.StatusConflict {
		t.Errorf("GET after the file was replaced = %d, want 409", got.Code)
	}
}

func TestServeFile_NamesNothingOutsideARoot(t *testing.T) {
	t.Parallel()
	movie := newFilm(t, "films/film.mkv")
	outside := filepath.Join(filepath.Dir(movie.root.Path()), "secret.mkv")
	if err := os.WriteFile(outside, movie.contents, 0o600); err != nil {
		t.Fatal(err)
	}
	handler := byteserver.New([]*confine.MediaRoot{movie.root}).Handler()
	cases := map[string]string{
		"a path out of the root": movie.target("../secret.mkv", movie.payloadHash),
		"an absolute path":       movie.target(outside, movie.payloadHash),
		"a directory":            movie.target("films", movie.payloadHash),
		"a root it does not have": nodeproto.BytesFile{
			RootPath: filepath.Dir(movie.root.Path()), Path: []byte("secret.mkv"), PayloadHash: movie.payloadHash,
		}.Target(),
	}
	for name, target := range cases {
		if got := request(t, handler, http.MethodGet, target, nil); got.Code != http.StatusNotFound {
			t.Errorf("%s: %d, want 404", name, got.Code)
		}
	}
	for name, target := range map[string]string{
		"no hash": nodeproto.PathBytesFile + "?" + url.Values{"rootPath": {movie.root.Path()}, "path": {"eA"}}.Encode(),
		"a path not base64": nodeproto.PathBytesFile + "?" + url.Values{
			"rootPath": {movie.root.Path()}, "path": {"%%"}, "payloadHash": {movie.payloadHash},
		}.Encode(),
	} {
		got := request(t, handler, http.MethodGet, target, nil)
		if got.Code != http.StatusBadRequest || !strings.Contains(got.Body.String(), "payloadHash") {
			t.Errorf("%s: %d %q, want 400 naming the parameters, payloadHash among them", name, got.Code,
				got.Body.String())
		}
	}
}

func TestServeFile_OnlyReads(t *testing.T) {
	t.Parallel()
	movie := newFilm(t, "film.mkv")
	handler := byteserver.New([]*confine.MediaRoot{movie.root}).Handler()
	for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodDelete} {
		got := request(t, handler, method, movie.target(movie.path, movie.payloadHash), nil)
		if got.Code != http.StatusMethodNotAllowed {
			t.Errorf("%s = %d, want 405", method, got.Code)
		}
	}
}

func TestServeFile_ServesANameThatIsNotUTF8(t *testing.T) {
	t.Parallel()
	name := "caf\xe9.mkv" // Latin-1, as an old disk wrote it (D49)
	movie := newFilm(t, name)
	handler := byteserver.New([]*confine.MediaRoot{movie.root}).Handler()
	got := request(t, handler, http.MethodGet, movie.target(name, movie.payloadHash), nil)
	if got.Code != http.StatusOK {
		t.Errorf("GET a Latin-1 name = %d, want 200", got.Code)
	}
}

// storeDir is the store the tests' prepared directory holds.
const storeDir = "7/chunks-q1200k480p/0123456789abcdef"

// preparedStores is a prepared directory's shelf with a store's init and chunk 12 put in it, each with
// its record, a raw file of a run, and what a whole-film prepare left (D344); and the directory.
func preparedStores(t *testing.T) (*prepared.Shelf, string) {
	t.Helper()
	directory := t.TempDir()
	shelf := prepared.New(directory, prepared.Budget{MaxBytes: 1 << 30, DiskUsedLimitPercent: 100},
		clocktest.NewFake(time.Date(2026, 10, 31, 12, 0, 0, 0, time.UTC)), slog.New(slog.DiscardHandler))
	quality := nodeproto.ChunkStream{Kind: nodeproto.StreamQuality, BitRateKbps: 1200, Height: 480}
	rawPath, err := shelf.OpenStore(t.Context(), nodeproto.StoreManifest{StoreDir: storeDir, Stream: quality})
	if err != nil {
		t.Fatal(err)
	}
	for name, contents := range map[string]string{"init.mp4": "init", "00012.m4s": "the twelfth chunk"} {
		if err := shelf.PutFile(storeDir, name, []byte(contents)); err != nil {
			t.Fatal(err)
		}
	}
	for name, contents := range map[string]string{
		"7/remux/0123456789abcdef/master.m3u8":                 "#EXTM3U\n",
		"7/remux/0123456789abcdef/audio0-boost/seg00001.m4s":   "segment",
		"7/remux/0123456789abcdef/video/init_0.mp4":            "init",
		"7/remux/0123456789abcdef/notes.txt":                   "not a rendition's",
		storeDir + "/" + filepath.Base(rawPath) + "/00013.mp4": "a raw file",
	} {
		full := filepath.Join(directory, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(full), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(full, []byte(contents), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return shelf, directory
}

// A store's init and chunks are served, and counted a use of the store; its manifest, its raw files,
// what a whole-film prepare left and any other name are not (D247 §10, D344 §1).
func TestServeStoreFile_ServesAStoresInitAndChunksAndNothingElse(t *testing.T) {
	t.Parallel()
	var served []string
	shelf, _ := preparedStores(t)
	handler := byteserver.New(nil).ServingStores(shelf).OnStoreServed(func(dir string) {
		served = append(served, dir)
	}).Handler()
	const store = nodeproto.PathBytesChunks + "7/chunks-q1200k480p/0123456789abcdef/"
	for name, want := range map[string]string{"init.mp4": "video/mp4", "00012.m4s": "video/iso.segment"} {
		got := request(t, handler, http.MethodGet, store+name, nil)
		if got.Code != http.StatusOK || got.Header().Get("Content-Type") != want {
			t.Errorf("%s: %d %q, want 200 %s", name, got.Code, got.Header().Get("Content-Type"), want)
		}
	}
	for _, name := range []string{
		store + "store.json", store + "00012.m4s.sum", store + "raw-1/00013.mp4", store + "00013.m4s",
		nodeproto.PathBytesChunks + "7/remux/0123456789abcdef/master.m3u8",
	} {
		if got := request(t, handler, http.MethodGet, name, nil); got.Code != http.StatusNotFound {
			t.Errorf("%s: %d, want 404", name, got.Code)
		}
	}
	if want := []string{storeDir, storeDir}; !slices.Equal(served, want) {
		t.Errorf("served %v, want the store twice, for its init and its chunk", served)
	}
	// A path with .. is only ever redirected to its cleaned form, which is then judged as above.
	for _, name := range []string{
		"7/chunks-q1200k480p/../chunks-q1200k480p/0123456789abcdef/init.mp4", "7/remux/../../../etc/passwd",
	} {
		if got := request(t, handler, http.MethodGet, nodeproto.PathBytesChunks+name, nil); got.Code == http.StatusOK {
			t.Errorf("%s was served", name)
		}
	}
	if got := request(t, byteserver.New(nil).Handler(), http.MethodGet, store+"00012.m4s", nil); got.Code !=
		http.StatusNotFound {
		t.Errorf("a node with no prepared directory: %d, want 404", got.Code)
	}
}

// A chunk is served only once its size and every byte are what its record says: one truncated, with
// a byte flipped or with its record unreadable is a 404, as one not made yet, which the core makes
// again, and not one of its bytes is sent; it is dropped, so a chunk made again is served (D392 §4).
func TestServeStoreFile_ServesNoChunkThatIsNotWhatItsRecordSays(t *testing.T) {
	t.Parallel()
	chunk := nodeproto.PathBytesChunks + storeDir + "/00012.m4s"
	for name, damage := range map[string]struct{ file, contents string }{
		"truncated":                  {"00012.m4s", "the"},
		"a byte flipped":             {"00012.m4s", "the twelfth chunK"},
		"with its record unreadable": {"00012.m4s.sum", "not a record"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			shelf, directory := preparedStores(t)
			handler := byteserver.New(nil).ServingStores(shelf).Handler()
			path := filepath.Join(directory, filepath.FromSlash(storeDir), damage.file)
			if err := os.WriteFile(path, []byte(damage.contents), 0o600); err != nil {
				t.Fatal(err)
			}
			got := request(t, handler, http.MethodGet, chunk, nil)
			if got.Code != http.StatusNotFound || strings.Contains(got.Body.String(), "twelfth") {
				t.Errorf("a chunk %s: %d %q; want a 404 and none of its bytes", name, got.Code, got.Body.String())
			}
			if err := shelf.PutFile(storeDir, "00012.m4s", []byte("made again")); err != nil {
				t.Fatal(err)
			}
			if got := request(t, handler, http.MethodGet, chunk, nil); got.Code != http.StatusOK ||
				got.Body.String() != "made again" {
				t.Errorf("a chunk made again: %d %q; want it served", got.Code, got.Body.String())
			}
		})
	}
}

// heldResults holds results by token, as agent.HeldResults does.
type heldResults map[string][]byte

func (held heldResults) Result(token string) ([]byte, bool) {
	encoded, found := held[token]
	return encoded, found
}

// A result the node holds, too large to post, is served whole by its attempt's token, and nothing
// is for a token it does not hold (D234 §5).
func TestServeResult_ServesAHeldResultByItsTokenAndNothingElse(t *testing.T) {
	t.Parallel()
	held := heldResults{"a5": []byte(`{"jobId":5}`)}
	handler := byteserver.New(nil).ServingResults(held).Handler()
	served := request(t, handler, http.MethodGet, nodeproto.PathBytesResult+"a5", nil)
	if served.Code != http.StatusOK || served.Body.String() != `{"jobId":5}` ||
		served.Header().Get("Content-Type") != "application/json" {
		t.Errorf("the held result: %d %q, want it whole as JSON", served.Code, served.Body.String())
	}
	if unknown := request(t, handler, http.MethodGet, nodeproto.PathBytesResult+"a6", nil); unknown.Code !=
		http.StatusNotFound {
		t.Errorf("a token held nothing for: %d, want 404", unknown.Code)
	}
	servingNone := byteserver.New(nil).Handler()
	if none := request(t, servingNone, http.MethodGet, nodeproto.PathBytesResult+"a5", nil); none.Code !=
		http.StatusNotFound {
		t.Errorf("a server serving no results: %d, want 404", none.Code)
	}
}

// A file whose root holds a reading that has not returned, its disk not answering, is answered 504
// at once, naming the root, which the core makes unavailable; a file its gate lets through is served
// as before (D233 §10; staging, 2026-10-21).
func TestServeFile_AFileOnARootWhoseDiskDoesNotAnswerIs504NamingTheRoot(t *testing.T) {
	t.Parallel()
	movie := newFilm(t, "Film (1999).mkv")
	gate := diskwatch.NewGate(clocktest.NewFake(time.Date(2026, 10, 21, 12, 0, 0, 0, time.UTC)))
	handler := byteserver.New([]*confine.MediaRoot{movie.root}).WatchingOpens(gate, time.Minute).Handler()
	if served := movie.get(t, handler, movie.payloadHash, nil); served.Code != http.StatusOK {
		t.Fatalf("GET through an open gate = %d, want 200", served.Code)
	}
	release, isHeld := gate.Hold(movie.root.Path(), movie.root.Path()+"/other.mkv")
	if !isHeld {
		t.Fatal("the root could not be held")
	}
	t.Cleanup(release)
	stalled := movie.get(t, handler, movie.payloadHash, nil)
	if stalled.Code != http.StatusGatewayTimeout ||
		stalled.Header().Get(nodeproto.HeaderStalledRoot) != movie.root.Path() {
		t.Errorf("GET on a stuck root = %d, root %q; want 504 naming %s", stalled.Code,
			stalled.Header().Get(nodeproto.HeaderStalledRoot), movie.root.Path())
	}
}

// A file whose disk fails the read as a network share mounted to give up does is answered 504
// naming its root, as one whose disk does not answer is (D233 §10).
func TestServeFile_AFileItsDiskFailsIs504NamingTheRoot(t *testing.T) {
	t.Parallel()
	movie := newFilm(t, "Film (1999).mkv")
	gate := diskwatch.NewGate(clocktest.NewFake(time.Date(2026, 10, 21, 12, 0, 0, 0, time.UTC)))
	handler := byteserver.New([]*confine.MediaRoot{movie.root}).WatchingOpens(gate, time.Minute).
		OpeningWith(func(map[string]*confine.MediaRoot, nodeproto.BytesFile) (*os.File, fs.FileInfo, error) {
			return nil, nil, &fs.PathError{Op: "open", Path: movie.path, Err: syscall.EIO}
		}).Handler()
	failed := movie.get(t, handler, movie.payloadHash, nil)
	if failed.Code != http.StatusGatewayTimeout ||
		failed.Header().Get(nodeproto.HeaderStalledRoot) != movie.root.Path() {
		t.Errorf("GET of a file its disk failed = %d, root %q; want 504 naming %s", failed.Code,
			failed.Header().Get(nodeproto.HeaderStalledRoot), movie.root.Path())
	}
}

// A refused open is logged with its reason, its root by the core's id of it and the payload hash it
// was asked by: at info for a file that is not the one asked for, at warn for a disk that fails, and
// the root's and the file's paths only at debug (proposals-2026-12-02 E1). A player's "it just spun"
// left nothing in the node's log (the logging drill of 2026-12-01, report 2).
func TestServeFile_LogsARefusedOpenWithItsReasonAndNoPathAboveDebug(t *testing.T) {
	t.Parallel()
	movie := newFilm(t, "film.mkv")
	logs := &testutil.Log{}
	logger := slog.New(slog.NewJSONHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	fake := clocktest.NewFake(time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC))
	isFailing := false
	folders := folderid.New()
	folders.Take([]nodeproto.FolderName{{ID: 5, Path: movie.root.Path()}})
	handler := byteserver.New([]*confine.MediaRoot{movie.root}).LoggingTo(logger, fake).NamingFolders(folders).
		OpeningWith(func(
			roots map[string]*confine.MediaRoot, named nodeproto.BytesFile,
		) (*os.File, fs.FileInfo, error) {
			if isFailing {
				return nil, nil, &fs.PathError{Op: "open", Path: movie.path, Err: syscall.EIO}
			}
			return namedfile.NewHashes().OpenNamed(roots, named)
		}).Handler()
	other := strings.Repeat("0", len(movie.payloadHash))
	if got := movie.get(t, handler, other, nil); got.Code != http.StatusConflict {
		t.Fatalf("GET naming another hash = %d, want 409", got.Code)
	}
	isFailing = true
	if got := movie.get(t, handler, movie.payloadHash, nil); got.Code != http.StatusGatewayTimeout {
		t.Fatalf("GET of a file its disk failed = %d, want 504", got.Code)
	}
	logged := logs.String()
	var refusals []string
	for _, line := range testutil.LinesWith(logged, "fileOpenRefused") {
		if !strings.Contains(line, `"level":"DEBUG"`) {
			refusals = append(refusals, line)
		}
	}
	if len(refusals) != 2 {
		t.Fatalf("%d refusals logged above debug, want 2:\n%s", len(refusals), logged)
	}
	for index, check := range []struct{ level, status, reason, payloadHash string }{
		{`"level":"INFO"`, `"status":409`, `"reason":"changed"`, other},
		{`"level":"WARN"`, `"status":504`, `"reason":"diskStalled"`, movie.payloadHash},
	} {
		line := refusals[index]
		for _, want := range []string{
			check.level, check.status, check.reason, `"payloadHash":"` + check.payloadHash + `"`, `"rootId":5,`,
		} {
			if !strings.Contains(line, want) {
				t.Errorf("the refusal's line has no %s: %s", want, line)
			}
		}
	}
	for line := range strings.Lines(logged) {
		if (strings.Contains(line, "film.mkv") || strings.Contains(line, `"rootPath"`)) &&
			!strings.Contains(line, `"level":"DEBUG"`) {
			t.Errorf("a line above debug names the file's path or its root's: %s", line)
		}
	}
	if !strings.Contains(logged, `"path":"film.mkv"`) {
		t.Errorf("no debug line names the file refused:\n%s", logged)
	}
}

// A refused open names the core's id of the file asked for, so the node's line joins the core's of
// the same read (proposals-2026-12-02 E4).
func TestServeFile_LogsARefusedOpenWithTheFilesID(t *testing.T) {
	t.Parallel()
	movie := newFilm(t, "film.mkv")
	logs := &testutil.Log{}
	logger := slog.New(slog.NewJSONHandler(logs, &slog.HandlerOptions{Level: slog.LevelInfo}))
	fake := clocktest.NewFake(time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC))
	handler := byteserver.New([]*confine.MediaRoot{movie.root}).LoggingTo(logger, fake).Handler()
	other := strings.Repeat("0", len(movie.payloadHash))
	target := movie.target(movie.path, other) + "&" + nodeproto.QueryFileID + "=41"
	if got := request(t, handler, http.MethodGet, target, nil); got.Code != http.StatusConflict {
		t.Fatalf("GET naming another hash = %d, want 409", got.Code)
	}
	if line := testutil.LineWith(t, logs.String(), "fileOpenRefused"); !strings.Contains(line, `"fileId":41`) {
		t.Errorf("the refusal's line names no file id 41: %q", line)
	}
}
