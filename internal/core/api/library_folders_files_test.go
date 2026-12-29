// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// folderPagesOf reads the listing at query a page of limit at a time, from cursor, and returns its
// folders and files as the pages gave them.
func folderPagesOf(
	t *testing.T, harness testHarness, admin, query string, limit int, cursor string,
) (folders, files []string) {
	t.Helper()
	for range 20 {
		var page api.NodeFoldersOutput
		harness.readJSON(t, "/nodes/local/folders?"+query+"&limit="+strconv.Itoa(limit)+"&cursor="+
			url.QueryEscape(cursor), admin, &page.Body)
		folders, files = append(folders, page.Body.Folders...), append(files, page.Body.Files...)
		if cursor = page.Body.NextCursor; cursor == "" {
			return folders, files
		}
	}
	t.Fatalf("pages of %d did not end", limit)
	return nil, nil
}

// A folder's listing with its files reads the same whole as in pages of any size: its folders and then
// its files, the cursor going from one to the other; a cursor given before files were listed still
// reads, and one this server did not give is refused (file-picker.md §4).
func TestLibraries_ANodesFolderListsItsFilesWholeOrInPagesOfAnySize(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media")
	harness.nodeBytes.mutex.Lock()
	for _, name := range []string{"folder:a", "folder:b", "folder:c", "file:d.mkv", "file:e.mkv"} {
		kind, entry, _ := strings.Cut(name, ":")
		harness.nodeBytes.files[kind+":/media/video/"+entry] = ""
	}
	harness.nodeBytes.mutex.Unlock()
	query := "includesFiles=true&path=/media/video"
	var whole api.NodeFoldersOutput
	harness.readJSON(t, "/nodes/local/folders?"+query, admin, &whole.Body)
	wantFolders, wantFiles := []string{"a", "b", "c"}, []string{"d.mkv", "e.mkv"}
	if !slices.Equal(whole.Body.Folders, wantFolders) || !slices.Equal(whole.Body.Files, wantFiles) ||
		whole.Body.NextCursor != "" || whole.Body.HiddenCount != 1 {
		t.Errorf("the whole listing: %+v; want a b c, then d.mkv e.mkv, no cursor, the node's hidden count", whole.Body)
	}
	for limit := 1; limit <= 6; limit++ {
		folders, files := folderPagesOf(t, harness, admin, query, limit, "")
		if !slices.Equal(folders, wantFolders) || !slices.Equal(files, wantFiles) {
			t.Errorf("pages of %d: folders %v, files %v; want the whole listing's", limit, folders, files)
		}
	}
	// What the server gave as a page's cursor before files were listed: the last folder's name.
	folders, files := folderPagesOf(t, harness, admin, query, 2, library.EncodeCursor([]byte("a"), 0))
	if !slices.Equal(folders, []string{"b", "c"}) || !slices.Equal(files, wantFiles) {
		t.Errorf("from an older cursor after a: folders %v, files %v; want b c, then the files", folders, files)
	}
	notGiven := "/nodes/local/folders?" + query + "&cursor=" + url.QueryEscape(library.EncodeCursor([]byte("a"), 2))
	wantInvalidAt(t, harness.do(t, http.MethodGet, notGiven, admin, nil), http.StatusUnprocessableEntity,
		"query.cursor")
}

