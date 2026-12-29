// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// onNode is the folders at paths on one node.
func onNode(nodeID int64, paths ...string) []NodeFolder {
	folders := make([]NodeFolder, 0, len(paths))
	for _, path := range paths {
		folders = append(folders, NodeFolder{NodeID: nodeID, Path: path})
	}
	return folders
}

// twoNodesWorld is the harness's node, "local", and another connected, "other", with the admin over both.
type twoNodesWorld struct {
	*harness

	local, other *fakeNodes
	admin        *Admin
}

func twoNodes(t *testing.T) twoNodesWorld {
	t.Helper()
	world := newHarness(t)
	local := &fakeNodes{id: world.nodeID, roots: []string{root, "/media"}}
	other := &fakeNodes{id: librarytest.Node(t, world.database, "other"), roots: []string{"/srv", "/media"}}
	local.others = map[string]*fakeNodes{"other": other}
	return twoNodesWorld{
		harness: world, local: local, other: other,
		admin: NewAdmin(world.database, world.clock, local, local, retirementOf(&fakeWork{})),
	}
}

// asking is a request for the Shows library over folders, each "node:path".
func asking(places ...string) CreateRequest {
	request := showsRequest("local")
	for _, place := range places {
		nodeName, path, _ := strings.Cut(place, ":")
		request.Asked = append(request.Asked, AskedFolder{NodeName: nodeName, Path: path})
	}
	return request
}

// A library's folders may be on several nodes: it is made over them all in one write, and each node
// is asked to scan its own (file-picker.md §7).
func TestAdmin_CreatesALibraryOverFoldersOnTwoNodesAndScansEachOnItsNode(t *testing.T) {
	t.Parallel()
	world := twoNodes(t)
	id, err := world.admin.Create(t.Context(), asking("local:/media/shows", "other:/srv/shows"))
	if err != nil {
		t.Fatal(err)
	}
	got := storetest.QueryRaw(t, world.database.Path(),
		"SELECT n.name || ':' || r.node_path FROM library_root r JOIN node n ON n.id = r.node_id"+
			" WHERE r.library_id = "+itoa(id)+" ORDER BY n.name")
	if want := []string{"local:/media/shows", "other:/srv/shows"}; !slices.Equal(got, want) {
		t.Errorf("the library's folders are %v, want %v", got, want)
	}
	if !slices.Equal(world.local.scanned, []string{"/media/shows"}) ||
		!slices.Equal(world.other.scanned, []string{"/srv/shows"}) {
		t.Errorf("scans asked of local %v and other %v, want each node's own folder",
			world.local.scanned, world.other.scanned)
	}
}

// One node of a library's folders not connected refuses them all, naming the node at its first
// folder's place, and nothing is made or scanned (file-picker.md §7).
func TestAdmin_ANodeNotConnectedRefusesTheWholeLibraryNamingIt(t *testing.T) {
	t.Parallel()
	world := twoNodes(t)
	_, err := world.admin.Create(t.Context(), asking("local:/media/shows", "away:/srv/shows", "away:/srv/films"))
	refusal, isRefusal := errors.AsType[*FolderRefusedError](err)
	if !errors.Is(err, ErrNodeNotConnected) || !isRefusal || refusal.Index != 1 ||
		!strings.Contains(err.Error(), `"away"`) {
		t.Fatalf("Create = %v, want ErrNodeNotConnected naming \"away\" at folder 1", err)
	}
	libraries, listErr := world.admin.List(t.Context(), auth.EveryLibrary())
	if listErr != nil || len(libraries) != 1 || len(world.local.scanned) != 0 {
		t.Errorf("after the refusal: libraries %+v (%v), scans %v; want only the harness's, none asked",
			libraries, listErr, world.local.scanned)
	}
}

// A folder refused is named by its place among all those asked, whichever node it is on: one its node
// may not serve, and one another library has (file-picker.md §7, D671 §2).
func TestAdmin_AFolderRefusedIsNamedByItsPlaceAmongAllAsked(t *testing.T) {
	t.Parallel()
	admin := twoNodes(t).admin
	_, err := admin.Create(t.Context(), asking("other:/srv/shows", "local:/media/shows", "other:/etc"))
	if refusal, isRefusal := errors.AsType[*FolderRefusedError](err); !errors.Is(err, ErrNotANodeRoot) || !isRefusal ||
		refusal.Index != 2 {
		t.Errorf("a folder the node may not serve: %v, want ErrNotANodeRoot at folder 2", err)
	}
	kids := asking("other:/srv/kids")
	kids.Name = "Kids"
	if _, kidsErr := admin.Create(t.Context(), kids); kidsErr != nil {
		t.Fatal(kidsErr)
	}
	_, err = admin.Create(t.Context(), asking("other:/srv/shows", "local:/media/shows", "other:/srv/kids"))
	if refusal, isRefusal := errors.AsType[*FolderRefusedError](err); !errors.Is(err, ErrFolderTaken) || !isRefusal ||
		refusal.Index != 2 {
		t.Errorf("a folder another library has: %v, want ErrFolderTaken at folder 2", err)
	}
}

// Folders nest only on one node: one beneath another asked on its node is left out, and the same path
// beneath a folder on another node is kept (file-picker.md §7, D671 §1).
func TestAdmin_FoldersNestOnlyOnTheirOwnNode(t *testing.T) {
	t.Parallel()
	world := twoNodes(t)
	id, err := world.admin.Create(t.Context(), asking("local:/media", "local:/media/shows", "other:/media/shows"))
	if err != nil {
		t.Fatal(err)
	}
	got := storetest.QueryRaw(t, world.database.Path(),
		"SELECT n.name || ':' || r.node_path FROM library_root r JOIN node n ON n.id = r.node_id"+
			" WHERE r.library_id = "+itoa(id)+" ORDER BY n.name, r.node_path")
	if want := []string{"local:/media", "other:/media/shows"}; !slices.Equal(got, want) {
		t.Errorf("the library's folders are %v, want %v: the inner one left out only on its node", got, want)
	}
}
