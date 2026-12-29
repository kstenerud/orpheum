// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"cmp"
	"context"
	"fmt"
	"log/slog"
	"slices"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/pathtree"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// A library's folders (D359): one of a node's configured roots, or any folder beneath one, chosen by
// an admin browsing the node's folders. A folder narrows a configured root and never widens it
// (D107): the core judges the path's text, the node that it is a real folder.

// FolderLister asks a node for the folders in a folder, and its files where asked, on its byte
// socket, outside every queue: nodes.ByteSocketClient (D359 §2, file-picker.md §4).
type FolderLister interface {
	ListFolders(ctx context.Context, nodeID int64, request nodeproto.FoldersRequest) (nodeproto.FolderListing, error)
}

// FolderListing is a node's listing of a folder as an admin's page is answered it: the node's, and
// whether the core stopped waiting on it while the node's listing goes on.
type FolderListing struct {
	nodeproto.FolderListing
	// IsStillWaiting says the listing is not answering because folderListingWait passed, the node's
	// listing going on for the next ask to share; never for an ask that failed otherwise, a node gone
	// in the middle of it among them (file-picker.md §4).
	IsStillWaiting bool
}

// folderListingWait bounds how long an admin's page waits on a node's listing of a folder: a folder
// on a disk that answers lists in milliseconds, and one asleep spins up within it, so one not
// answered by then is a share that has gone away, answered "not responding" while the node's listing
// goes on for the next ask to share (D359 §2).
const folderListingWait = 5 * time.Second

// ListFoldersThrough has the admin service list a node's folders through lister, which is made after
// it: the byte socket's client.
func (admin *Admin) ListFoldersThrough(lister FolderLister) { admin.folderLister = lister }

// UseLogger has the admin service log to logger: an admin's folder listings and the library folders
// it refuses (D359 §5). Without, it logs nothing.
func (admin *Admin) UseLogger(logger *slog.Logger) { admin.logger = logger }

// log is the admin service's logger, or one that discards.
func (admin *Admin) log() *slog.Logger {
	if admin.logger == nil {
		return slog.New(slog.DiscardHandler)
	}
	return admin.logger
}

// Folders are the folders in a folder on the named node, and its files where asked, for an admin
// choosing a library folder: one of the node's configured roots or a folder inside one, as its node
// lists them, links and hidden folders left out (D359 §2, file-picker.md §4). A folder the node did not
// list within folderListingWait is not answering and still waited on, the page never left waiting on
// a share that has gone away.
func (admin *Admin) Folders(
	ctx context.Context, nodeName string, request nodeproto.FoldersRequest,
) (FolderListing, error) {
	path := request.Path
	nodeID, err := admin.libraryFolderOn(ctx, nodeName, path)
	if err != nil {
		return FolderListing{}, err
	}
	startedAt := admin.clock.Now()
	listing := FolderListing{FolderListing: nodeproto.FolderListing{
		Path: path, State: nodeproto.ProbeNotAnswering, Failure: "nothing lists folders",
	}}
	if admin.folderLister != nil {
		listCtx, cancel := context.WithTimeout(ctx, cmp.Or(admin.folderListingWait, folderListingWait))
		listing.FolderListing, err = admin.folderLister.ListFolders(listCtx, nodeID, request)
		// Whether the wait ended is read before cancel ends listCtx either way.
		isWaitOver := listCtx.Err() != nil
		cancel()
		if err != nil {
			if ctx.Err() != nil {
				return FolderListing{}, ctx.Err()
			}
			listing = FolderListing{
				FolderListing: nodeproto.FolderListing{
					Path: path, State: nodeproto.ProbeNotAnswering, Failure: err.Error(),
				},
				IsStillWaiting: isWaitOver,
			}
		}
	}
	admin.log().DebugContext(ctx, "listed the folders in a folder on a node",
		slogx.EventKey, "foldersListed",
		"nodeName", nodeName,
		"nodeId", nodeID, "path", path, "state", listing.State, "folderCount", len(listing.Folders),
		"fileCount", len(listing.Files), "isStillWaiting", listing.IsStillWaiting,
		"tookMs", admin.clock.Now().Sub(startedAt).Milliseconds(), "failure", listing.Failure)
	return listing, nil
}

