// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes_test

import (
	"fmt"
	"log/slog"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// A folder's id is made the first time the core meets its node and path, the same each time after,
// another for the same path on another node, and every library folder added has one at once
// (proposals-2026-12-02 E1): a line names a folder by it, and the DEBUG line says its path.
func TestFolderID_IsMadeOnceForANodesPathAndALibraryFolderHasOne(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	logged := &testutil.Log{}
	logger := slog.New(slog.NewTextHandler(logged, &slog.HandlerOptions{Level: slog.LevelDebug}))
	var den, attic int64
	err := database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		var inserting error
		den, inserting = queries.InsertNode(t.Context(), sqlcgen.InsertNodeParams{Name: "den", EnrolledAtMs: 1})
		if inserting != nil {
			return inserting
		}
		attic, inserting = queries.InsertNode(t.Context(), sqlcgen.InsertNodeParams{Name: "attic", EnrolledAtMs: 1})
		return inserting
	})
	if err != nil {
		t.Fatal(err)
	}
	first := nodes.FolderID(t.Context(), database, logger, den, "/srv/films")
	if again := nodes.FolderID(t.Context(), database, logger, den, "/srv/films"); first == 0 || again != first {
		t.Errorf("the folder's ids = %d then %d; want one id, not 0, each time", first, again)
	}
	if other := nodes.FolderID(t.Context(), database, logger, attic, "/srv/films"); other == 0 || other == first {
		t.Errorf("the same path on another node = %d; want an id of its own, not %d", other, first)
	}
	logged.AwaitEvent(t, "folderIs", "level=DEBUG", "nodeId=", "rootPath=/srv/films")
	storetest.ExecRaw(t, database.Path(),
		`INSERT INTO library (id, name, kind, metadata_source, change_detection, check_every_hours,
		   is_writable, created_at_ms)
		 VALUES (7, 'shelf', 'movie', 'tmdb', 'manual', 6, 0, 1)`,
		fmt.Sprintf(`INSERT INTO library_root (library_id, node_id, node_path) VALUES (7, %d, '/srv/shows')`, den))
	added, err := database.Read().GetNodeFolderID(t.Context(),
		sqlcgen.GetNodeFolderIDParams{NodeID: den, NodePath: "/srv/shows"})
	if err != nil || added <= first {
		t.Errorf("the library folder added has id %d, %v; want one made as it was added", added, err)
	}
}
