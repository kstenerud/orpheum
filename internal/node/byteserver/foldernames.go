// SPDX-License-Identifier: AGPL-3.0-or-later

package byteserver

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"net/url"
	pathpkg "path"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/diskwatch"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/pathtree"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/platform/videofile"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// The folder search's times (file-picker.md §6): how long one folder's read may take before it is
// answered as not answering, shorter than a file's open has, and never marking its disk stuck (D881
// §2); how long a page walks; and how long a finished read's answer waits for the page that takes it.
const (
	folderSearchReadWindow = 5 * time.Second
	folderSearchPageTime   = time.Second
	folderSearchAnswerKept = 30 * time.Second
)

// folderSearchDepthMost is how many levels below its root the search gives a folder at most.
const folderSearchDepthMost = 32

// WalkingFolders has the folder search pass over notWalked, folders the node keeps for itself (its
// system folder) though they are among its roots: never walked, and passed over in the walk of a root
// holding them (file-picker.md §6).
func (server *Server) WalkingFolders(notWalked ...string) *Server {
	server.notWalked = notWalked
	return server
}

// walkRead is one folder's read for the folder search, shared by its path between the pages that
// ask while it runs, and outliving the page that started it.
type walkRead struct {
	// answered closes once the read is answered: its folders, its error, or stalled.
	answered chan struct{}
	folders  []string
	err      error
	// isStalled says the read was answered as not answering: past its window, or not run while its
	// disk is stuck on another.
	isStalled bool
	// returnedAt is when the read returned, zero while it still runs: a stalled read stays, so a
	// disk not answering holds one thread for the search however often it is asked.
	returnedAt time.Time
}

// walkReads are the folder search's reads by path: those running, and those finished whose answer
// no page has taken yet, folderSearchAnswerKept at most.
type walkReads struct {
	mutex  sync.Mutex
	byPath map[string]*walkRead
}

// serveFolderNames answers nodeproto.PathBytesFolderNames: a page of the paths of the folders in the
// node's roots, after the cursor, for an admin's folder search (file-picker.md §6). It keeps nothing
// between pages but the folders' reads, each through the disk gate with a window of its own, which
// outlive the page that asked; a page waits on one folderSearchPageTime at most.
func (server *Server) serveFolderNames(writer http.ResponseWriter, request *http.Request) {
	asked, err := folderNamesRequestOf(request.URL.Query())
	if err != nil {
		http.Error(writer, err.Error(), http.StatusBadRequest)
		return
	}
	walk := server.newFolderWalk(request.Context().Done(), asked.Limit)
	if asked.Cursor != "" && walk.rootHolding(asked.Cursor) < 0 {
		http.Error(writer, "the cursor is not one of this node's searched folders or inside one", http.StatusNotFound)
		return
	}
	page := walk.page(request.Context(), asked.Cursor)
	if server.logger != nil {
		server.logger.DebugContext(request.Context(), "walked a page of the folder search",
			slogx.EventKey, "nodeFolderNamesWalked", "cursor", asked.Cursor, "pathCount", len(page.Paths),
			"unreadCount", page.UnreadCount, "isDone", page.IsDone, "isWaiting", page.IsWaiting)
	}
	encoded, err := json.Marshal(page)
	if err != nil {
		http.Error(writer, err.Error(), http.StatusInternalServerError)
		return
	}
	writer.Header().Set("Content-Type", "application/json")
	// The node's own JSON, on its private socket, to the core: a core that hung up asks again.
	_, _ = writer.Write(encoded) //nolint:errcheck // as above
}