// AddRoot adds a folder to a library: one of a node's configured roots or a folder inside one, and asks
// for its scan (D359 §3). The node is any connected one, the library's own or another. Another
// library's folders may be at, above or below it (D363 §1); within the library, one at or below a folder
// it has adds nothing and is refused as covered, and one above some of its folders takes their place,
// which are retired. A folder of another library's that is no scan's root any more, now that one above
// it is, has its scan state forgotten.
func (admin *Admin) AddRoot(ctx context.Context, libraryID int64, nodeName, path string) error {
	if _, err := admin.libraryRoots(ctx, libraryID); err != nil {
		return err
	}
	nodeID, err := admin.libraryFolderOn(ctx, nodeName, path)
	if err != nil {
		return err
	}
	replaced, err := admin.refuseCovered(ctx, libraryID, nodeID, nodeName, path, "")
	if err != nil {
		return err
	}
	var forgotten []jobs.Destination
	err = admin.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		var addErr error
		forgotten, addErr = admin.writeAddedRoot(ctx, queries, libraryID, nodeID, path, replaced)
		return addErr
	})
	if err != nil {
		return fmt.Errorf("add %s on node %q to library %d: %w", path, nodeName, libraryID, err)
	}
	admin.log().InfoContext(ctx, "a folder was added to a library",
		slogx.EventKey, "libraryFolderAdded", "libraryId", libraryID, "nodeName", nodeName,
		"rootId", nodes.FolderID(ctx, admin.database, admin.log(), nodeID, path),
		"replacedRootIds", nodes.FolderIDs(ctx, admin.database, admin.log(), nodeID, replaced))
	admin.watchedFoldersChanged()
	admin.unownedChanged(ctx)
	if len(forgotten) > 0 {
		// The work parked on a root that is no scan's any more waits on a destination that is no more;
		// the sweeps derive it again under the root that holds it now.
		if _, err := admin.retirement.Work.CancelRetired(ctx, jobs.RetiredWork{Destinations: forgotten}); err != nil {
			return fmt.Errorf("forget the folders now within %s: %w", path, err)
		}
	}
	return admin.scans.Request(ctx, nodeID, path, jobs.PriorityPersonsRequest)
}

// writeAddedRoot writes a folder added to a library: the library's folders it takes the place of are
// retired, it is inserted, and the folders now within it are no scan's root, whose destinations it
// returns.
func (admin *Admin) writeAddedRoot(
	ctx context.Context, queries *sqlcgen.Queries, libraryID, nodeID int64, path string, replaced []string,
) ([]jobs.Destination, error) {
	nowMs := admin.clock.Now().UnixMilli()
	for _, child := range replaced {
		_, retireErr := queries.RetireLibraryRoot(ctx, sqlcgen.RetireLibraryRootParams{
			RetiredAtMs: &nowMs, LibraryID: libraryID, NodeID: nodeID, RootPath: child,
		})
		if retireErr != nil {
			return nil, fmt.Errorf("retire %s, which %s takes the place of: %w", child, path, retireErr)
		}
	}
	insertErr := queries.InsertLibraryRoot(ctx, sqlcgen.InsertLibraryRootParams{
		LibraryID: libraryID, NodeID: nodeID, Path: path,
	})
	if insertErr != nil {
		return nil, insertErr
	}
	return forgetRootsNowWithin(ctx, queries, nodeID, path)
}

// forgetRootsNowWithin forgets the scan state of each live library folder on a node below folder,
// which a scan of folder's root holds from now on (D363 §2), and returns their destinations.
func forgetRootsNowWithin(
	ctx context.Context, queries *sqlcgen.Queries, nodeID int64, folder string,
) ([]jobs.Destination, error) {
	folders, err := queries.ListLiveRootPathsOnNode(ctx, nodeID)
	if err != nil {
		return nil, fmt.Errorf("list node %d's library folders: %w", nodeID, err)
	}
	var destinations []jobs.Destination
	for _, inner := range folders {
		if inner == folder || !pathtree.IsAtOrUnder(inner, folder) {
			continue
		}
		mounts, err := queries.ListRootMountPaths(ctx,
			sqlcgen.ListRootMountPathsParams{NodeID: nodeID, RootPath: inner})
		if err != nil {
			return nil, fmt.Errorf("list the disks mounted inside %s: %w", inner, err)
		}
		destinations = append(destinations, jobs.RootDestination(nodeID, inner))
		for _, mount := range mounts {
			destinations = append(destinations, jobs.RootDestination(nodeID, mount))
		}
		if err := forgetRootState(ctx, queries, nodeID, inner); err != nil {
			return nil, err
		}
	}
	return destinations, nil
}

