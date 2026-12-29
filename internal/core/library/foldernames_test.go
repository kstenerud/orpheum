// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"errors"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// fakeFolderNamer answers pages of the folder search as a node's byte socket would, holding each ask
// of a node in held until it is released, or failing as failure says.
type fakeFolderNamer struct {
	mutex sync.Mutex
	// asked are the pages asked for, by node id. Guarded by mutex.
	asked map[int64][]nodeproto.FolderNamesRequest
	// held, where set, are the nodes whose asks wait for release, signalling started.
	held    map[int64]bool
	started chan int64
	release chan struct{}
	// failure, where set, is every ask's at once; isGone waits until the ask's context ends.
	failure error
	isGone  bool
}

func (namer *fakeFolderNamer) FolderNames(
	ctx context.Context, nodeID int64, request nodeproto.FolderNamesRequest,
) (nodeproto.FolderNamesPage, error) {
	namer.mutex.Lock()
	if namer.asked == nil {
		namer.asked = map[int64][]nodeproto.FolderNamesRequest{}
	}
	namer.asked[nodeID] = append(namer.asked[nodeID], request)
	isHeld := namer.held[nodeID]
	namer.mutex.Unlock()
	switch {
	case namer.failure != nil:
		return nodeproto.FolderNamesPage{}, namer.failure
	case namer.isGone:
		<-ctx.Done()
		return nodeproto.FolderNamesPage{}, ctx.Err()
	case isHeld:
		select {
		case namer.started <- nodeID:
		case <-ctx.Done():
			return nodeproto.FolderNamesPage{}, ctx.Err()
		}
		select {
		case <-namer.release:
		case <-ctx.Done():
			return nodeproto.FolderNamesPage{}, ctx.Err()
		}
	}
	return nodeproto.FolderNamesPage{Paths: []string{"/media/films"}, NextCursor: "/media/films"}, nil
}

// asksOf are the pages asked of the node.
func (namer *fakeFolderNamer) asksOf(nodeID int64) []nodeproto.FolderNamesRequest {
	namer.mutex.Lock()
	defer namer.mutex.Unlock()
	return slices.Clone(namer.asked[nodeID])
}

// A page of the folder search is asked of its node only from the start or from a cursor one of its
// roots holds by a clean path, and only of a node connected (file-picker.md §6).
func TestAdmin_AsksForTheFolderSearchOnlyFromACursorInsideTheNodesRoots(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	nodes := &fakeNodes{id: world.nodeID, roots: []string{"/media"}}
	admin := NewAdmin(world.database, world.clock, nodes, nodes, retirementOf(&fakeWork{}))
	namer := &fakeFolderNamer{}
	admin.NameFoldersThrough(namer)
	for _, cursor := range []string{"", "/media/films"} {
		asked := nodeproto.FolderNamesRequest{Cursor: cursor, Limit: 7}
		page, err := admin.FolderNames(t.Context(), "local", asked)
		if err != nil || !slices.Equal(page.Paths, []string{"/media/films"}) {
			t.Errorf("a page from %q: %+v, %v; want the node's", cursor, page, err)
		}
	}
	for _, outside := range []string{"/etc", "/media/../etc", "/media/films/", "media"} {
		_, err := admin.FolderNames(t.Context(), "local", nodeproto.FolderNamesRequest{Cursor: outside})
		if !errors.Is(err, ErrNotANodeRoot) {
			t.Errorf("a page from %q: %v, want ErrNotANodeRoot", outside, err)
		}
	}
	if _, err := admin.FolderNames(t.Context(), "away", nodeproto.FolderNamesRequest{}); !errors.Is(err,
		ErrNodeNotConnected) {
		t.Errorf("a node not connected: %v, want ErrNodeNotConnected", err)
	}
	want := []nodeproto.FolderNamesRequest{{Limit: 7}, {Cursor: "/media/films", Limit: 7}}
	if got := namer.asksOf(world.nodeID); !slices.Equal(got, want) {
		t.Errorf("the node was asked for %+v; want %+v alone", got, want)
	}
}

