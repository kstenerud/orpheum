// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"errors"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// D671 §6: before each change to the libraries' folders an admin is told, per library, how many
// videos leave it and join it, whether a library people already reach gains any, how many move to a
// library of another kind, and whether the folder lies inside one title's folder. The answer is the
// change's own, made and rolled back: nothing changes, and the change made after it does what it said.
func TestPreview_EachFolderChangeSaysWhatItWouldDoAndDoesNothing(t *testing.T) {
	t.Parallel()
	world := newShelf(t) // its library, Films (1), has /media/films
	world.scan([]nodeproto.ScanRecord{
		observedRecord("Arkon/Arkon.mkv", "a"), observedRecord("Arkon/Extras/x.mkv", "x"),
		observedRecord("Arkon/Extras/Deep/d.mkv", "d"), observedRecord("o.mkv", "o"),
	}, true)
	world.fileAsFilm("Zelkova Lane", "Arkon/Arkon.mkv")
	world.fileAsFilm("Élan Vital", "o.mkv")
	work := &fakeWork{}
	nodes := &fakeNodes{id: world.nodeID, roots: []string{"/media"}}
	admin := NewAdmin(world.database, world.clock, nodes, nodes, retirementOf(work))
	kidsRequest := showsRequest("local", "/media/kids")
	kidsRequest.Name = "Kids"
	kids, err := admin.Create(t.Context(), kidsRequest) // a library of the same kind, to give to
	if err != nil {
		t.Fatal(err)
	}
	err = world.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		roleID, roleErr := queries.InsertRole(t.Context(), sqlcgen.InsertRoleParams{Name: "Family", Capabilities: "[]"})
		for _, libraryID := range []int64{1, kids} {
			roleErr = errors.Join(roleErr, queries.InsertRoleLibrary(t.Context(),
				sqlcgen.InsertRoleLibraryParams{RoleID: roleID, LibraryID: libraryID}))
		}
		return roleErr
	})
	if err != nil {
		t.Fatal(err)
	}
	extras := showsRequest("local", root+"/Arkon/Extras")
	shows := kids + 1 // the next library's id, the one Create makes below

	// A new library inside one film's folder: Films loses the two videos under it, the new library,
	// which no role reaches yet, gains them, and they are filed as another kind.
	created, err := admin.PreviewCreate(t.Context(), extras)
	want := ChangePreview{Libraries: []FolderChange{
		{LibraryID: 1, LibraryName: "Films", LosesCount: 2},
		{LibraryID: shows, LibraryName: "Shows", GainsCount: 2},
	}, ChangesKindCount: 2, IsInsideOneTitle: true}
	requirePreview(t, "PreviewCreate inside a film's folder = %+v, %v; want %+v", created, err, want)
	// The film's own folder, beside another film, is no part of one title.
	whole := showsRequest("local", root+"/Arkon")
	if preview, wholeErr := admin.PreviewCreate(t.Context(), whole); wholeErr != nil || preview.IsInsideOneTitle {
		t.Errorf("PreviewCreate at a film's folder beside another = %+v, %v; want it not inside one title",
			preview, wholeErr)
	}
	world.requireDid(t, "Create", created, func() error {
		_, createErr := admin.Create(t.Context(), extras)
		return createErr
	})

	// Films adds a folder inside the new library's: Films, which a role reaches, gains it back.
	added, err := admin.PreviewAddRoot(t.Context(), 1, "local", root+"/Arkon/Extras/Deep")
	want = ChangePreview{Libraries: []FolderChange{
		{LibraryID: 1, LibraryName: "Films", GainsCount: 1, GainsReach: true},
		{LibraryID: shows, LibraryName: "Shows", LosesCount: 1},
	}, GainsReach: true, ChangesKindCount: 1}
	requirePreview(t, "PreviewAddRoot inside another library's folder = %+v, %v; want %+v", added, err, want)
	world.requireDid(t, "AddRoot", added, func() error {
		return admin.AddRoot(t.Context(), 1, "local", root+"/Arkon/Extras/Deep")
	})

	// Giving the new library's folder to Kids, of its own kind, whom a role reaches, moves its one
	// video there, of no other kind.
	before := world.owners(t)
	given, err := admin.PreviewGiveRoot(t.Context(), shows, "local", root+"/Arkon/Extras", kids)
	want = ChangePreview{Libraries: []FolderChange{
		{LibraryID: kids, LibraryName: "Kids", GainsCount: 1, GainsReach: true},
		{LibraryID: shows, LibraryName: "Shows", LosesCount: 1},
	}, GainsReach: true, IsInsideOneTitle: true}
	requirePreview(t, "PreviewGiveRoot = %+v, %v; want %+v", given, err, want)
	// Retiring it and removing the library both return the video to Films, which a role reaches.
	want = ChangePreview{Libraries: []FolderChange{
		{LibraryID: 1, LibraryName: "Films", GainsCount: 1, GainsReach: true},
		{LibraryID: shows, LibraryName: "Shows", LosesCount: 1},
	}, GainsReach: true, ChangesKindCount: 1}
	retired, err := admin.PreviewRetireRoot(t.Context(), shows, "local", root+"/Arkon/Extras")
	requirePreview(t, "PreviewRetireRoot = %+v, %v; want %+v", retired, err, want)
	removed, err := admin.PreviewDelete(t.Context(), shows)
	requirePreview(t, "PreviewDelete = %+v, %v; want %+v", removed, err, want)
	if after := world.owners(t); !ownersEqual(after, before) || len(work.cancelled) != 0 {
		t.Errorf("after the previews the owners are %v and %d retires' work was cancelled; want %v unchanged "+
			"and none", after, len(work.cancelled), before)
	}
	world.requireDid(t, "Delete", removed, func() error {
		_, deleteErr := admin.Delete(t.Context(), shows)
		return deleteErr
	})
}

