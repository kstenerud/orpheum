// SPDX-License-Identifier: AGPL-3.0-or-later

package byteserver_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/byteserver"
	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/diskwatch"
	"github.com/kstenerud/orpheum/internal/node/nodetest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// folderNames asks handler for the page of folder names after cursor, limit of them at most.
func folderNames(t *testing.T, handler http.Handler, cursor string, limit int) (int, nodeproto.FolderNamesPage) {
	t.Helper()
	recorder := request(t, handler, http.MethodGet,
		nodeproto.FolderNamesRequest{Cursor: cursor, Limit: limit}.Target(), nil)
	var page nodeproto.FolderNamesPage
	if recorder.Code == http.StatusOK {
		if err := json.Unmarshal(recorder.Body.Bytes(), &page); err != nil {
			t.Fatal(err)
		}
	}
	return recorder.Code, page
}

// makeFolders makes each of folders inside directory.
func makeFolders(t *testing.T, directory string, folders ...string) {
	t.Helper()
	for _, folder := range folders {
		if err := os.MkdirAll(filepath.Join(directory, folder), 0o700); err != nil {
			t.Fatal(err)
		}
	}
}

// searchedTree is a root holding a root of its own and the node's system folder, beside folders the
// search gives and those it leaves out; and its paths, as one page gives them.
func searchedTree(t *testing.T) (roots []*confine.MediaRoot, system string, want []string) {
	t.Helper()
	directory := t.TempDir()
	deep := strings.Repeat("d/", 33)
	makeFolders(t, directory, "Films/Metropolis/Extras", "Films/Arkon", "Films/.cache/inside", "Films/Sample",
		"Films/Arkon/VIDEO_TS", "Films/@eaDir", "Shows/Arkon", "system/state", "a b", "Zed", "deep/"+deep)
	if err := os.Symlink(filepath.Join(directory, "Films"), filepath.Join(directory, "linked")); err != nil {
		t.Fatal(err)
	}
	outer := nodetest.OpenMediaRoot(t, directory)
	inner := nodetest.OpenMediaRoot(t, filepath.Join(directory, "Shows"))
	system = filepath.Join(directory, "system")
	systemRoot := nodetest.OpenMediaRoot(t, system)
	want = []string{directory}
	for _, folder := range []string{
		"Films", "Films/Arkon", "Films/Metropolis", "Films/Metropolis/Extras", "Zed", "a b",
	} {
		want = append(want, filepath.Join(directory, folder))
	}
	for level := range 32 { // a root's folders 32 levels deep at most: deep is 1
		want = append(want, filepath.Join(directory, "deep", strings.Repeat("d/", level)))
	}
	want = append(want, inner.Path(), filepath.Join(inner.Path(), "Arkon"))
	return []*confine.MediaRoot{inner, systemRoot, outer}, system, want
}

// The search gives each root walked and then its folders depth first, names in byte order: no link,
// no hidden folder, none a scan skips, none more than 32 levels deep, and no root inside it, which is
// walked as itself after it, or not at all as the node's system folder is (file-picker.md §6).
func TestServeFolderNames_GivesTheRootsAndTheirFoldersDepthFirstInByteOrder(t *testing.T) {
	t.Parallel()
	roots, system, want := searchedTree(t)
	handler := byteserver.New(roots).WalkingFolders(system).Handler()
	status, page := folderNames(t, handler, "", 0)
	if status != http.StatusOK || !page.IsDone || page.IsWaiting || page.UnreadCount != 0 {
		t.Fatalf("the one page = %d %+v; want it done", status, page)
	}
	if !slices.Equal(page.Paths, want) {
		t.Errorf("the paths =\n%s\nwant\n%s", strings.Join(page.Paths, "\n"), strings.Join(want, "\n"))
	}
}

// Resumed from the last path each page gave, keeping nothing between pages, the walk gives every path
// once, in order, whatever the page's size (file-picker.md §6).
func TestServeFolderNames_ResumesFromTheLastPathGivenAtEveryPageSize(t *testing.T) {
	t.Parallel()
	roots, system, want := searchedTree(t)
	handler := byteserver.New(roots).WalkingFolders(system).Handler()
	for limit := 1; limit <= len(want); limit++ {
		var got []string
		cursor := ""
		for pages := 0; ; pages++ {
			status, page := folderNames(t, handler, cursor, limit)
			if status != http.StatusOK || len(page.Paths) > limit || pages > len(want) {
				t.Fatalf("limit %d: a page = %d %+v", limit, status, page)
			}
			got = append(got, page.Paths...)
			if page.IsDone {
				break
			}
			cursor = page.NextCursor
		}
		if !slices.Equal(got, want) {
			t.Errorf("limit %d: the paths =\n%s\nwant\n%s", limit, strings.Join(got, "\n"), strings.Join(want, "\n"))
		}
	}
}

