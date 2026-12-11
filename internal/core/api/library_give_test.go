// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
)

// D671 §8: an admin gives a library's live folder to another library: it is the other's at once, no
// scan asked for, and what adding it there would refuse is refused.
func TestLibraries_AnAdminGivesALibrarysFolderToAnother(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media")
	for _, body := range []map[string]any{newShows("/media/video/shows"), {
		"name": "Films", "kind": "film", "metadataSource": "tmdb", "changeDetection": "manual",
		"isWritable": false, "nodeName": "local", "rootPaths": []string{"/media/films"},
	}} {
		if created := harness.do(t, http.MethodPost, "/libraries", admin, body); created.status != http.StatusCreated {
			t.Fatalf("POST /libraries = %d %s", created.status, created.body)
		}
	}
	scanned := slices.Clone(harness.nodes.scanned)
	given := harness.do(t, http.MethodPost, "/libraries/1/roots/give", admin,
		map[string]any{"nodeName": "local", "path": "/media/video/shows", "toLibraryId": 2})
	if given.status != http.StatusAccepted {
		t.Fatalf("POST /libraries/1/roots/give = %d %s", given.status, given.body)
	}
	if !slices.Equal(harness.nodes.scanned, scanned) {
		t.Errorf("scans asked for after the give = %v; want none more than %v", harness.nodes.scanned, scanned)
	}
	listed := harness.do(t, http.MethodGet, "/libraries", admin, nil)
	if at := strings.Index(listed.body, `"rootPath":"/media/video/shows"`); at < 0 ||
		at < strings.Index(listed.body, `"name":"Films"`) {
		t.Errorf("GET /libraries = %s; want the folder given among the films'", listed.body)
	}
	wantInvalidAt(t, harness.do(t, http.MethodPost, "/libraries/1/roots/give", admin,
		map[string]any{"nodeName": "local", "path": "/media/video/shows", "toLibraryId": 2}),
		http.StatusUnprocessableEntity, "body.path")
	if added := harness.do(t, http.MethodPost, "/libraries/1/roots", admin,
		map[string]any{"nodeName": "local", "path": "/media/films/inner"}); added.status != http.StatusAccepted {
		t.Fatalf("POST /libraries/1/roots inside the films' folder = %d %s", added.status, added.body)
	}
	wantInvalidAt(t, harness.do(t, http.MethodPost, "/libraries/1/roots/give", admin,
		map[string]any{"nodeName": "local", "path": "/media/films/inner", "toLibraryId": 2}),
		http.StatusUnprocessableEntity, "body.path")
	wantError(t, harness.do(t, http.MethodPost, "/libraries/2/roots/give", admin,
		map[string]any{"nodeName": "local", "path": "/media/films", "toLibraryId": 9}),
		http.StatusNotFound, api.CodeNotFound)
}

// D671 §10: GET /libraries says, of a library, each folder it had that another library has now, with
// that library's id, which POST /libraries/{nowInLibraryId}/roots/give gives back; the library that
// has it says nothing of it.
func TestLibraries_ALibrarySaysEachFolderAnotherLibraryHasNow(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media")
	for _, body := range []map[string]any{newShows("/media/video/shows"), {
		"name": "Films", "kind": "film", "metadataSource": "tmdb", "changeDetection": "manual",
		"isWritable": false, "nodeName": "local", "rootPaths": []string{"/media/films"},
	}} {
		if created := harness.do(t, http.MethodPost, "/libraries", admin, body); created.status != http.StatusCreated {
			t.Fatalf("POST /libraries = %d %s", created.status, created.body)
		}
	}
	given := harness.do(t, http.MethodPost, "/libraries/1/roots/give", admin,
		map[string]any{"nodeName": "local", "path": "/media/video/shows", "toLibraryId": 2})
	if given.status != http.StatusAccepted {
		t.Fatalf("POST /libraries/1/roots/give = %d %s", given.status, given.body)
	}
	listed := harness.do(t, http.MethodGet, "/libraries", admin, nil)
	var said struct {
		Libraries []struct {
			ID                         int64            `json:"id"`
			FoldersNowInAnotherLibrary []map[string]any `json:"foldersNowInAnotherLibrary"`
		} `json:"libraries"`
	}
	if err := json.Unmarshal([]byte(listed.body), &said); err != nil {
		t.Fatalf("GET /libraries = %s: %v", listed.body, err)
	}
	got := map[int64]string{}
	for _, each := range said.Libraries {
		got[each.ID] = fmt.Sprint(each.FoldersNowInAnotherLibrary)
	}
	want := map[int64]string{1: "[map[nodeName:local nowInLibraryId:2 rootPath:/media/video/shows]]", 2: "[]"}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("each library's foldersNowInAnotherLibrary = %v; want %v", got, want)
	}
}

// D671 §11: of a watched library's folders, GET /libraries says one watched by the watch of another
// library's folder above it with that folder and library, and one its node has said nothing of with
// the core's own cause: its node connected and not yet saying, or not connected.
func TestLibraries_AWatchedFolderSaysTheFolderAboveItOrWhyItsNodeSaysNothing(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media")
	for name, folder := range map[string]string{
		"Outer": "/media/watched", "Inner": "/media/watched/inner", "Quiet": "/media/quiet",
	} {
		body := newShows(folder)
		body["name"], body["changeDetection"] = name, "watch"
		if created := harness.do(t, http.MethodPost, "/libraries", admin, body); created.status != http.StatusCreated {
			t.Fatalf("POST /libraries %s = %d %s", name, created.status, created.body)
		}
	}
	watchOf := func() map[string]string {
		listed := harness.do(t, http.MethodGet, "/libraries", admin, nil)
		var said struct {
			Libraries []struct {
				Roots []struct {
					RootPath string         `json:"rootPath"`
					Watch    map[string]any `json:"watch"`
				} `json:"roots"`
			} `json:"libraries"`
		}
		if err := json.Unmarshal([]byte(listed.body), &said); err != nil {
			t.Fatalf("GET /libraries = %s: %v", listed.body, err)
		}
		watches := map[string]string{}
		for _, each := range said.Libraries {
			for _, root := range each.Roots {
				watches[root.RootPath] = fmt.Sprint(root.Watch)
			}
		}
		return watches
	}
	want := map[string]string{
		"/media/watched": "map[cause: isWatching:true]",
		"/media/watched/inner": "map[cause: " +
			"folderAbove:map[libraryName:Outer rootPath:/media/watched] isWatching:true]",
		"/media/quiet": "map[cause:nodeHasNotSaid isWatching:false]",
	}
	if got := watchOf(); fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("each folder's watch = %v; want %v", got, want)
	}
	harness.nodes.isAway.Store(true)
	if got := watchOf()["/media/quiet"]; got != "map[cause:nodeNotConnected isWatching:false]" {
		t.Errorf("the folder's watch, its node away = %s; want nodeNotConnected", got)
	}
}
