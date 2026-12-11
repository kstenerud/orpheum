// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"errors"
	"fmt"
	"path"
	"slices"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// ChangePreview is what a change to the libraries' folders would do, said before it is done (D671
// §6): data, never a refusal, for the admin's page to word.
type ChangePreview struct {
	// Libraries are each library that would list videos it does not now, or stop listing some.
	Libraries []FolderChange
	// GainsReach: one of Libraries gains videos and a role reaches it already. A library the change
	// makes is reached by no role yet, so it never does.
	GainsReach bool
	// ChangesKindCount is how many videos would be listed by a library of a kind none of those listing
	// them now is (D671 §7): filed anew, with what was watched carried.
	ChangesKindCount int
	// IsInsideOneTitle: a folder the change gives a library lies inside a single film's or series'
	// folder (insideOneTitle).
	IsInsideOneTitle bool
}

// errPreviewed rolls a previewed change back once its difference is read.
var errPreviewed = errors.New("previewed, not made")

// nodeFolder is a folder on a node.
type nodeFolder struct {
	nodeID int64
	path   string
}

// fileOwner is a library owning a file's place, by the view (D671 §3).
type fileOwner struct {
	libraryID         int64
	kind, libraryName string
}

// PreviewCreate is what Create would do with the request, which it checks as Create does.
func (admin *Admin) PreviewCreate(ctx context.Context, request CreateRequest) (ChangePreview, error) {
	library, err := admin.libraryToCreate(ctx, request)
	if err != nil {
		return ChangePreview{}, err
	}
	folders := make([]nodeFolder, 0, len(library.Roots))
	for _, root := range library.Roots {
		folders = append(folders, nodeFolder{nodeID: library.NodeID, path: root})
	}
	return admin.previewChange(ctx, folders, folders, func(queries *sqlcgen.Queries) error {
		_, createErr := create(ctx, queries, admin.clock, library)
		return createErr
	})
}

// PreviewAddRoot is what AddRoot would do, which it checks as AddRoot does.
func (admin *Admin) PreviewAddRoot(
	ctx context.Context, libraryID int64, nodeName, folderPath string,
) (ChangePreview, error) {
	if _, err := admin.libraryRoots(ctx, libraryID); err != nil {
		return ChangePreview{}, err
	}
	nodeID, err := admin.libraryFolderOn(ctx, nodeName, folderPath)
	if err != nil {
		return ChangePreview{}, err
	}
	replaced, err := admin.refuseCovered(ctx, libraryID, nodeID, nodeName, folderPath, "")
	if err != nil {
		return ChangePreview{}, err
	}
	folders := []nodeFolder{{nodeID: nodeID, path: folderPath}}
	return admin.previewChange(ctx, folders, folders, func(queries *sqlcgen.Queries) error {
		_, addErr := admin.writeAddedRoot(ctx, queries, libraryID, nodeID, folderPath, replaced)
		return addErr
	})
}

// PreviewGiveRoot is what GiveRoot would do, which it checks as GiveRoot does.
func (admin *Admin) PreviewGiveRoot(
	ctx context.Context, libraryID int64, nodeName, folderPath string, toLibraryID int64,
) (ChangePreview, error) {
	give, err := admin.planGive(ctx, libraryID, nodeName, folderPath, toLibraryID)
	if err != nil {
		return ChangePreview{}, err
	}
	folders := []nodeFolder{{nodeID: give.nodeID, path: folderPath}}
	return admin.previewChange(ctx, folders, folders, func(queries *sqlcgen.Queries) error {
		return admin.writeGive(ctx, queries, give)
	})
}

// PreviewRetireRoot is what RetireRoot would do.
func (admin *Admin) PreviewRetireRoot(
	ctx context.Context, libraryID int64, nodeName, folderPath string,
) (ChangePreview, error) {
	root, err := admin.findRoot(ctx, libraryID, nodeName, folderPath)
	if err != nil {
		return ChangePreview{}, err
	}
	return admin.previewChange(ctx, []nodeFolder{{nodeID: root.NodeID, path: folderPath}}, nil,
		admin.retiringChange(ctx, retiringRoot(ctx, libraryID, root.NodeID, folderPath)))
}

// PreviewDelete is what Delete would do.
func (admin *Admin) PreviewDelete(ctx context.Context, libraryID int64) (ChangePreview, error) {
	roots, err := admin.libraryRoots(ctx, libraryID)
	if err != nil {
		return ChangePreview{}, err
	}
	folders := make([]nodeFolder, 0, len(roots))
	for _, root := range roots {
		folders = append(folders, nodeFolder{nodeID: root.NodeID, path: root.RootPath})
	}
	return admin.previewChange(ctx, folders, nil, admin.retiringChange(ctx, deleting(ctx, libraryID)))
}

// retiringChange is a retire's change as retire makes it, inside the preview's transaction.
func (admin *Admin) retiringChange(
	ctx context.Context, change func(retire *retiring) error,
) func(queries *sqlcgen.Queries) error {
	return func(queries *sqlcgen.Queries) error {
		retire := &retiring{queries: queries, logger: admin.log(), nowMs: admin.clock.Now().UnixMilli()}
		if err := change(retire); err != nil {
			return err
		}
		_, err := retire.work(ctx)
		return err
	}
}

