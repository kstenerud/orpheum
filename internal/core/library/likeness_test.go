// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// pathFolders lists each folder by its path as its node would, a path it does not have missing, and
// waits as a share gone away does where isGone.
type pathFolders struct {
	listings map[string]nodeproto.FolderListing
	isGone   bool
	asked    []nodeproto.FoldersRequest
}

func (folders *pathFolders) ListFolders(
	ctx context.Context, _ int64, request nodeproto.FoldersRequest,
) (nodeproto.FolderListing, error) {
	folders.asked = append(folders.asked, request)
	if folders.isGone {
		<-ctx.Done()
		return nodeproto.FolderListing{}, ctx.Err()
	}
	if listing, ok := folders.listings[request.Path]; ok {
		listing.Path, listing.State = request.Path, nodeproto.ProbeReadable
		return listing, nil
	}
	return nodeproto.FolderListing{Path: request.Path, State: nodeproto.ProbeMissing}, nil
}

// likenessWorld is root holding a, b, c.mkv and é written decomposed, each a first name below it, and
// an admin over /media listing folders through folders.
func likenessWorld(t *testing.T, folders FolderLister) (*harness, *Admin) {
	t.Helper()
	world := newHarness(t)
	world.scan([]nodeproto.ScanRecord{
		observedRecord("a/x.mkv", "a"), observedRecord("a/z.mkv", "z"), observedRecord("b/x.mkv", "b"),
		observedRecord("c.mkv", "c"), observedRecord("é/x.mkv", "e"),
	}, true)
	nodes := &fakeNodes{id: world.nodeID, roots: []string{"/media"}}
	admin := NewAdmin(world.database, world.clock, nodes, nodes, retirementOf(&fakeWork{}))
	admin.ListFoldersThrough(folders)
	return world, admin
}

// likenessOf asks how far folder on the one node is root.
func likenessOf(ctx context.Context, admin *Admin, folder string) (Likeness, error) {
	return admin.Likeness(ctx, LikenessQuery{NodeName: "local", Path: folder, FromNodeName: "local", FromPath: root})
}

// A folder's likeness compares the first names known below the folder that moved, once each, with
// the names of the folder's folders and files, of each folder inside it and of the folder above it,
// in NFC and exactly otherwise; it says how many match, a few it lacks and how many of its own are
// not known, and the best folder inside and above, without counts (file-picker.md §5).
func TestLikeness_ComparesTheNamesKnownWithTheFolderAndTheFoldersNearIt(t *testing.T) {
	t.Parallel()
	folders := &pathFolders{listings: map[string]nodeproto.FolderListing{
		"/media/new":       {Folders: []string{"a", "inner", "A"}, Files: []string{"c.mkv", "notes.txt"}},
		"/media/new/inner": {Folders: []string{"a", "b", "é"}},
		"/media/new/A":     {Folders: []string{"a"}},
		"/media/new/a":     {},
		"/media":           {Folders: []string{"films", "new", "b"}},
	}}
	_, admin := likenessWorld(t, folders)
	likeness, err := likenessOf(t.Context(), admin, "/media/new")
	want := Likeness{
		KnownCount: 4, MatchCount: 2, MissingNames: []string{"b", "é"}, ExtraCount: 3,
		Inside: &FolderMatch{Path: "/media/new/inner", MatchCount: 3},
		Above:  &FolderMatch{Path: "/media", MatchCount: 1}, IsComplete: true,
	}
	if err != nil || !reflect.DeepEqual(likeness, want) {
		t.Errorf("the likeness of /media/new: %+v, %v; want %+v", likeness, err, want)
	}
	for _, asked := range folders.asked {
		if !asked.IncludesFiles || !asked.OmitsCounts || len(asked.FileKinds) > 0 {
			t.Errorf("a likeness asked %+v; want every file, without counts", asked)
		}
	}
	// The folder the machine gives at its top has no folder above to compare.
	folders.asked = nil
	if _, err := likenessOf(t.Context(), admin, "/media"); err != nil ||
		slices.ContainsFunc(folders.asked, func(asked nodeproto.FoldersRequest) bool { return asked.Path == "/" }) {
		t.Errorf("the likeness of /media: %v, asking %+v; want / never asked", err, folders.asked)
	}
}