// A cursor whose folder has gone goes on with the folder after it; one no root walked holds is
// refused, as is one not a clean path, or a limit past the most (file-picker.md §6, D107).
func TestServeFolderNames_GoesOnPastAGoneCursorAndRefusesOneOutside(t *testing.T) {
	t.Parallel()
	directory := t.TempDir()
	makeFolders(t, directory, "Films/Arkon", "Films/Metropolis")
	handler := byteserver.New([]*confine.MediaRoot{nodetest.OpenMediaRoot(t, directory)}).Handler()
	status, page := folderNames(t, handler, filepath.Join(directory, "Films", "Gone"), 0)
	if want := []string{filepath.Join(directory, "Films", "Metropolis")}; status != http.StatusOK ||
		!slices.Equal(page.Paths, want) || !page.IsDone {
		t.Errorf("after a gone folder = %d %+v; want %v and done", status, page, want)
	}
	if status, _ := folderNames(t, handler, t.TempDir(), 0); status != http.StatusNotFound {
		t.Errorf("a cursor outside the roots = %d; want 404", status)
	}
	if status, _ := folderNames(t, handler, directory+"/Films/../..", 0); status != http.StatusBadRequest {
		t.Errorf("a cursor not clean = %d; want 400", status)
	}
	if status, _ := folderNames(t, handler, "", nodeproto.FolderNamesMost+1); status != http.StatusBadRequest {
		t.Errorf("a limit past the most = %d; want 400", status)
	}
}

// heldReads is a disk whose reads of one folder wait for the test, counting them.
type heldReads struct {
	held     string
	release  chan struct{}
	started  chan struct{}
	once     sync.Once
	asks     atomic.Int32
	contents func(root *confine.MediaRoot, relative string, includesFiles bool) (confine.FolderContents, error)
}

// newHeldReads holds reads of held until release closes or ctx ends.
func newHeldReads(ctx context.Context, held string) *heldReads {
	reads := &heldReads{held: held, release: make(chan struct{}), started: make(chan struct{})}
	reads.contents = func(root *confine.MediaRoot, relative string, files bool) (confine.FolderContents, error) {
		if relative == reads.held {
			reads.asks.Add(1)
			reads.once.Do(func() { close(reads.started) })
			select {
			case <-reads.release:
			case <-ctx.Done():
			}
		}
		return root.Contents(relative, files)
	}
	return reads
}

// heldSearch is a server over a root holding Films/Arkon whose read of Films waits for the test, its
// pages timed by a fake clock.
type heldSearch struct {
	server    *byteserver.Server
	handler   http.Handler
	reads     *heldReads
	walkClock *clocktest.Fake
	films     string
}

func newHeldSearch(t *testing.T) heldSearch {
	t.Helper()
	directory := t.TempDir()
	makeFolders(t, directory, "Films/Arkon")
	search := heldSearch{
		reads:     newHeldReads(t.Context(), "Films"),
		walkClock: clocktest.NewFake(time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC)),
		films:     filepath.Join(directory, "Films"),
	}
	search.server = byteserver.New([]*confine.MediaRoot{nodetest.OpenMediaRoot(t, directory)}).
		ReadingContentsWith(search.reads.contents).WalkingFoldersBy(search.walkClock)
	search.handler = search.server.Handler()
	if status, page := folderNames(t, search.handler, "", 2); status != http.StatusOK ||
		!slices.Equal(page.Paths, []string{directory, search.films}) {
		t.Fatalf("the first page = %d %+v", status, page)
	}
	return search
}

// waitingPages asks askers pages after Films at once, steps their deadline past, and returns them.
func (search heldSearch) waitingPages(t *testing.T, askers int) []nodeproto.FolderNamesPage {
	t.Helper()
	answered := make(chan nodeproto.FolderNamesPage, askers)
	for range askers {
		go func() {
			_, page := folderNames(t, search.handler, search.films, 0)
			answered <- page
		}()
	}
	testutil.Receive(t, search.reads.started, "the held read's start")
	if !search.walkClock.AwaitArmed(t.Context(), askers) {
		t.Fatal("the pages never armed their deadlines")
	}
	search.walkClock.Advance(time.Second)
	pages := make([]nodeproto.FolderNamesPage, 0, askers)
	for range askers {
		pages = append(pages, testutil.Receive(t, answered, "a waiting page"))
	}
	return pages
}