// libraryFolderOn is the id of the connected node named, once path is a library folder on it: one of
// the roots its hello named, or a folder inside one by a clean path, no "..", "." or doubled or
// trailing separator in it (D107, D359 §1). Whether it is a real folder, reached without a link, is
// the node's to say, at each listing. A refusal is logged at warn.
func (admin *Admin) libraryFolderOn(ctx context.Context, nodeName, path string) (int64, error) {
	nodeID, roots, connected := admin.nodes.ConnectedNodeRoots(ctx, nodeName)
	if !connected {
		return 0, fmt.Errorf("node %q: %w", nodeName, ErrNodeNotConnected)
	}
	if _, isHeld := pathtree.DeepestHolding(path, roots); !isHeld {
		admin.log().WarnContext(ctx, "refused a library folder that no configured root of its node holds",
			slogx.EventKey, "folderOutsideRoots", "nodeName", nodeName)
		admin.log().DebugContext(ctx, "the library folder refused, and its node's configured roots",
			slogx.EventKey, "folderOutsideRoots", "nodeName", nodeName, "path", path, "rootPaths", roots)
		return 0, fmt.Errorf("%s on node %q: %w; it names %v", path, nodeName, ErrNotANodeRoot, roots)
	}
	return nodeID, nil
}

// refuseCovered refuses path on the node where it is another library's folder already (ErrFolderTaken:
// no two libraries share a folder, D671 §2), and where the folder nearest at or above it is one of the
// library's own (ErrRootCovered): there it adds nothing. A folder whose nearest above is another
// library's is allowed, at any depth: what is under it is the library's from then on (D671 §1). It
// returns the library's folders below path whose place path takes: those whose nearest folder above
// would be path, and not another library's between them. The live folder at except, the one a repoint
// moves away from or a give moves to the library, does not count, whichever library's it is; empty for
// none. A refusal is logged at warn.
func (admin *Admin) refuseCovered(
	ctx context.Context, libraryID, nodeID int64, nodeName, path, except string,
) ([]string, error) {
	roots, err := admin.database.Read().ListLiveRootsOfNode(ctx, nodeID)
	if err != nil {
		return nil, fmt.Errorf("read node %q's library folders: %w", nodeName, err)
	}
	libraryOf := map[string]int64{}
	var folders []string
	for _, root := range roots {
		if root.NodePath == except {
			continue
		}
		libraryOf[root.NodePath] = root.LibraryID
		folders = append(folders, root.NodePath)
	}
	if nearest, isHeld := pathtree.DeepestHolding(path, folders); isHeld {
		if libraryOf[nearest] == libraryID {
			admin.log().WarnContext(ctx, "refused a library folder its library covers already",
				slogx.EventKey, "folderCovered",
				"nodeName", nodeName, "libraryId", libraryID,
				"coveredByRootId", nodes.FolderID(ctx, admin.database, admin.log(), nodeID, nearest))
			admin.log().DebugContext(ctx, "the library folder refused as covered",
				slogx.EventKey, "folderCovered", "nodeName", nodeName, "path", path)
			return nil, fmt.Errorf("%s on node %q %s: %w", path, nodeName, coveredBy(path, nearest),
				ErrRootCovered)
		}
		if nearest == path {
			return nil, admin.refuseTaken(ctx, nodeID, nodeName, path, libraryOf[nearest])
		}
	}
	var replaced []string
	for _, folder := range folders {
		if libraryOf[folder] != libraryID || folder == path || !pathtree.IsAtOrUnder(folder, path) {
			continue
		}
		above := slices.DeleteFunc(slices.Clone(folders), func(other string) bool { return other == folder })
		above = append(above, path)
		if nearest, _ := pathtree.DeepestHolding(folder, above); nearest == path {
			replaced = append(replaced, folder)
		}
	}
	return replaced, nil
}

