// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
)

// showsOver is the Shows library over folders, each "node:path", in the folders form.
func showsOver(places ...string) map[string]any {
	shows := newShows("")
	delete(shows, "nodeName")
	delete(shows, "rootPaths")
	folders := []map[string]string{}
	for _, place := range places {
		nodeName, path, _ := strings.Cut(place, ":")
		folders = append(folders, map[string]string{"nodeName": nodeName, "path": path})
	}
	shows["folders"] = folders
	return shows
}

// A library is created over folders, each with its node (file-picker.md §7); the form of one node's
// rootPaths is kept, and both forms at once, or neither, are refused at body.folders.
func TestLibraries_AnAdminCreatesOneOverFoldersEachWithItsNode(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media/shows", "/media/films")
	both := showsOver("local:/media/shows")
	both["nodeName"], both["rootPaths"] = "local", []string{"/media/shows"}
	wantInvalidAt(t, harness.do(t, http.MethodPost, "/libraries", admin, both),
		http.StatusUnprocessableEntity, "body.folders")
	neither := showsOver()
	delete(neither, "folders")
	wantInvalidAt(t, harness.do(t, http.MethodPost, "/libraries", admin, neither),
		http.StatusUnprocessableEntity, "body.folders")
	created := harness.do(t, http.MethodPost, "/libraries", admin, showsOver("local:/media/shows"))
	if created.status != http.StatusCreated {
		t.Fatalf("POST /libraries over folders = %d %s", created.status, created.body)
	}
	films := newShows("/media/films")
	films["name"] = "Films"
	if made := harness.do(t, http.MethodPost, "/libraries", admin, films); made.status != http.StatusCreated {
		t.Fatalf("POST /libraries over one node's rootPaths = %d %s", made.status, made.body)
	}
	if !slices.Equal(harness.nodes.scanned, []string{"/media/shows", "/media/films"}) {
		t.Errorf("scans asked for of %v, want each new library's folder", harness.nodes.scanned)
	}
}

// A folder of the folders form refused is named by its place, body.folders[1].path, at a create and
// at its preview; a node not connected is named at body.folders[1].nodeName, its name said, and not
// as a node silent, which would be the server's own trouble (file-picker.md §7).
func TestLibraries_ARefusedFolderIsNamedByItsPlace(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media/shows")
	for _, path := range []string{"/libraries", "/libraries/preview"} {
		wantInvalidAt(t, harness.do(t, http.MethodPost, path, admin, showsOver("local:/media/shows", "local:/etc")),
			http.StatusUnprocessableEntity, "body.folders[1].path")
		away := harness.do(t, http.MethodPost, path, admin, showsOver("local:/media/shows", "nas:/tank"))
		wantInvalidAt(t, away, http.StatusUnprocessableEntity, "body.folders[1].nodeName")
		if !strings.Contains(away.body, `\"nas\"`) {
			t.Errorf("POST %s with a node not connected = %s, want it to name the node", path, away.body)
		}
	}
}
