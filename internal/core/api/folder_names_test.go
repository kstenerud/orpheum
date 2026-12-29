// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// FolderNames answers as a node's byte socket would: the fake's folders' paths after the cursor, in
// byte order, limit of them at most; a silent node fails.
func (fake *fakeNodeBytes) FolderNames(
	_ context.Context, _ int64, request nodeproto.FolderNamesRequest,
) (nodeproto.FolderNamesPage, error) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.folderNamesAsked = append(fake.folderNamesAsked, request)
	if fake.isSilent {
		return nodeproto.FolderNamesPage{}, errors.New("the node answered 500 Internal Server Error")
	}
	var paths []string
	for target := range fake.files {
		if path, isFolder := strings.CutPrefix(target, "folder:"); isFolder && path > request.Cursor {
			paths = append(paths, path)
		}
	}
	slices.Sort(paths)
	page := nodeproto.FolderNamesPage{Paths: paths, IsDone: true}
	if len(paths) > request.Limit {
		page = nodeproto.FolderNamesPage{Paths: paths[:request.Limit], NextCursor: paths[request.Limit-1]}
	}
	return page, nil
}

// An admin walks a node's folders a page at a time through the folder search, from a cursor inside
// its roots alone; a node that does not answer says so; a person who is not an admin walks none
// (file-picker.md §6).
func TestLibraries_AnAdminWalksANodesFoldersAPageAtATime(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media")
	harness.nodeBytes.mutex.Lock()
	for _, folder := range []string{"/media", "/media/films", "/media/films/Arkon", "/media/shows"} {
		harness.nodeBytes.files["folder:"+folder] = ""
	}
	harness.nodeBytes.mutex.Unlock()
	names := func(cursor, limit string) string {
		return "/nodes/local/folder-names?" + url.Values{"cursor": {cursor}, "limit": {limit}}.Encode()
	}
	var walked []string
	cursor := ""
	for range 4 {
		var page api.NodeFolderNamesOutput
		harness.readJSON(t, names(cursor, "3"), admin, &page.Body)
		walked = append(walked, page.Body.Paths...)
		if page.Body.IsDone {
			break
		}
		cursor = page.Body.NextCursor
	}
	if want := []string{"/media", "/media/films", "/media/films/Arkon", "/media/shows"}; !slices.Equal(walked, want) {
		t.Errorf("the walk three at a time = %v; want %v", walked, want)
	}
	harness.nodeBytes.mutex.Lock()
	asked := slices.Clone(harness.nodeBytes.folderNamesAsked)
	harness.nodeBytes.mutex.Unlock()
	want := []nodeproto.FolderNamesRequest{{Limit: 3}, {Cursor: "/media/films/Arkon", Limit: 3}}
	if !slices.Equal(asked, want) {
		t.Errorf("the node was asked for %+v; want %+v", asked, want)
	}
	var whole api.NodeFolderNamesOutput
	harness.readJSON(t, "/nodes/local/folder-names", admin, &whole.Body)
	if !whole.Body.IsDone || len(whole.Body.Paths) != 4 {
		t.Errorf("a page of the default limit = %+v; want every folder, done", whole.Body)
	}
	for _, outside := range []string{"/etc", "/media/../etc"} {
		wantInvalidAt(t, harness.do(t, http.MethodGet, names(outside, "10"), admin, nil),
			http.StatusUnprocessableEntity, "query.cursor")
	}
	for _, limit := range []string{"0", "2001"} {
		if refused := harness.do(t, http.MethodGet, names("", limit), admin, nil); refused.status !=
			http.StatusUnprocessableEntity {
			t.Errorf("a limit of %s = %d %s; want refused", limit, refused.status, refused.body)
		}
	}
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.isSilent = true
	harness.nodeBytes.mutex.Unlock()
	wantError(t, harness.do(t, http.MethodGet, names("", "10"), admin, nil),
		http.StatusServiceUnavailable, api.CodeNodeSilent)
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	wantError(t, harness.do(t, http.MethodGet, names("", "10"), harness.signIn(t, "partner", "partner-password"),
		nil), http.StatusForbidden, api.CodeForbidden)
}
