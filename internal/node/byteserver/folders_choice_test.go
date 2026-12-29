// SPDX-License-Identifier: AGPL-3.0-or-later

package byteserver_test

import (
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/byteserver"
	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/nodetest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// A listing asked for kinds of file and extensions lists a file of one of the kinds, as a scan reads
// it by its name, or with one of the extensions in any case, and its folders always; asked for
// neither, every file. The regular files it does not list are counted, so a folder whose files were
// left out is told from one that holds nothing (D884 §6, §7).
func TestServeFolders_ListsTheFilesOfTheKindsAndExtensionsAskedAndCountsTheRest(t *testing.T) {
	t.Parallel()
	directory := t.TempDir()
	if err := os.Mkdir(filepath.Join(directory, "Arkon"), 0o700); err != nil {
		t.Fatal(err)
	}
	for _, file := range []string{"a.mkv", "b.ISO", "c.NFO", "d.srt", "e.txt", "sample.mkv"} {
		if err := os.WriteFile(filepath.Join(directory, file), nil, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	root := nodetest.OpenMediaRoot(t, directory)
	handler := byteserver.New([]*confine.MediaRoot{root}).Handler()
	for _, each := range []struct {
		asked       nodeproto.FoldersRequest
		files       []string
		unlisted    int
		description string
	}{
		{nodeproto.FoldersRequest{
			Path: root.Path(), IncludesFiles: true, FileKinds: []nodeproto.FileKind{nodeproto.FileKindVideo},
			FileExtensions: []string{"nfo"},
		}, []string{"a.mkv", "b.ISO", "c.NFO"}, 3, "videos and NFO files"},
		{nodeproto.FoldersRequest{
			Path: root.Path(), IncludesFiles: true, FileKinds: []nodeproto.FileKind{nodeproto.FileKindVideo},
		}, []string{"a.mkv", "b.ISO"}, 4, "videos, a sample none"},
		{
			nodeproto.FoldersRequest{Path: root.Path(), IncludesFiles: true, FileExtensions: []string{"SRT"}},
			[]string{"d.srt"},
			5, "SRT files",
		},
		{
			nodeproto.FoldersRequest{Path: root.Path(), IncludesFiles: true},
			[]string{"a.mkv", "b.ISO", "c.NFO", "d.srt", "e.txt", "sample.mkv"},
			0, "every file",
		},
		{nodeproto.FoldersRequest{Path: root.Path()}, nil, 6, "no file"},
	} {
		status, answer := listing(t, handler, each.asked)
		if status != http.StatusOK || !slices.Equal(answer.Folders, []string{"Arkon"}) ||
			!slices.Equal(answer.Files, each.files) || answer.UnlistedFileCount != each.unlisted {
			t.Errorf("asked for %s: %d, folders %q, files %q, %d unlisted; want Arkon, %q, %d unlisted",
				each.description, status, answer.Folders, answer.Files, answer.UnlistedFileCount, each.files,
				each.unlisted)
		}
	}
}

// A folder the node's user may not open and list, and a file it may not read, are listed all the same
// and named as not allowed; one it may use is not (D884 §5).
func TestServeFolders_NamesTheFoldersAndFilesTheNodeMayNotUse(t *testing.T) {
	t.Parallel()
	if os.Geteuid() == 0 {
		testutil.Require(t, "unprivileged-user",
			errors.New("the tests run as root, which may read a folder or file of mode 000"))
	}
	directory := t.TempDir()
	// Closed may be searched but not listed, Unsearchable listed but not searched.
	modes := map[string]os.FileMode{"Open": 0o700, "Closed": 0o300, "Unsearchable": 0o600}
	for folder, mode := range modes {
		if err := os.Mkdir(filepath.Join(directory, folder), mode); err != nil {
			t.Fatal(err)
		}
	}
	for file, mode := range map[string]os.FileMode{"a.mkv": 0o600, "locked.mkv": 0o200} {
		if err := os.WriteFile(filepath.Join(directory, file), nil, mode); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		for folder := range modes {
			//nolint:errcheck,gosec // a folder of the test's own, searchable again so it is removed
			_ = os.Chmod(filepath.Join(directory, folder), 0o700)
		}
	})
	root := nodetest.OpenMediaRoot(t, directory)
	handler := byteserver.New([]*confine.MediaRoot{root}).Handler()
	_, answer := listing(t, handler, nodeproto.FoldersRequest{Path: root.Path(), IncludesFiles: true})
	if !slices.Equal(answer.Folders, []string{"Closed", "Open", "Unsearchable"}) ||
		!slices.Equal(answer.Files, []string{"a.mkv", "locked.mkv"}) ||
		!slices.Equal(answer.NotAllowedFolders, []string{"Closed", "Unsearchable"}) ||
		!slices.Equal(answer.NotAllowedFiles, []string{"locked.mkv"}) {
		t.Errorf("folders %q, files %q, not allowed %q and %q; want Closed and Unsearchable, and locked.mkv, "+
			"not allowed among all of them", answer.Folders, answer.Files, answer.NotAllowedFolders,
			answer.NotAllowedFiles)
	}
}

// A readable listing says what the node can tell of a volume at the folder, by its path; one that
// failed says none (D884 §6).
func TestServeFolders_AReadableListingSaysWhatCanBeToldOfAVolumeThere(t *testing.T) {
	t.Parallel()
	root := nodetest.OpenMediaRoot(t, t.TempDir())
	var asked []string
	handler := byteserver.New([]*confine.MediaRoot{root}).TellingVolumes(func(path string) *nodeproto.FolderVolume {
		asked = append(asked, path)
		return &nodeproto.FolderVolume{IsMountPoint: true, FileSystem: "ext4"}
	}).Handler()
	_, answer := listing(t, handler, nodeproto.FoldersRequest{Path: root.Path()})
	if answer.Volume == nil || *answer.Volume != (nodeproto.FolderVolume{IsMountPoint: true, FileSystem: "ext4"}) ||
		!slices.Equal(asked, []string{root.Path()}) {
		t.Errorf("the root's listing tells of %+v, asked of %q; want an ext4 mount point, asked of the root",
			answer.Volume, asked)
	}
	_, answer = listing(t, handler, nodeproto.FoldersRequest{Path: root.Path() + "/gone"})
	if answer.State != nodeproto.ProbeMissing || answer.Volume != nil {
		t.Errorf("a missing folder's listing: %s, %+v; want missing, telling of no volume", answer.State, answer.Volume)
	}
}