// previewChange makes the change in one transaction, reads which libraries own the files under the
// folders before it and after it, and rolls it back: the answer is the view's own, by the rule every
// list reads (D671 §3), not a second reckoning of it. It asks insideOneTitle of titleFolders.
func (admin *Admin) previewChange(
	ctx context.Context, folders, titleFolders []nodeFolder, change func(queries *sqlcgen.Queries) error,
) (ChangePreview, error) {
	var preview ChangePreview
	err := admin.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		before, err := ownersUnder(ctx, queries, folders)
		if err != nil {
			return err
		}
		for _, folder := range titleFolders {
			inside, insideErr := insideOneTitle(ctx, queries, folder)
			if insideErr != nil {
				return insideErr
			}
			preview.IsInsideOneTitle = preview.IsInsideOneTitle || inside
		}
		if changeErr := change(queries); changeErr != nil {
			return changeErr
		}
		after, err := ownersUnder(ctx, queries, folders)
		if err != nil {
			return err
		}
		reached, err := queries.ListRoleLibraries(ctx)
		if err != nil {
			return fmt.Errorf("list the libraries roles reach: %w", err)
		}
		preview.compare(before, after, reached)
		return errPreviewed
	})
	if !errors.Is(err, errPreviewed) {
		return ChangePreview{}, err
	}
	return preview, nil
}

// ownersUnder is each library owning each file with a live place under the folders.
func ownersUnder(
	ctx context.Context, queries *sqlcgen.Queries, folders []nodeFolder,
) (map[int64]map[int64]fileOwner, error) {
	owners := map[int64]map[int64]fileOwner{}
	for _, folder := range folders {
		after, before := PathRange(folder.path)
		rows, err := queries.ListOwnersOfFilesUnder(ctx, sqlcgen.ListOwnersOfFilesUnderParams{
			NodeID: folder.nodeID, After: after, Before: before,
		})
		if err != nil {
			return nil, fmt.Errorf("list the libraries owning the files under %s: %w", folder.path, err)
		}
		for _, row := range rows {
			if row.FileID == nil {
				continue
			}
			if owners[*row.FileID] == nil {
				owners[*row.FileID] = map[int64]fileOwner{}
			}
			owners[*row.FileID][row.LibraryID] = fileOwner{
				libraryID: row.LibraryID, kind: row.LibraryKind, libraryName: row.LibraryName,
			}
		}
	}
	return owners, nil
}

// compare counts, per library, the files it owns before and not after, and the reverse; and the files
// owned after by a library of a kind none owning them before is.
func (preview *ChangePreview) compare(before, after map[int64]map[int64]fileOwner, reached []sqlcgen.RoleLibrary) {
	changes := map[int64]*FolderChange{}
	change := func(owner fileOwner) *FolderChange {
		if changes[owner.libraryID] == nil {
			changes[owner.libraryID] = &FolderChange{LibraryID: owner.libraryID, LibraryName: owner.libraryName}
		}
		return changes[owner.libraryID]
	}
	files := map[int64]bool{}
	for fileID := range before {
		files[fileID] = true
	}
	for fileID := range after {
		files[fileID] = true
	}
	for fileID := range files {
		if countOwnersChanged(before[fileID], after[fileID], change) {
			preview.ChangesKindCount++
		}
	}
	isReached := map[int64]bool{}
	for _, row := range reached {
		isReached[row.LibraryID] = true
	}
	for _, each := range changes {
		each.GainsReach = each.GainsCount > 0 && isReached[each.LibraryID]
		preview.GainsReach = preview.GainsReach || each.GainsReach
		preview.Libraries = append(preview.Libraries, *each)
	}
	slices.SortFunc(preview.Libraries, func(a, b FolderChange) int { return int(a.LibraryID - b.LibraryID) })
}

// countOwnersChanged counts on change the libraries owning a file before and not after, and the
// reverse, and says whether a library owning it after is of a kind none owning it before is.
func countOwnersChanged(before, after map[int64]fileOwner, change func(owner fileOwner) *FolderChange) bool {
	kinds := map[string]bool{}
	for libraryID, owner := range before {
		kinds[owner.kind] = true
		if _, kept := after[libraryID]; !kept {
			change(owner).LosesCount++
		}
	}
	isNewKind := false
	for libraryID, owner := range after {
		if _, had := before[libraryID]; !had {
			change(owner).GainsCount++
		}
		isNewKind = isNewKind || (len(kinds) > 0 && !kinds[owner.kind])
	}
	return isNewKind
}

// insideOneTitle is whether a folder lies inside a single film's or series' folder. Nothing stores a
// title's folder, so it is read from what libraries file: the folder's parent holds one film or series
// alone, an episode counted by its series, and holds it outside the folder too, so the folder is one
// part of that title (a season, its extras), not the title's own folder in a parent holding nothing
// else. What no library files says nothing, and a node's top folder has no parent to be inside.
func insideOneTitle(ctx context.Context, queries *sqlcgen.Queries, folder nodeFolder) (bool, error) {
	parent := path.Dir(path.Clean(folder.path))
	if parent == path.Clean(folder.path) {
		return false, nil
	}
	after, before := PathRange(parent)
	butAfter, butBefore := PathRange(folder.path)
	outside, err := queries.ListTitlesFiledUnder(ctx, sqlcgen.ListTitlesFiledUnderParams{
		NodeID: folder.nodeID, After: after, Before: before, ButAfter: butAfter, ButBefore: butBefore,
	})
	if err != nil {
		return false, fmt.Errorf("list the titles beside %s: %w", folder.path, err)
	}
	if len(outside) != 1 {
		return false, nil
	}
	inside, err := queries.ListTitlesFiledUnder(ctx, sqlcgen.ListTitlesFiledUnderParams{
		NodeID: folder.nodeID, After: butAfter, Before: butBefore, ButAfter: butBefore, ButBefore: butBefore,
	})
	if err != nil {
		return false, fmt.Errorf("list the titles under %s: %w", folder.path, err)
	}
	for _, title := range inside {
		if title != outside[0] {
			return false, nil
		}
	}
	return true, nil
}
