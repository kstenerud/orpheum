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
	root, err := admin.findRoot(ctx, libraryID, nodeName, path)
	if err != nil {
		return err
	}
	if _, toErr := admin.libraryRoots(ctx, toLibraryID); toErr != nil {
		return toErr
	}
	if toLibraryID == libraryID {
		return fmt.Errorf("%s on node %q is library %d's already: %w", path, nodeName, libraryID, ErrRootCovered)
	}
	replaced, err := admin.refuseCovered(ctx, toLibraryID, root.NodeID, nodeName, path, path)
	if err != nil {
		return err
	}
	err = admin.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		nowMs := admin.clock.Now().UnixMilli()
		for _, folder := range append([]string{path}, replaced...) {
			owner := toLibraryID
			if folder == path {
				owner = libraryID
			}
			_, retireErr := queries.RetireLibraryRoot(ctx, sqlcgen.RetireLibraryRootParams{
				RetiredAt: &nowMs, LibraryID: owner, NodeID: root.NodeID, RootPath: folder,
			})
			if retireErr != nil {
				return fmt.Errorf("retire library %d's %s: %w", owner, folder, retireErr)
			}
		}
		return queries.InsertLibraryRoot(ctx, sqlcgen.InsertLibraryRootParams{
			LibraryID: toLibraryID, NodeID: root.NodeID, Path: path,
		})
	})
	if err != nil {
		return fmt.Errorf("give %s on node %q from library %d to %d: %w", path, nodeName, libraryID, toLibraryID, err)
	}
	admin.log().InfoContext(ctx, "a library folder was given to another library",
		slogx.EventKey, "libraryFolderGiven", "libraryId", libraryID, "toLibraryId", toLibraryID,
		"nodeName", nodeName, "rootId", nodes.FolderID(ctx, admin.database, admin.log(), root.NodeID, path),
		"replacedRootIds", nodes.FolderIDs(ctx, admin.database, admin.log(), root.NodeID, replaced))
	admin.watchedFoldersChanged()
	if admin.owePass != nil {
		admin.owePass(libraryID)
		admin.owePass(toLibraryID)
	}
	return nil
}