// folderNamesRequestOf is the request a page's query says, nodeproto.FolderNamesRequest.Target's
// inverse: a cursor that is a clean path in UTF-8, and a limit from 1 to nodeproto.FolderNamesMost.
func folderNamesRequestOf(query url.Values) (nodeproto.FolderNamesRequest, error) {
	asked := nodeproto.FolderNamesRequest{Cursor: query.Get(nodeproto.QueryCursor), Limit: nodeproto.FolderNamesMost}
	if asked.Cursor != "" && (!utf8.ValidString(asked.Cursor) || !pathtree.IsClean(asked.Cursor)) {
		return nodeproto.FolderNamesRequest{}, fmt.Errorf("the query's %s is not a clean path", nodeproto.QueryCursor)
	}
	if query.Has(nodeproto.QueryLimit) {
		limit, err := strconv.Atoi(query.Get(nodeproto.QueryLimit))
		if err != nil || limit < 1 || limit > nodeproto.FolderNamesMost {
			return nodeproto.FolderNamesRequest{}, fmt.Errorf("the query's %s is not from 1 to %d",
				nodeproto.QueryLimit, nodeproto.FolderNamesMost)
		}
		asked.Limit = limit
	}
	return asked, nil
}

// folderWalk is one page's walk of the search: the roots walked in component-wise byte order, the
// page's own memory of the reads it took, and its deadline.
type folderWalk struct {
	server *Server
	limit  int
	roots  []*confine.MediaRoot
	// taken are the answers of the reads this page took, so a parent it climbs back to is read once.
	taken    map[string]*walkRead
	deadline clock.Timer
	// stopped closes when the page's request ends: the walk starts no further read, its reads going on.
	stopped <-chan struct{}
	isOver  bool
	// pending counts the folders found unreadable since the last path given: counted on the page only
	// once a path after them is given or the walk is done, so a page that ends before then and the
	// page after, which walks them again, count each once.
	pending int
}

// walkStep is how a step of the walk ended.
type walkStep int

const (
	walkFound walkStep = iota
	walkDone
	walkWaiting
)

// newFolderWalk starts a page's walk, of limit paths at most, over the roots the search walks.
func (server *Server) newFolderWalk(stopped <-chan struct{}, limit int) *folderWalk {
	walk := &folderWalk{server: server, limit: limit, stopped: stopped, taken: map[string]*walkRead{}}
	for path, root := range server.roots {
		if !slices.Contains(server.notWalked, path) {
			walk.roots = append(walk.roots, root)
		}
	}
	slices.SortFunc(walk.roots, func(a, b *confine.MediaRoot) int {
		return slices.Compare(strings.Split(a.Path(), "/"), strings.Split(b.Path(), "/"))
	})
	return walk
}

// rootHolding is the index of the deepest root walked that holds path, -1 when none does.
func (walk *folderWalk) rootHolding(path string) int {
	holding := -1
	for index, root := range walk.roots {
		if pathtree.IsAtOrUnder(path, root.Path()) &&
			(holding < 0 || len(root.Path()) > len(walk.roots[holding].Path())) {
			holding = index
		}
	}
	return holding
}

// page walks from cursor, giving paths until the limit, the deadline, a read still running, or the
// walk's end: and only after giving a path, before reading below it.
func (walk *folderWalk) page(ctx context.Context, cursor string) nodeproto.FolderNamesPage {
	walk.deadline = walk.server.walkClock.NewTimer(folderSearchPageTime)
	defer walk.deadline.Stop()
	page := nodeproto.FolderNamesPage{Paths: []string{}}
	position := cursor
	for len(page.Paths) < walk.limit && !walk.isPast() {
		next, step := walk.after(ctx, position)
		switch step {
		case walkDone:
			page.UnreadCount += walk.pending
			page.IsDone = true
			return page
		case walkWaiting:
			page.IsWaiting = len(page.Paths) == 0
			page.NextCursor = position
			return page
		case walkFound:
		}
		page.Paths = append(page.Paths, next)
		page.UnreadCount += walk.pending
		walk.pending = 0
		position = next
	}
	page.NextCursor = position
	page.IsWaiting = len(page.Paths) == 0
	return page
}

// isPast is whether the page's deadline has passed or its request has ended.
func (walk *folderWalk) isPast() bool {
	if !walk.isOver {
		select {
		case <-walk.deadline.C():
			walk.isOver = true
		case <-walk.stopped:
			walk.isOver = true
		default:
		}
	}
	return walk.isOver
}

