// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
)

// shelveFolders adds, after shelve's and shelveOtherVideos's libraries, files in folders nested in
// library 1's, named so that their paths sort otherwise than names one by one do; and library 3, a
// film library with no video.
func (harness testHarness) shelveFolders(t *testing.T) {
	t.Helper()
	harness.shelve(t)
	harness.shelveOtherVideos(t)
	for index, path := range []string{"/m/a/x/1.mkv", "/m/a b/2.mkv", "/m/a-b/3.mkv", "/m/a/y/z/4.mkv"} {
		id := int64(60 + index)
		librarytest.File(t, harness.database, librarytest.FileSpec{
			ID: id, LibraryID: 1, NodeID: 1, Path: path, PayloadHash: []byte{byte(id)}, Filing: "unidentified",
		})
	}
	librarytest.LibraryOn(t, harness.database, 1,
		librarytest.Library{Name: "Empty", Kind: "movie", MetadataSource: "nfo", Root: "/e"})
}

// folderNamesOf is every path GET /libraries/{id}/folder-names gives the library, a page of limit at
// a time, failing the test when a page but the last says it is done, or the last does not.
func (harness testHarness) folderNamesOf(t *testing.T, token string, libraryID int64, limit int) []string {
	t.Helper()
	paths := []string{}
	cursor := ""
	for range 100 {
		var page api.LibraryFolderNamesOutput
		harness.readJSON(t, fmt.Sprintf("/libraries/%d/folder-names?limit=%d&cursor=%s", libraryID, limit,
			url.QueryEscape(cursor)), token, &page.Body)
		if len(page.Body.Paths) > limit {
			t.Fatalf("library %d's page after %q gave %d paths; want %d at most", libraryID, cursor,
				len(page.Body.Paths), limit)
		}
		paths = append(paths, page.Body.Paths...)
		if page.Body.IsDone {
			if page.Body.NextCursor != "" {
				t.Errorf("library %d's last page said next cursor %q; want none", libraryID, page.Body.NextCursor)
			}
			return paths
		}
		if len(page.Body.Paths) == 0 || page.Body.NextCursor != page.Body.Paths[len(page.Body.Paths)-1] {
			t.Fatalf("library %d's page after %q gave %q, next cursor %q; want the last path given", libraryID,
				cursor, page.Body.Paths, page.Body.NextCursor)
		}
		cursor = page.Body.NextCursor
	}
	t.Fatalf("library %d's folder names did not end in 100 pages", libraryID)
	return nil
}

// foldersWalked is every folder's path GET /libraries/{id}/folders lists in the library, walking it
// from its top.
func (harness testHarness) foldersWalked(t *testing.T, token string, libraryID int64) []string {
	t.Helper()
	walked := []string{}
	toRead := []string{""}
	for len(toRead) > 0 {
		folder := toRead[0]
		toRead = toRead[1:]
		var read api.FolderOutput
		harness.readJSON(t, fmt.Sprintf("/libraries/%d/folders?sort=name&folder=%s", libraryID,
			url.QueryEscape(folder)), token, &read.Body)
		for _, subfolder := range read.Body.Subfolders {
			walked = append(walked, subfolder.Path)
			toRead = append(toRead, subfolder.Path)
		}
	}
	return walked
}

