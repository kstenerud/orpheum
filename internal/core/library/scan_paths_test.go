// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/testutil"
)

// An outside tool's paths are scanned in every library folder holding them, on path boundaries and
// whatever the library's change detection, a file's as its folder, each scan once; a path under no
// library, or one not absolute, scans nothing; the paths reach the log at debug alone (D619).
func TestScanSchedule_AnOutsideToolsPathsScanTheLibraryFoldersHoldingThem(t *testing.T) {
	t.Parallel()
	world := newHarnessAt(t, "/srv/films") // the harness's library has a folder elsewhere (D671 §2)
	for _, made := range []NewLibrary{
		{Name: "Kept", ChangeDetection: "manual", Folders: onNode(world.nodeID, "/media/films")},
		{Name: "Watched", ChangeDetection: "watch", Folders: onNode(world.nodeID, "/media/shows")},
	} {
		made.Kind, made.MetadataSource = "movie", "nfo"
		if _, err := Create(t.Context(), world.database, world.clock, made); err != nil {
			t.Fatal(err)
		}
	}
	requests := &scheduledRequests{}
	logged := &testutil.Log{}
	logger := slog.New(slog.NewTextHandler(logged, &slog.HandlerOptions{Level: slog.LevelDebug}))
	schedule := NewScanSchedule(world.database, requests, world.settings, world.clock, logger)
	held, err := schedule.TakePaths(t.Context(), []string{
		"/media/films2/a", "/media/films/a/a.mkv", "/media/shows/b", "/media/shows/b/c.srt", "media/films/a",
		"/elsewhere", "/media",
	})
	if err != nil {
		t.Fatal(err)
	}
	var asked []string
	for index, each := range requests.asked {
		asked = append(asked, each.RootPath+" "+requests.scopes[index])
	}
	want := []string{"/media/films a", "/media/shows b", "/media/films .", "/media/shows ."}
	if !slices.Equal(asked, want) || held != 4 {
		t.Errorf("the paths asked for %q, %d held; want %q, 4 held", asked, held, want)
	}
	scanned := testutil.LineWith(t, logged.String(), "outsidePathScanned")
	if !strings.Contains(scanned, "level=INFO") ||
		!strings.Contains(scanned, fmt.Sprintf("rootId=%d ", world.folderID(t, "/media/films"))) ||
		strings.Contains(scanned, "/media") {
		t.Errorf("a path scanned is said %s; want it at INFO by its folder's rootId, with no path", scanned)
	}
	for line := range strings.Lines(logged.String()) {
		if strings.Contains(line, "/media") && !strings.Contains(line, "level=DEBUG") {
			t.Errorf("a path reaches the log above debug: %s", line)
		}
	}
}