// A listing read whole has every file, past the most a page holds; asked without its files it lists
// none, and asked not to count it carries no count; a folder the node may not read says so beside its
// failed state (file-picker.md §4, §5).
func TestLibraries_ANodesFolderReadWholeHasEveryFileAndCountsOnlyWhenAsked(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media")
	const fileCount = 20_000
	harness.nodeBytes.mutex.Lock()
	for index := range fileCount {
		harness.nodeBytes.files["file:/media/video/"+fmt.Sprintf("%05d", index)+".mkv"] = ""
	}
	harness.nodeBytes.files["folder:/media/video/a"] = ""
	harness.nodeBytes.files["videos:/media/video/a"] = "12"
	harness.nodeBytes.files["notAllowed:/media/kept"] = ""
	harness.nodeBytes.mutex.Unlock()
	var whole api.NodeFoldersOutput
	harness.readJSON(t, "/nodes/local/folders?includesFiles=true&path=/media/video", admin, &whole.Body)
	if len(whole.Body.Files) != fileCount || whole.Body.NextCursor != "" || whole.Body.OwnVideoCount == nil ||
		*whole.Body.OwnVideoCount != 2 || whole.Body.VideoCounts["a"] != 2 {
		t.Errorf("the whole listing: %d files, cursor %q, own count %v, counts %v; want %d files, no cursor, "+
			"counted", len(whole.Body.Files), whole.Body.NextCursor, whole.Body.OwnVideoCount,
			whole.Body.VideoCounts, fileCount)
	}
	var bare api.NodeFoldersOutput
	harness.readJSON(t, "/nodes/local/folders?includesCounts=false&path=/media/video", admin, &bare.Body)
	if bare.Body.Files != nil || bare.Body.OwnVideoCount != nil || bare.Body.VideoCounts != nil ||
		!slices.Equal(bare.Body.Folders, []string{"a"}) {
		t.Errorf("a listing without files or counts: %+v; want a alone, no file, no count", bare.Body)
	}
	var refused api.NodeFoldersOutput
	harness.readJSON(t, "/nodes/local/folders?path=/media/kept", admin, &refused.Body)
	if refused.Body.State != "failed" || refused.Body.FailureKind != "notAllowed" || refused.Body.IsStillWaiting {
		t.Errorf("a folder the node may not read: %+v; want failed, notAllowed, not waited on", refused.Body)
	}
}

// The kinds of file and extensions asked for reach the node as asked; the names the node's user may not
// use are each page's own, and the count of files not listed and what the node tells of a volume pass
// through (D884 §5, §6, §7).
func TestLibraries_ANodesFolderCarriesTheFilesAskedForAndWhatTheNodeTellsOfThem(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media")
	harness.nodeBytes.mutex.Lock()
	for _, name := range []string{"folder:a", "folder:b", "file:c.mkv", "file:d.mkv"} {
		kind, entry, _ := strings.Cut(name, ":")
		harness.nodeBytes.files[kind+":/media/video/"+entry] = ""
	}
	harness.nodeBytes.toldOfFolders = func(listing *nodeproto.FolderListing) {
		listing.NotAllowedFolders, listing.NotAllowedFiles = []string{"b"}, []string{"c.mkv"}
		listing.UnlistedFileCount = 4
		listing.Volume = &nodeproto.FolderVolume{IsMountPoint: true, FileSystem: "ext4"}
	}
	harness.nodeBytes.mutex.Unlock()
	query := "/nodes/local/folders?includesFiles=true&path=/media/video&fileKind=video&fileExtension=nfo,SRT"
	var whole api.NodeFoldersOutput
	harness.readJSON(t, query, admin, &whole.Body)
	harness.nodeBytes.mutex.Lock()
	asked := slices.Clone(harness.nodeBytes.foldersAsked)
	harness.nodeBytes.mutex.Unlock()
	if len(asked) == 0 || !slices.Equal(asked[0].FileKinds, []nodeproto.FileKind{nodeproto.FileKindVideo}) ||
		!slices.Equal(asked[0].FileExtensions, []string{"nfo", "SRT"}) {
		t.Errorf("the node was asked %+v; want videos and the extensions nfo and SRT", asked)
	}
	if !slices.Equal(whole.Body.NotAllowedFolders, []string{"b"}) ||
		!slices.Equal(whole.Body.NotAllowedFiles, []string{"c.mkv"}) || whole.Body.UnlistedFileCount != 4 ||
		whole.Body.Volume == nil ||
		*whole.Body.Volume != (api.FolderVolumeBody{IsMountPoint: true, FileSystem: "ext4"}) {
		t.Errorf("the whole listing: %+v; want b and c.mkv not allowed, 4 unlisted, an ext4 mount point", whole.Body)
	}
	var first api.NodeFoldersOutput
	harness.readJSON(t, query+"&limit=1", admin, &first.Body)
	if first.Body.NotAllowedFolders != nil || first.Body.NotAllowedFiles != nil {
		t.Errorf("a page of a alone names %q and %q as not allowed; want neither, for they are not on it",
			first.Body.NotAllowedFolders, first.Body.NotAllowedFiles)
	}
	wantInvalidAt(t, harness.do(t, http.MethodGet, query+",.mkv", admin, nil), http.StatusUnprocessableEntity,
		"query.fileExtension[2]")
	wantInvalidAt(t, harness.do(t, http.MethodGet, "/nodes/local/folders?path=/media/video&fileKind=hologram",
		admin, nil), http.StatusUnprocessableEntity, "query.fileKind[0]")
}