// after is the folder the walk gives after position, depth first: its first folder, or else the
// next folder after it or after one of its parents, or else the next root; the first root when
// position is empty.
func (walk *folderWalk) after(ctx context.Context, position string) (string, walkStep) {
	if position == "" {
		if len(walk.roots) == 0 {
			return "", walkDone
		}
		return walk.roots[0].Path(), walkFound
	}
	rootIndex := walk.rootHolding(position)
	root := walk.roots[rootIndex]
	if depthBelow(root.Path(), position) < folderSearchDepthMost {
		read, step := walk.read(ctx, root, position)
		switch {
		case step == walkWaiting:
			return "", walkWaiting
		case read.isStalled:
			walk.pending++
			return walk.nextRoot(rootIndex)
		case read.err == nil:
			if folders := walk.walked(root, position, read.folders); len(folders) > 0 {
				return pathpkg.Join(position, folders[0]), walkFound
			}
		case !errors.Is(read.err, fs.ErrNotExist):
			walk.pending++
		}
	}
	return walk.climb(ctx, rootIndex, position)
}

// climb is the folder after position in its parent, or in its parent's parent and so on up to its
// root, passing over a parent gone meanwhile; the next root once its root has none.
func (walk *folderWalk) climb(ctx context.Context, rootIndex int, position string) (string, walkStep) {
	root := walk.roots[rootIndex]
	for child := position; child != root.Path(); child = pathpkg.Dir(child) {
		parent := pathpkg.Dir(child)
		read, step := walk.read(ctx, root, parent)
		switch {
		case step == walkWaiting:
			return "", walkWaiting
		case read.isStalled:
			walk.pending++
			return walk.nextRoot(rootIndex)
		case read.err != nil:
			continue
		}
		name := pathpkg.Base(child)
		for _, folder := range walk.walked(root, parent, read.folders) {
			if folder > name {
				return pathpkg.Join(parent, folder), walkFound
			}
		}
	}
	return walk.nextRoot(rootIndex)
}

// nextRoot is the root walked after the one at rootIndex, or the walk's end.
func (walk *folderWalk) nextRoot(rootIndex int) (string, walkStep) {
	if rootIndex+1 < len(walk.roots) {
		return walk.roots[rootIndex+1].Path(), walkFound
	}
	return "", walkDone
}

// walked are those of folders, the folders read in the folder at path inside root, the search gives,
// in byte order: none a scan skips, and no root, which is walked as one or not at all.
func (walk *folderWalk) walked(root *confine.MediaRoot, path string, folders []string) []string {
	relative, _ := root.RelativeIfInside(path)
	walked := slices.DeleteFunc(slices.Clone(folders), func(folder string) bool {
		_, isRoot := walk.server.roots[pathpkg.Join(path, folder)]
		return isRoot || videofile.IsSkippedFolder(pathpkg.Join(relative, folder))
	})
	slices.Sort(walked)
	return walked
}

// depthBelow is how many levels below root path is: 0 for the root itself.
func depthBelow(root, path string) int {
	return strings.Count(path[len(strings.TrimSuffix(root, "/")):], "/")
}

// read is the answer of the read of the folder at path inside root: one this page took already, one
// finished or running for another, or a new one; walkWaiting when it still runs at the deadline.
func (walk *folderWalk) read(ctx context.Context, root *confine.MediaRoot, path string) (*walkRead, walkStep) {
	if read, isTaken := walk.taken[path]; isTaken {
		return read, walkFound
	}
	if walk.isPast() {
		return nil, walkWaiting
	}
	read := walk.server.walkReads.join(ctx, walk.server, root, path)
	select {
	case <-read.answered:
	case <-walk.deadline.C():
		walk.isOver = true
		return nil, walkWaiting
	case <-walk.stopped:
		walk.isOver = true
		return nil, walkWaiting
	}
	walk.taken[path] = read
	walk.server.walkReads.take(path, read)
	return read, walkFound
}