// A library's folder names are every folder its folders list, at any depth, written as they write a
// folder's path, depth first with names compared one by one in byte order, from the database alone
// (file-picker.md §6, §12): the same at every page size, an other library's from its titles, and none
// for a library with no video.
func TestLibraryFolderNames_AreEveryFolderItsFoldersListAPageAtATime(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFolders(t)
	films := []string{"BB", "a", "a/x", "a/y", "a/y/z", "a b", "a-b"}
	for _, limit := range []int{1, 2, 3, 6, 7, 2000} {
		if got := harness.folderNamesOf(t, admin, 1, limit); !slices.Equal(got, films) {
			t.Errorf("library 1's folder names a page of %d at a time = %q; want %q", limit, got, films)
		}
	}
	for _, libraryID := range []int64{1, 2} {
		named := harness.folderNamesOf(t, admin, libraryID, 2000)
		walked := harness.foldersWalked(t, admin, libraryID)
		slices.Sort(walked)
		if sorted := slices.Sorted(slices.Values(named)); !slices.Equal(sorted, walked) {
			t.Errorf("library %d's folder names = %q; want the folders its folders list, %q", libraryID, named,
				walked)
		}
	}
	empty := harness.do(t, http.MethodGet, "/libraries/3/folder-names", admin, nil)
	if empty.status != http.StatusOK || !strings.Contains(empty.body, `"paths":[]`) ||
		!strings.Contains(empty.body, `"isDone":true`) || strings.Contains(empty.body, "nextCursor") {
		t.Errorf("the empty library's folder names = %d %s; want no path, done", empty.status, empty.body)
	}
	after := harness.do(t, http.MethodGet, "/libraries/1/folder-names?cursor=a%2Fy%2Fz", admin, nil)
	if after.status != http.StatusOK || !strings.Contains(after.body, `"paths":["a b","a-b"]`) {
		t.Errorf("library 1's folder names after a/y/z = %d %s; want a b and a-b", after.status, after.body)
	}
}

// One library's folders are never named in another's answer: library 1's and library 2's share none,
// though both are on one node.
func TestLibraryFolderNames_NameOnlyTheLibrarysOwnFolders(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFolders(t)
	films, others := harness.folderNamesOf(t, admin, 1, 2000), harness.folderNamesOf(t, admin, 2, 2000)
	if want := []string{"2018 Wedding", "2019", "Trip"}; !slices.Equal(others, want) {
		t.Errorf("library 2's folder names = %q; want %q", others, want)
	}
	for _, path := range others {
		if slices.Contains(films, path) {
			t.Errorf("library 1's folder names %q hold library 2's %q", films, path)
		}
	}
}

// A person reaches a library's folder names as they reach its folders: those of a library their role
// lists, and no other, which is refused as GET /libraries/{id}/folders refuses it, as one that does
// not exist (D243 §4).
func TestLibraryFolderNames_ReachAndRefuseAsTheLibrarysFoldersDo(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFolders(t)
	made := harness.do(t, http.MethodPost, "/roles", admin, map[string]any{
		"name": "films only", "capabilities": []string{}, "libraries": []map[string]any{{"libraryId": 1}},
	})
	if made.status != http.StatusCreated {
		t.Fatalf("POST /roles = %d %s", made.status, made.body)
	}
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "viewer", Password: "viewer-password", Role: "films only"}); err != nil {
		t.Fatal(err)
	}
	viewer := harness.signIn(t, "viewer", "viewer-password")
	if got, want := harness.folderNamesOf(t, viewer, 1, 2000), harness.folderNamesOf(t, admin, 1, 2000); !slices.Equal(
		got, want) {
		t.Errorf("the viewer's folder names of library 1 = %q; want the admin's, %q", got, want)
	}
	stranger := harness.signInStranger(t, admin)
	for _, refused := range []struct {
		who, token string
		libraryID  int64
	}{{"the viewer", viewer, 2}, {"the stranger", stranger, 1}, {"the stranger", stranger, 2}} {
		folders := harness.do(t, http.MethodGet, fmt.Sprintf("/libraries/%d/folders?sort=name", refused.libraryID),
			refused.token, nil)
		names := harness.do(t, http.MethodGet, fmt.Sprintf("/libraries/%d/folder-names", refused.libraryID),
			refused.token, nil)
		wantError(t, folders, http.StatusNotFound, api.CodeNotFound)
		wantError(t, names, http.StatusNotFound, api.CodeNotFound)
		if names.body != folders.body {
			t.Errorf("%s's folder names of library %d = %s; want refused as its folders are, %s", refused.who,
				refused.libraryID, names.body, folders.body)
		}
	}
}
