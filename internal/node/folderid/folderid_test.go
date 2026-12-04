// SPDX-License-Identifier: AGPL-3.0-or-later

package folderid

import (
	"log/slog"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// A folder is named by the id the core last gave its path, and 0 for a path it named none for; nil
// names leave the last, and the path is said beside the id at DEBUG (proposals-2026-12-02 E1).
func TestIndex_NamesAFolderByTheIDTheCoreLastGaveItsPath(t *testing.T) {
	t.Parallel()
	logged := &testutil.Log{}
	logger := slog.New(slog.NewTextHandler(logged, &slog.HandlerOptions{Level: slog.LevelDebug}))
	var unwired *Index
	if id := unwired.Said(t.Context(), logger, "/media"); id != 0 {
		t.Errorf("a node with no index names /media %d; want 0", id)
	}
	index := New()
	index.Take([]nodeproto.FolderName{{ID: 3, Path: "/media"}, {ID: 7, Path: "/media/films"}})
	if id := index.Said(t.Context(), logger, "/media/films"); id != 7 {
		t.Errorf("/media/films is named %d; want 7, the core's", id)
	}
	index.Take(nil)
	if id := index.Said(t.Context(), logger, "/media"); id != 3 {
		t.Errorf("after names from a core that sends none, /media is named %d; want 3, the last", id)
	}
	index.Take([]nodeproto.FolderName{{ID: 9, Path: "/media/shows"}})
	if id := index.Said(t.Context(), logger, "/media"); id != 0 {
		t.Errorf("a folder the core no longer names is named %d; want 0", id)
	}
	said := testutil.LinesWith(logged.String(), "folderIs")
	if len(said) != 4 || !strings.Contains(said[1], "level=DEBUG") ||
		!strings.Contains(said[1], "rootId=7 rootPath=/media/films") {
		t.Errorf("the ids' paths are said as %q; want each id beside its path at DEBUG", said)
	}
}