// join is the read of the folder at path inside root: the one running or finished, or a new one
// started, outliving the page that asked, its context's values kept and not its end. It drops answers
// kept past folderSearchAnswerKept first.
func (reads *walkReads) join(ctx context.Context, server *Server, root *confine.MediaRoot, path string) *walkRead {
	reads.mutex.Lock()
	defer reads.mutex.Unlock()
	now := server.walkClock.Now()
	for kept, read := range reads.byPath {
		if !read.returnedAt.IsZero() && now.Sub(read.returnedAt) >= folderSearchAnswerKept {
			delete(reads.byPath, kept)
		}
	}
	if read, isKnown := reads.byPath[path]; isKnown {
		return read
	}
	if reads.byPath == nil {
		reads.byPath = map[string]*walkRead{}
	}
	read := &walkRead{answered: make(chan struct{})}
	reads.byPath[path] = read
	guard.GoCall(func() error {
		server.readForSearch(context.WithoutCancel(ctx), root, path, read)
		return nil
	}, func(err error) {
		if err != nil { // the read panicked: answered as failed
			reads.finish(server, read, nil, err)
		}
	})
	return read
}

// take drops a finished read's answer, now a page has it; a stalled read still running stays.
func (reads *walkReads) take(path string, read *walkRead) {
	reads.mutex.Lock()
	defer reads.mutex.Unlock()
	if reads.byPath[path] == read && !read.returnedAt.IsZero() {
		delete(reads.byPath, path)
	}
}

// finish answers read with what it returned.
func (reads *walkReads) finish(server *Server, read *walkRead, folders []string, err error) {
	reads.mutex.Lock()
	defer reads.mutex.Unlock()
	read.returnedAt = server.walkClock.Now()
	select {
	case <-read.answered:
	default:
		read.folders, read.err = folders, err
		close(read.answered)
	}
}

// returned ends a stalled read once its thread returns, its answer given already: dropped, so a
// search after it reads the folder again.
func (reads *walkReads) returned(path string, read *walkRead) {
	reads.mutex.Lock()
	defer reads.mutex.Unlock()
	if reads.byPath[path] == read {
		delete(reads.byPath, path)
	}
}

// folderNamesRead is what one of the search's reads of a folder returned.
type folderNamesRead struct {
	folders []string
	err     error
}

// readForSearch reads the folders in the folder at path inside root through the disk gate, within
// folderSearchReadWindow and leaving its disk open past it (D881 §2), and answers read.
func (server *Server) readForSearch(ctx context.Context, root *confine.MediaRoot, path string, read *walkRead) {
	relative, _ := root.RelativeIfInside(path)
	operate := func() (folderNamesRead, error) {
		contents, err := server.contents(root, relative, false)
		return folderNamesRead{folders: contents.Folders, err: err}, nil
	}
	if server.disks == nil {
		answer, _ := operate() //nolint:errcheck // its error is inside the answer
		server.walkReads.finish(server, read, answer.folders, answer.err)
		return
	}
	operation := diskwatch.Operation{
		Root: root.Path(), Path: path, Window: folderSearchReadWindow, LeavesPlaceOpen: true,
	}
	answer, err := diskwatch.Run(ctx, server.disks, operation, operate,
		func(folderNamesRead) { server.walkReads.returned(path, read) })
	var stalled *diskwatch.StalledError
	switch {
	case errors.As(err, &stalled) && !stalled.IsBehindAnother:
		server.walkReads.stalled(read)
	case err != nil:
		server.walkReads.mutex.Lock()
		read.isStalled = errors.Is(err, diskwatch.ErrStalled)
		server.walkReads.mutex.Unlock()
		server.walkReads.finish(server, read, nil, err)
	default:
		server.walkReads.finish(server, read, answer.folders, answer.err)
	}
}

// stalled answers read as not answering while its thread runs on, kept until it returns.
func (reads *walkReads) stalled(read *walkRead) {
	reads.mutex.Lock()
	defer reads.mutex.Unlock()
	read.isStalled = true
	close(read.answered)
}
