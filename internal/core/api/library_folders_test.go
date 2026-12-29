// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"maps"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// ListFolders answers as a node's byte socket would: the folders in the folder asked for, as the
// fake's files hold them, a folder per name under it, and its files where asked, a file per name under
// it; a folder's own count is how many of its folders it counts. A folder marked notAllowed fails as
// one the node may not read.
func (fake *fakeNodeBytes) ListFolders(
	_ context.Context, _ int64, request nodeproto.FoldersRequest,
) (nodeproto.FolderListing, error) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.foldersAsked = append(fake.foldersAsked, request)
	path := request.Path
	if _, isNotAllowed := fake.files["notAllowed:"+path]; isNotAllowed {
		return nodeproto.FolderListing{
			Path: path, State: nodeproto.ProbeFailed, Failure: "permission denied",
			FailureKind: nodeproto.FolderNotAllowed,
		}, nil
	}
	listing := nodeproto.FolderListing{
		Path: path, State: nodeproto.ProbeReadable, Folders: namesUnder(fake.files, "folder:"+path+"/"),
		HiddenCount: 1,
	}
	if request.IncludesFiles {
		listing.Files = namesUnder(fake.files, "file:"+path+"/")
	}
	if fake.toldOfFolders != nil {
		fake.toldOfFolders(&listing)
	}
	if request.OmitsCounts {
		return listing, nil
	}
	own := int64(0)
	listing.OwnVideoCount = &own
	for _, name := range listing.Folders {
		if count, isCounted := fake.files["videos:"+path+"/"+name]; isCounted {
			if listing.VideoCounts == nil {
				listing.VideoCounts = map[string]int64{}
			}
			listing.VideoCounts[name] = int64(len(count))
			own += int64(len(count))
		}
	}
	return listing, nil
}

// namesUnder are the names of the fake's files directly under prefix, in byte order.
func namesUnder(files map[string]string, prefix string) []string {
	names := []string{}
	for target := range files {
		if name, isUnder := strings.CutPrefix(target, prefix); isUnder && !strings.Contains(name, "/") {
			names = append(names, name)
		}
	}
	slices.Sort(names)
	return names
}

// Each folder of a page carries the node's count of its videos, and a folder the node did not count
// in time carries none; a page carries the counts of its own folders alone (D539 §7).
func TestLibraries_ANodesFoldersCarryTheirVideoCounts(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media")
	harness.nodeBytes.mutex.Lock()
	for _, folder := range []string{"movies", "other", "shows"} {
		harness.nodeBytes.files["folder:/media/video/"+folder] = ""
	}
	harness.nodeBytes.files["videos:/media/video/movies"] = "123" // three videos, as the fake counts them
	harness.nodeBytes.files["videos:/media/video/other"] = ""
	harness.nodeBytes.mutex.Unlock()
	var whole api.NodeFoldersOutput
	harness.readJSON(t, "/nodes/local/folders?limit=500&path=/media/video", admin, &whole.Body)
	if want := map[string]int64{"movies": 3, "other": 0}; !maps.Equal(whole.Body.VideoCounts, want) {
		t.Errorf("the counts of /media/video's folders = %v; want %v, shows not counted", whole.Body.VideoCounts, want)
	}
	var first api.NodeFoldersOutput
	harness.readJSON(t, "/nodes/local/folders?limit=1&path=/media/video", admin, &first.Body)
	if want := map[string]int64{"movies": 3}; !maps.Equal(first.Body.VideoCounts, want) {
		t.Errorf("the counts of a page of one = %v; want %v alone", first.Body.VideoCounts, want)
	}
}

// An admin browses a node's folders inside its configured roots, and nothing outside them; a person
// who is not an admin browses none (D359 §2).
func TestLibraries_AnAdminBrowsesTheFoldersInsideANodesRoots(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media")
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.files["folder:/media/video"] = ""
	harness.nodeBytes.files["folder:/media/video/movies"] = ""
	harness.nodeBytes.files["folder:/media/video/shows"] = ""
	harness.nodeBytes.mutex.Unlock()
	folders := func(path string) string {
		return "/nodes/local/folders?limit=500&" + url.Values{"path": {path}}.Encode()
	}
	listed := harness.do(t, http.MethodGet, folders("/media/video"), admin, nil)
	if listed.status != http.StatusOK ||
		!strings.Contains(listed.body, `"state":"readable","folders":["movies","shows"]`) {
		t.Errorf("GET the folders in /media/video = %d %s; want movies and shows", listed.status, listed.body)
	}
	var paged []string
	cursor := ""
	for range 4 {
		var page api.NodeFoldersOutput
		harness.readJSON(t, "/nodes/local/folders?limit=1&path=/media/video&cursor="+url.QueryEscape(cursor),
			admin, &page.Body)
		paged = append(paged, page.Body.Folders...)
		if cursor = page.Body.NextCursor; cursor == "" {
			break
		}
	}
	if !slices.Equal(paged, []string{"movies", "shows"}) || cursor != "" {
		t.Errorf("the folders in /media/video a page of one at a time = %v, then %q; want movies and shows",
			paged, cursor)
	}
	for _, outside := range []string{"/etc", "/media/../etc"} {
		wantInvalidAt(t, harness.do(t, http.MethodGet, folders(outside), admin, nil),
			http.StatusUnprocessableEntity, "query.path")
	}
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	wantError(t, harness.do(t, http.MethodGet, folders("/media"), harness.signIn(t, "partner", "partner-password"),
		nil), http.StatusForbidden, api.CodeForbidden)
}