// One page of the folder search runs at a time on a node: another waits its turn five seconds and is
// then waiting, with the cursor it was asked, never asked of the node; another node's runs meanwhile
// (file-picker.md §6).
func TestAdmin_RunsOnePageOfTheFolderSearchAtATimeOnANode(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	nodes := &fakeNodes{id: world.nodeID, roots: []string{"/media"}, others: map[string]*fakeNodes{
		"loft": {id: world.nodeID + 1, roots: []string{"/loft"}},
	}}
	// A clock of the test's own, so that the one timer armed is the waiting page's.
	turns := clocktest.NewFake(time.Unix(0, 0))
	admin := NewAdmin(world.database, turns, nodes, nodes, retirementOf(&fakeWork{}))
	namer := &fakeFolderNamer{
		held: map[int64]bool{world.nodeID: true}, started: make(chan int64), release: make(chan struct{}),
	}
	admin.NameFoldersThrough(namer)
	first := make(chan error, 1)
	go func() {
		_, err := admin.FolderNames(t.Context(), "local", nodeproto.FolderNamesRequest{})
		first <- err
	}()
	testutil.Receive(t, namer.started, "the first page to reach the node")
	if _, err := admin.FolderNames(t.Context(), "loft", nodeproto.FolderNamesRequest{}); err != nil {
		t.Errorf("another node's page while the first runs: %v", err)
	}
	second := make(chan nodeproto.FolderNamesPage, 1)
	go func() {
		page, err := admin.FolderNames(t.Context(), "local", nodeproto.FolderNamesRequest{Cursor: "/media/a"})
		if err != nil {
			t.Errorf("a page waiting its turn: %v", err)
		}
		second <- page
	}()
	if !turns.AwaitArmed(t.Context(), 1) {
		t.Fatal("the second page never waited its turn")
	}
	turns.Advance(folderNamesTurnWait - time.Millisecond)
	select {
	case page := <-second:
		t.Fatalf("the second page answered %+v before its five seconds", page)
	default:
	}
	turns.Advance(time.Millisecond)
	page := testutil.Receive(t, second, "the second page past its turn's wait")
	if !page.IsWaiting || page.NextCursor != "/media/a" || len(page.Paths) != 0 || page.IsDone {
		t.Errorf("a page past its turn's wait: %+v; want waiting, with the cursor asked", page)
	}
	close(namer.release)
	if err := testutil.Receive(t, first, "the first page once released"); err != nil {
		t.Errorf("the first page: %v", err)
	}
	if got := len(namer.asksOf(world.nodeID)); got != 1 {
		t.Errorf("the node was asked %d pages; want the first alone", got)
	}
	namer.mutex.Lock()
	namer.held = nil // the next page is answered at once
	namer.mutex.Unlock()
	if _, err := admin.FolderNames(t.Context(), "local", nodeproto.FolderNamesRequest{}); err != nil {
		t.Errorf("a page once the first ended: %v", err)
	}
}

// A node that does not answer a page within its wait, or fails it, is not answering (file-picker.md §6).
func TestAdmin_ANodeThatDoesNotAnswerAPageOfTheFolderSearchIsNotAnswering(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	nodes := &fakeNodes{id: world.nodeID, roots: []string{"/media"}}
	admin := NewAdmin(world.database, world.clock, nodes, nodes, retirementOf(&fakeWork{}))
	namer := &fakeFolderNamer{isGone: true}
	admin.NameFoldersThrough(namer)
	admin.folderNamesWait = time.Millisecond // the fake waits until the wait ends it
	if _, err := admin.FolderNames(t.Context(), "local", nodeproto.FolderNamesRequest{}); !errors.Is(err,
		ErrNodeNotAnswering) {
		t.Errorf("a node that does not answer: %v, want ErrNodeNotAnswering", err)
	}
	namer.isGone, namer.failure = false, errors.New("the node answered 500 Internal Server Error")
	if _, err := admin.FolderNames(t.Context(), "local", nodeproto.FolderNamesRequest{}); !errors.Is(err,
		ErrNodeNotAnswering) {
		t.Errorf("a node that fails the page: %v, want ErrNodeNotAnswering", err)
	}
	if folderNamesWait != 10*time.Second {
		t.Errorf("the core waits %v for a page; want ten seconds, past the node's one-second page", folderNamesWait)
	}
}