// A folder's read not answering is shared, one read however many pages ask, and outlives them: a page
// that got no further says it is waiting, giving no path, with the cursor it was asked
// (file-picker.md §6).
func TestServeFolderNames_ASlowReadIsOneSharedReadAndAPageWaitingOnItSaysSo(t *testing.T) {
	t.Parallel()
	search := newHeldSearch(t)
	defer close(search.reads.release)
	const askers = 20
	for _, page := range search.waitingPages(t, askers) {
		if !page.IsWaiting || len(page.Paths) != 0 || page.NextCursor != search.films || page.IsDone {
			t.Errorf("a page waiting on the read = %+v; want it waiting, no path, its cursor %s", page, search.films)
		}
	}
	if asks := search.reads.asks.Load(); asks != 1 {
		t.Errorf("the held folder was read %d times by %d pages; want once", asks, askers)
	}
}

// A read's answer that came after every page asking gave up is kept for the page that takes it, and
// for 30 seconds at most (file-picker.md §6).
func TestServeFolderNames_AFinishedReadsAnswerIsKeptForThePageAfter30SecondsAtMost(t *testing.T) {
	t.Parallel()
	for _, check := range []struct {
		after     time.Duration
		wantReads int32
	}{{29 * time.Second, 1}, {30 * time.Second, 2}} {
		search := newHeldSearch(t)
		search.waitingPages(t, 1)
		answered := search.server.WalkReadAnswered(search.films)
		close(search.reads.release)
		testutil.Receive(t, answered, "the held read's answer")
		search.walkClock.Advance(check.after)
		_, page := folderNames(t, search.handler, search.films, 0)
		if want := []string{filepath.Join(search.films, "Arkon")}; !slices.Equal(page.Paths, want) {
			t.Errorf("%v after the answer: the page = %+v; want %v", check.after, page, want)
		}
		if asks := search.reads.asks.Load(); asks != check.wantReads {
			t.Errorf("%v after the answer: the folder was read %d times; want %d", check.after, asks, check.wantReads)
		}
	}
}

// A folder's read past its window is counted once as not searched and ends its root's walk, the next
// root walked after it, and it never marks the disk stuck, so a film's open there goes on (D881 §2).
func TestServeFolderNames_AStalledReadEndsItsRootsWalkAndLeavesTheDiskOpen(t *testing.T) {
	t.Parallel()
	directory, other := t.TempDir(), t.TempDir()
	makeFolders(t, directory, "Films/Arkon", "Shows")
	makeFolders(t, other, "Metropolis")
	reads := newHeldReads(t.Context(), "Films")
	defer close(reads.release)
	gateClock := clocktest.NewFake(time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC))
	gate := diskwatch.NewGate(gateClock)
	root := nodetest.OpenMediaRoot(t, directory)
	handler := byteserver.New([]*confine.MediaRoot{root, nodetest.OpenMediaRoot(t, other)}).
		ReadingContentsWith(reads.contents).WatchingOpens(gate, time.Minute).
		WalkingFoldersBy(clocktest.NewFake(time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC))).Handler()
	films := filepath.Join(directory, "Films")
	answered := make(chan nodeproto.FolderNamesPage, 1)
	go func() {
		_, page := folderNames(t, handler, films, 0)
		answered <- page
	}()
	testutil.Receive(t, reads.started, "the held read's start")
	if !gateClock.AwaitArmed(t.Context(), 1) {
		t.Fatal("the read's window was never armed")
	}
	gateClock.Advance(byteserver.FolderSearchReadWindow)
	page := testutil.Receive(t, answered, "the page past the stall")
	// The temporary folders are made in order, so the root after the stalled one is the other.
	if want := []string{other, filepath.Join(other, "Metropolis")}; page.UnreadCount != 1 || !page.IsDone ||
		!slices.Equal(page.Paths, want) {
		t.Errorf("the page past a stalled read = %+v; want it counted once, then %v", page, want)
	}
	if _, isStuck := gate.IsStuck(directory, directory); isStuck {
		t.Error("the stalled search's read marked its disk stuck; want it left open")
	}
	_, err := diskwatch.Run(t.Context(), gate, diskwatch.Operation{Root: directory, Path: films, Window: time.Minute},
		func() (bool, error) { return true, nil }, func(bool) {})
	if errors.Is(err, diskwatch.ErrStalled) {
		t.Errorf("a film's open beside the stalled read = %v; want it run", err)
	}
	_, again := folderNames(t, handler, films, 0)
	if asks := reads.asks.Load(); asks != 1 || again.UnreadCount != 1 {
		t.Errorf("asked again while it is stuck: %d reads, %+v; want the one stalled read, counted", asks, again)
	}
}