// The names known are the live places' or, where there are none, the removed ones': a folder whose
// files a scan found gone is still known by them; one with neither asks no machine (file-picker.md §5).
func TestLikeness_KnowsTheRemovedNamesWhereNoneIsLiveAndAsksNothingWithoutAName(t *testing.T) {
	t.Parallel()
	folders := &pathFolders{listings: map[string]nodeproto.FolderListing{
		"/media/new": {Folders: []string{"b"}, Files: []string{"x.mkv"}},
	}}
	world, admin := likenessWorld(t, folders)
	world.scan([]nodeproto.ScanRecord{observedRecord("a/x.mkv", "a")}, true)
	likeness, err := likenessOf(t.Context(), admin, "/media/new")
	if err != nil || likeness.KnownCount != 1 || likeness.MatchCount != 0 {
		t.Errorf("with a/ live alone: %+v, %v; want a alone known", likeness, err)
	}
	likeness, err = admin.Likeness(t.Context(),
		LikenessQuery{NodeName: "local", Path: "/media/new", FromNodeName: "local", FromPath: root + "/b"})
	if err != nil || likeness.KnownCount != 1 || likeness.MatchCount != 1 {
		t.Errorf("b/, its one place removed: %+v, %v; want its removed x.mkv known and matched", likeness, err)
	}
	folders.asked = nil
	likeness, err = admin.Likeness(t.Context(),
		LikenessQuery{NodeName: "local", Path: "/media/new", FromNodeName: "local", FromPath: "/media/none"})
	if err != nil || !reflect.DeepEqual(likeness, Likeness{IsComplete: true}) || len(folders.asked) > 0 {
		t.Errorf("a folder with no name known: %+v, %v, asking %d; want nothing known, nothing asked",
			likeness, err, len(folders.asked))
	}
	for _, unclean := range []string{"/media/../etc", "media"} {
		_, err := admin.Likeness(t.Context(),
			LikenessQuery{NodeName: "local", Path: unclean, FromNodeName: "local", FromPath: root})
		if !errors.Is(err, ErrNotAFolderPath) {
			t.Errorf("the likeness of %q: %v; want ErrNotAFolderPath", unclean, err)
		}
	}
}

// Past likenessInsideMost folders inside, or likenessWait in all, a likeness answers what it has,
// incomplete; a caller gone ends it (file-picker.md §5).
func TestLikeness_AnswersWhatItHasPastItsLimitsAndStopsWhenTheCallerGoes(t *testing.T) {
	t.Parallel()
	many := make([]string, likenessInsideMost+1)
	for index := range many {
		many[index] = fmt.Sprintf("f%03d", index)
	}
	folders := &pathFolders{listings: map[string]nodeproto.FolderListing{
		"/media/new": {Folders: many, Files: []string{"c.mkv"}},
	}}
	_, admin := likenessWorld(t, folders)
	likeness, err := likenessOf(t.Context(), admin, "/media/new")
	if err != nil || likeness.IsComplete || likeness.MatchCount != 1 {
		t.Errorf("with %d folders inside: %+v, %v; want c.mkv matched, incomplete", len(many), likeness, err)
	}
	// The folder, its first likenessInsideMost folders and the one above.
	if want := 1 + likenessInsideMost + 1; len(folders.asked) != want {
		t.Errorf("listed %d folders; want %d", len(folders.asked), want)
	}
	folders.isGone = true
	admin.likenessWait = time.Millisecond // the fake waits until the wait ends it
	likeness, err = likenessOf(t.Context(), admin, "/media/new")
	if err != nil || likeness.IsComplete || likeness.KnownCount != 4 || likeness.MatchCount != 0 {
		t.Errorf("a share gone away: %+v, %v; want what is known, nothing matched, incomplete", likeness, err)
	}
	admin.likenessWait = time.Hour
	gone, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := likenessOf(gone, admin, "/media/new"); !errors.Is(err, context.Canceled) {
		t.Errorf("a caller gone: %v; want context.Canceled", err)
	}
}

// A repoint's dry run says the new folder's likeness, from its own listing, which lists its files
// too (file-picker.md §5).
func TestPreviewRepoint_SaysTheNewFoldersLikeness(t *testing.T) {
	t.Parallel()
	folders := &pathFolders{listings: map[string]nodeproto.FolderListing{
		"/media/new": {Folders: []string{"a", "b"}, Files: []string{"notes.txt"}},
	}}
	_, admin := likenessWorld(t, folders)
	preview, err := admin.PreviewRepoint(t.Context(), localMove(root, "/media/new"))
	want := Likeness{KnownCount: 4, MatchCount: 2, MissingNames: []string{"c.mkv", "é"}, ExtraCount: 1}
	want.IsComplete = true
	if err != nil || !reflect.DeepEqual(preview.Likeness, want) {
		t.Errorf("the dry run's likeness: %+v, %v; want %+v", preview.Likeness, err, want)
	}
}