// A library is made over a folder inside a node's root, and a folder is added to it, which is
// scanned; one beneath a folder of the same library, or outside every root, is refused (D359 §1,
// §3); another library may have a folder above the first's (D671 §1), and none may have one the
// first has, refused as taken, not as a database's error (D671 §2).
func TestLibraries_AnAdminAddsAFolderInsideANodesRootToALibrary(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media")
	created := harness.do(t, http.MethodPost, "/libraries", admin, newShows("/media/video/shows"))
	if created.status != http.StatusCreated {
		t.Fatalf("POST /libraries over a folder inside a root = %d %s", created.status, created.body)
	}
	added := harness.do(t, http.MethodPost, "/libraries/1/roots", admin,
		map[string]any{"nodeName": "local", "path": "/media/video/anime"})
	if added.status != http.StatusAccepted {
		t.Fatalf("POST /libraries/1/roots = %d %s", added.status, added.body)
	}
	if want := []string{"/media/video/shows", "/media/video/anime"}; !slices.Equal(harness.nodes.scanned, want) {
		t.Errorf("scans asked for of %v, want %v", harness.nodes.scanned, want)
	}
	for _, refused := range []string{"/media/video/shows/Dark", "/etc"} {
		wantInvalidAt(t, harness.do(t, http.MethodPost, "/libraries/1/roots", admin,
			map[string]any{"nodeName": "local", "path": refused}), http.StatusUnprocessableEntity, "body.path")
	}
	// The refusal names the library's folder it is inside (the first beta install, 2026-11-19, #17).
	inside := harness.do(t, http.MethodPost, "/libraries/1/roots", admin,
		map[string]any{"nodeName": "local", "path": "/media/video/shows/Dark"})
	if want := "is inside /media/video/shows, which this library already reads"; !strings.Contains(inside.body, want) {
		t.Errorf("POST /libraries/1/roots inside a folder of the library = %s; want it to say %q", inside.body, want)
	}
	overlapping := harness.do(t, http.MethodPost, "/libraries", admin, map[string]any{
		"name": "Films", "kind": "film", "metadataSource": "tmdb", "changeDetection": "manual",
		"isWritable": false, "nodeName": "local", "rootPaths": []string{"/media/video"},
	})
	if overlapping.status != http.StatusCreated {
		t.Errorf("POST /libraries over the folder the first library's are in = %d %s; want it made",
			overlapping.status, overlapping.body)
	}
	taken := harness.do(t, http.MethodPost, "/libraries", admin, map[string]any{
		"name": "More shows", "kind": "series", "metadataSource": "tmdb", "changeDetection": "manual",
		"isWritable": false, "nodeName": "local", "rootPaths": []string{"/media/video/shows"},
	})
	wantInvalidAt(t, taken, http.StatusUnprocessableEntity, "body.rootPaths")
	if want := "is another library's folder already"; !strings.Contains(taken.body, want) {
		t.Errorf("POST /libraries over the first library's folder = %s; want it to say %q", taken.body, want)
	}
	wantInvalidAt(t, harness.do(t, http.MethodPost, "/libraries/2/roots", admin,
		map[string]any{"nodeName": "local", "path": "/media/video/anime"}), http.StatusUnprocessableEntity, "body.path")
	wantError(t, harness.do(t, http.MethodPost, "/libraries/9/roots", admin,
		map[string]any{"nodeName": "local", "path": "/media/music"}), http.StatusNotFound, api.CodeNotFound)
	listed := harness.do(t, http.MethodGet, "/libraries", admin, nil)
	if !strings.Contains(listed.body, `"rootPath":"/media/video/anime"`) {
		t.Errorf("GET /libraries = %s; want the folder added among the library's", listed.body)
	}
}