// owners is each library owning each file under the harness' root, by the view.
func (world *shelf) owners(t *testing.T) map[int64]map[int64]fileOwner {
	t.Helper()
	owners, err := ownersUnder(t.Context(), world.database.Read(), []nodeFolder{{nodeID: world.nodeID, path: "/media"}})
	if err != nil {
		t.Fatal(err)
	}
	return owners
}

// requireDid makes the change and fails the test unless what it did, from the owners before it to
// those after, is what its preview said.
func (world *shelf) requireDid(t *testing.T, change string, preview ChangePreview, makeChange func() error) {
	t.Helper()
	before := world.owners(t)
	if err := makeChange(); err != nil {
		t.Fatal(err)
	}
	reached, err := world.database.Read().ListRoleLibraries(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	var did ChangePreview
	did.compare(before, world.owners(t), reached)
	if !slices.Equal(did.Libraries, preview.Libraries) || did.ChangesKindCount != preview.ChangesKindCount {
		t.Errorf("%s did %+v; its preview said %+v", change, did, preview)
	}
}

// requirePreview fails the test unless a preview, described by format with what it said, its error
// and what is wanted, said what is wanted.
func requirePreview(t *testing.T, format string, got ChangePreview, err error, want ChangePreview) {
	t.Helper()
	if err != nil || !previewsEqual(got, want) {
		t.Errorf(format, got, err, want)
	}
}

func previewsEqual(got, want ChangePreview) bool {
	return slices.Equal(got.Libraries, want.Libraries) && got.GainsReach == want.GainsReach &&
		got.ChangesKindCount == want.ChangesKindCount && got.IsInsideOneTitle == want.IsInsideOneTitle
}

func ownersEqual(a, b map[int64]map[int64]fileOwner) bool {
	if len(a) != len(b) {
		return false
	}
	for fileID, owners := range a {
		for libraryID := range owners {
			if _, ok := b[fileID][libraryID]; !ok || len(b[fileID]) != len(owners) {
				return false
			}
		}
	}
	return true
}
