// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// rootsOf is the folders of the libraries GET /libraries lists for session, in order.
func (harness testHarness) rootsOf(t *testing.T, session string) []api.RootBody {
	t.Helper()
	got := harness.do(t, http.MethodGet, "/libraries", session, nil)
	var listed api.LibrariesOutput
	if err := json.Unmarshal([]byte(got.body), &listed.Body); err != nil || got.status != http.StatusOK {
		t.Fatalf("GET /libraries = %d %s", got.status, got.body)
	}
	var roots []api.RootBody
	for _, each := range listed.Body.Libraries {
		roots = append(roots, each.Roots...)
	}
	return roots
}

// The library's folder says since when it and each disk inside it have been offline, the longest
// offline first (D41, D832 §5).
func TestLibraries_SaysSinceWhenEachFolderAndDiskHasBeenOffline(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	storetest.ExecRaw(t, harness.databasePath,
		`INSERT INTO root_state (node_id, root_path, last_scan_outcome, last_scan_at_ms)
		 VALUES (1, '/media', 'unreadable', 9000)`,
		`INSERT INTO unavailable_place (node_id, path, root_path, unavailable_since_at_ms, cause)
		 VALUES (1, '/media', '/media', 5000, 'unread')`,
		`INSERT INTO root_mount (node_id, root_path, mount_path, filesystem_device, is_present)
		 VALUES (1, '/media', '/media/disk1', 21, 0)`,
		`INSERT INTO unavailable_place (node_id, path, root_path, unavailable_since_at_ms, cause)
		 VALUES (1, '/media/disk1', '/media', 3000, 'missing')`)
	roots := harness.rootsOf(t, admin)
	want := []api.RootOfflineBody{{MountPath: "/media/disk1", OfflineAtMs: 3000}, {OfflineAtMs: 5000}}
	if len(roots) != 1 || !slices.Equal(roots[0].Offline, want) {
		t.Errorf("roots = %+v, want /media's disk offline since 3000 and the folder since its first missing scan, "+
			"5000 (D41)", roots)
	}
}

// How many of a held-back scan's removals are named is a setting (the constants sweep, 2026-10-20):
// at two, two are, and all three counted.
func TestLibraries_NamesAsManyOfAHeldBackScansRemovalsAsTheSettingSays(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	storetest.ExecRaw(t, harness.databasePath,
		`INSERT INTO root_state (node_id, root_path, last_scan_outcome, last_scan_at_ms, withheld_scan_started_at_ms,
		 withheld_reason) VALUES (1, '/media', 'withheld', 9000, 5000, 'the scan would remove 3 of 5 files')`)
	harness.setSetting(t, string(settings.ScanWithheldRemovalsNamed), "2")
	roots := harness.rootsOf(t, admin)
	want := []string{"/media/Film (2001).mp4", "/media/Film (2002).mkv"}
	if len(roots) != 1 || roots[0].Waiting == nil || !slices.Equal(roots[0].Waiting.FirstPaths, want) ||
		roots[0].Waiting.FileCount != 3 {
		t.Errorf("roots, two named = %+v; want the first two of three", roots)
	}
}

// The library's folder says what its held-back scan would remove, since when, and what its scans could
// not read with the platform's account of why, there and nowhere else (D277, D832 §4–5).
func TestLibraries_SaysWhatAHeldBackScanWouldRemoveAndWhatCouldNotBeRead(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	librarytest.File(t, harness.database, librarytest.FileSpec{
		ID: 4, LibraryID: 1, NodeID: 1, Path: "/media/Locked", Filing: "errored", FilingReason: "permissionDenied",
		ErrorDetailJSON: `{"text":"permission denied","ownerUid":0,"groupGid":0,"modeText":"drwxr-x---",` +
			`"occurrenceCount":1}`,
		FirstSeenAtMs: 7000, LastSeenAtMs: 9000,
	})
	librarytest.File(t, harness.database, librarytest.FileSpec{
		ID: 5, LibraryID: 1, NodeID: 1, Path: "/media/Locked/Inside.mkv", Filing: "listed",
	})
	storetest.ExecRaw(t, harness.databasePath,
		`INSERT INTO root_state (node_id, root_path, last_scan_outcome, last_scan_at_ms, withheld_scan_started_at_ms,
		 withheld_reason) VALUES (1, '/media', 'withheld', 9000, 5000, 'the scan would remove 3 of 5 files')`)
	roots := harness.rootsOf(t, admin)
	if len(roots) != 1 {
		t.Fatalf("roots = %+v; want /media", roots)
	}
	root := roots[0]
	if len(root.Offline) != 0 {
		t.Errorf("offline = %+v while only removals wait; want nothing (D277 §1)", root.Offline)
	}
	wantPaths := []string{"/media/Film (2001).mp4", "/media/Film (2002).mkv", "/media/notes.txt"}
	if root.Waiting == nil || root.Waiting.FileCount != 3 || !slices.Equal(root.Waiting.FirstPaths, wantPaths) ||
		root.Waiting.WaitingAtMs != 5000 {
		t.Errorf("waiting = %+v; want /media's 3 unseen files, not what is under the folder it could not read",
			root.Waiting)
	}
	if len(root.Unread) != 1 || root.Unread[0].Path != "/media/Locked" ||
		root.Unread[0].ErrorDetail.ModeText != "drwxr-x---" || root.Unread[0].FoundAtMs != 7000 {
		t.Errorf("unread = %+v; want /media/Locked with its mode", root.Unread)
	}
	counted := harness.do(t, http.MethodGet, "/needs-attention", admin, nil)
	if !strings.Contains(counted.body, `"waitingRootCount":1`) || !strings.Contains(counted.body, `"unreadCount":1`) {
		t.Errorf("GET /needs-attention = %s; want one folder waiting and one path unread", counted.body)
	}
	system := harness.do(t, http.MethodGet, "/system?sections=true", admin, nil)
	for _, gone := range []string{`"waiting"`, `"unread"`, `"offline"`, `"filingReports"`} {
		if strings.Contains(system.body, gone) {
			t.Errorf("GET /system holds %s; want it on the library's folders alone (D832 §4–5)", gone)
		}
	}
}