// refuseTaken is the refusal of path on the node for a library, as the folder of another, takenBy
// (ErrFolderTaken, D671 §2), logged at warn.
func (admin *Admin) refuseTaken(ctx context.Context, nodeID int64, nodeName, path string, takenBy int64) error {
	admin.log().WarnContext(ctx, "refused a library folder another library has",
		slogx.EventKey, "folderTaken", "nodeName", nodeName, "takenByLibraryId", takenBy,
		"rootId", nodes.FolderID(ctx, admin.database, admin.log(), nodeID, path))
	return fmt.Errorf("%s on node %q is another library's folder already: %w", path, nodeName, ErrFolderTaken)
}

// newLibraryFolders are the folders of a new library on a node that it reads: each is refused where
// another library has it (ErrFolderTaken, D671 §2, a FolderRefusedError by its place in asked), and
// one whose nearest folder above, of the others asked for and the other libraries', is another of
// those asked for adds nothing and is left out (D671 §1). Equal folders are one.
func (admin *Admin) newLibraryFolders(
	ctx context.Context, nodeID int64, nodeName string, asked []string,
) ([]string, error) {
	roots, err := admin.database.Read().ListLiveRootsOfNode(ctx, nodeID)
	if err != nil {
		return nil, fmt.Errorf("read node %q's library folders: %w", nodeName, err)
	}
	others := make([]string, 0, len(roots))
	for _, root := range roots {
		if slices.Contains(asked, root.NodePath) {
			return nil, &FolderRefusedError{
				Index: slices.Index(asked, root.NodePath),
				Err:   admin.refuseTaken(ctx, nodeID, nodeName, root.NodePath, root.LibraryID),
			}
		}
		others = append(others, root.NodePath)
	}
	kept := []string{}
	for _, folder := range asked {
		if slices.Contains(kept, folder) {
			continue
		}
		above := slices.DeleteFunc(slices.Concat(asked, others), func(other string) bool { return other == folder })
		if nearest, isHeld := pathtree.DeepestHolding(folder, above); !isHeld || !slices.Contains(asked, nearest) {
			kept = append(kept, folder)
		}
	}
	return kept, nil
}

// coveredBy says how the library's folder at covers path, which is at or inside it, naming it: an
// admin adding a folder is told which of the library's folders already reads it (the first beta
// install, 2026-11-19, #17).
func coveredBy(path, at string) string {
	if path == at {
		return "is already one of this library's folders"
	}
	return "is inside " + at + ", which this library already reads"
}

// nestedLeftOut logs each of a new library's folders that adds nothing, beneath another of its own
// which takes its place (D671 §1; kept, newLibraryFolders): said once the library is made, so the folder
// that holds it is a library folder and named by its id; the one left out by its id where the core has
// met it, a root or another library's folder, and its path at DEBUG alone (go.md §10).
func (admin *Admin) nestedLeftOut(ctx context.Context, nodeID int64, nodeName string, folders, kept []string) {
	for _, folder := range folders {
		if slices.Contains(kept, folder) {
			continue
		}
		within := slices.IndexFunc(kept, func(outer string) bool { return pathtree.IsAtOrUnder(folder, outer) })
		attrs := []any{slogx.EventKey, "folderNested", "nodeName", nodeName}
		if id, isKnown := nodes.KnownFolderID(ctx, admin.database, nodeID, folder); isKnown {
			attrs = append(attrs, "rootId", id)
		}
		if within >= 0 {
			attrs = append(attrs,
				"withinRootId", nodes.FolderID(ctx, admin.database, admin.log(), nodeID, kept[within]))
		}
		admin.log().InfoContext(ctx, "a new library's folder beneath another of its folders adds nothing", attrs...)
		admin.log().DebugContext(ctx, "the new library's folder that adds nothing",
			slogx.EventKey, "folderNested", "nodeName", nodeName, "path", folder)
	}
}

// watchedFoldersChanged tells the nodes the library folders they watch may have changed (Nodes); with
// no node channel, as a test of the libraries alone gives, there is no one to tell.
func (admin *Admin) watchedFoldersChanged() {
	if admin.nodes != nil {
		admin.nodes.WatchedFoldersChanged()
	}
}

// watchOf is a library folder's own watch, as its node's status said, and whether it said one: the
// node watches each library folder it is given, never a configured root around it (D272 §9, D359's
// amendment of 2026-10-27).
func watchOf(watches map[string]nodeproto.RootWatch, folder string) (nodeproto.RootWatch, bool) {
	watch, isSaid := watches[folder]
	return watch, isSaid
}
