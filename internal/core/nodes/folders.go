// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"context"
	"errors"
	"log/slog"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// FolderID is the core's id of the folder at path on node nodeID, a configured root or a library
// folder alike, made the first time the core meets the pair and never deleted nor reused
// (node_folder; proposals-2026-12-02 E1). A line at INFO or above names a folder by it as rootId,
// never by its path (go.md §10): this says the id and the path beside it, at DEBUG, and a problem
// report lists every folder's. It is 0 when the database could not say, which the warning it logs
// explains. Inside a write, FolderIDIn takes the write's queries instead.
func FolderID(ctx context.Context, database *store.Database, logger *slog.Logger, nodeID int64, path string) int64 {
	key := sqlcgen.GetNodeFolderIDParams{NodeID: nodeID, NodePath: path}
	id, err := store.OrNotFound(database.Read().GetNodeFolderID(ctx, key))
	if errors.Is(err, store.ErrNotFound) {
		err = database.Write(ctx, func(queries *sqlcgen.Queries) error {
			var madeErr error
			id, madeErr = folderIDMade(ctx, queries, key)
			return madeErr
		})
	}
	return saidFolderID(ctx, logger, key, id, err)
}

// FolderIDIn is FolderID inside a write, by its queries.
func FolderIDIn(ctx context.Context, queries *sqlcgen.Queries, logger *slog.Logger, nodeID int64, path string) int64 {
	key := sqlcgen.GetNodeFolderIDParams{NodeID: nodeID, NodePath: path}
	id, err := folderIDMade(ctx, queries, key)
	return saidFolderID(ctx, logger, key, id, err)
}

// FolderIDs are the core's ids of the folders at paths on node nodeID, in their order, each as
// FolderID gives it: a node's hello names its roots, and a library folder added the folders it takes
// the place of.
func FolderIDs(
	ctx context.Context, database *store.Database, logger *slog.Logger, nodeID int64, paths []string,
) []int64 {
	ids := make([]int64, 0, len(paths))
	for _, path := range paths {
		ids = append(ids, FolderID(ctx, database, logger, nodeID, path))
	}
	return ids
}

// KnownFolderID is the core's id of the folder at path on node nodeID when the core has met it, and
// whether it has: for a line naming a folder that is no root and no library folder, as one a person
// typed that adds nothing, which is given no id of its own (node_folder's rows are a hello's roots and
// the library folders added). Its path is said at DEBUG beside it.
func KnownFolderID(ctx context.Context, database *store.Database, nodeID int64, path string) (int64, bool) {
	id, err := database.Read().GetNodeFolderID(ctx, sqlcgen.GetNodeFolderIDParams{NodeID: nodeID, NodePath: path})
	return id, err == nil
}

// folderIDMade is the folder's id, its row made first when there is none.
func folderIDMade(ctx context.Context, queries *sqlcgen.Queries, key sqlcgen.GetNodeFolderIDParams) (int64, error) {
	if err := queries.InsertNodeFolder(ctx, sqlcgen.InsertNodeFolderParams(key)); err != nil {
		return 0, err
	}
	return queries.GetNodeFolderID(ctx, key)
}

// saidFolderID logs the folder's id beside its path, at DEBUG, or why there is none, and is the id.
func saidFolderID(
	ctx context.Context, logger *slog.Logger, key sqlcgen.GetNodeFolderIDParams, id int64, err error,
) int64 {
	if err != nil {
		logger.WarnContext(ctx, "a folder's id could not be read or made; its lines name it 0",
			slogx.EventKey, "folderIdFailed", "nodeId", key.NodeID, "err", err)
		return 0
	}
	logger.DebugContext(ctx, "a folder's id is its path's",
		slogx.EventKey, "folderIs", "rootId", id, "nodeId", key.NodeID, "rootPath", key.NodePath)
	return id
}
