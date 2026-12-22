// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// OwePassesBy has the admin service ask for a library's identification pass by owe: identify's
// OwePass, which the owed passes' sweep runs. Without, a give waits on the next sweep of every pass.
func (admin *Admin) OwePassesBy(owe func(libraryID int64)) { admin.owePass = owe }

// GiveRoot gives libraryID's live folder path on the named node to toLibraryID in one write (D671 §8):
// what is under it is toLibraryID's from then on, with nothing retired but the folder row moving and
// nothing scanned again, its scan state being the folder's, not a library's. Each library owes a pass,
// which files what changed hands: the same item between libraries of one kind, a new one, with what
// was watched carried, between kinds (D671 §7). It refuses what adding the folder to toLibraryID
// would: a folder toLibraryID covers already (ErrRootCovered); toLibraryID's own folders below it,
// whose place it takes, are retired as an add retires them.
func (admin *Admin) GiveRoot(ctx context.Context, libraryID int64, nodeName, path string, toLibraryID int64) error {
	give, err := admin.planGive(ctx, libraryID, nodeName, path, toLibraryID)
	if err != nil {
		return err
	}
	err = admin.database.Write(ctx, func(queries *sqlcgen.Queries) error { return admin.writeGive(ctx, queries, give) })
	if err != nil {
		return fmt.Errorf("give %s on node %q from library %d to %d: %w", path, nodeName, libraryID, toLibraryID, err)
	}
	admin.log().InfoContext(ctx, "a library folder was given to another library",
		slogx.EventKey, "libraryFolderGiven", "libraryId", libraryID, "toLibraryId", toLibraryID,
		"nodeName", nodeName, "rootId", nodes.FolderID(ctx, admin.database, admin.log(), give.nodeID, path),
		"replacedRootIds", nodes.FolderIDs(ctx, admin.database, admin.log(), give.nodeID, give.replaced))
	admin.watchedFoldersChanged()
	admin.unownedChanged(ctx)
	if admin.owePass != nil {
		admin.owePass(libraryID)
		admin.owePass(toLibraryID)
	}
	return nil
}

// plannedGive is a give of a library's folder to another, checked: the folder's node, and the
// receiving library's folders below it whose place it takes.
type plannedGive struct {
	libraryID, toLibraryID, nodeID int64
	path                           string
	replaced                       []string
}

// planGive checks a give as GiveRoot says: the folder is the library's, the receiving library is
// another and live, and does not cover the folder already.
func (admin *Admin) planGive(
	ctx context.Context, libraryID int64, nodeName, path string, toLibraryID int64,
) (plannedGive, error) {
	root, err := admin.findRoot(ctx, libraryID, nodeName, path)
	if err != nil {
		return plannedGive{}, err
	}
	if _, toErr := admin.libraryRoots(ctx, toLibraryID); toErr != nil {
		return plannedGive{}, toErr
	}
	if toLibraryID == libraryID {
		return plannedGive{}, fmt.Errorf("%s on node %q is library %d's already: %w", path, nodeName, libraryID,
			ErrRootCovered)
	}
	replaced, err := admin.refuseCovered(ctx, toLibraryID, root.NodeID, nodeName, path, path)
	if err != nil {
		return plannedGive{}, err
	}
	return plannedGive{
		libraryID: libraryID, toLibraryID: toLibraryID, nodeID: root.NodeID, path: path, replaced: replaced,
	}, nil
}

// writeGive writes a planned give: the folder and the receiving library's folders it replaces are
// retired, and the folder is inserted as the receiving library's.
func (admin *Admin) writeGive(ctx context.Context, queries *sqlcgen.Queries, give plannedGive) error {
	nowMs := admin.clock.Now().UnixMilli()
	for _, folder := range append([]string{give.path}, give.replaced...) {
		owner := give.toLibraryID
		if folder == give.path {
			owner = give.libraryID
		}
		_, retireErr := queries.RetireLibraryRoot(ctx, sqlcgen.RetireLibraryRootParams{
			RetiredAtMs: &nowMs, LibraryID: owner, NodeID: give.nodeID, RootPath: folder,
		})
		if retireErr != nil {
			return fmt.Errorf("retire library %d's %s: %w", owner, folder, retireErr)
		}
	}
	return queries.InsertLibraryRoot(ctx, sqlcgen.InsertLibraryRootParams{
		LibraryID: give.toLibraryID, NodeID: give.nodeID, Path: give.path,
	})
}
