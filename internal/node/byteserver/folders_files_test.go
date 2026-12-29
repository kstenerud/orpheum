// SPDX-License-Identifier: AGPL-3.0-or-later

package byteserver_test

import (
	"context"
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"sync/atomic"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/byteserver"
	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/nodetest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// A folder's files are listed when asked, regular files alone, and what the listing left out is
// counted: a hidden entry, a link, a name not UTF-8. Not asked, no file is listed, and a hidden file
// is no part of what was left out (file-picker.md §4).
func TestServeFolders_ListsAFoldersFilesWhenAskedAndCountsWhatItLeftOut(t *testing.T) {
	t.Parallel()
	root := nodetest.OpenMediaRoot(t, oddFolder(t))
	handler := byteserver.New([]*confine.MediaRoot{root}).Handler()
	films := root.Path() + "/films"
	status, answer := listing(t, handler, nodeproto.FoldersRequest{Path: films, IncludesFiles: true})
	if status != http.StatusOK || answer.State != nodeproto.ProbeReadable ||
		!slices.Equal(answer.Folders, []string{"Arkon"}) || !slices.Equal(answer.Files, []string{"a.mkv", "b.nfo"}) ||
		answer.IsFilesCut || answer.HiddenCount != 2 || answer.LinkCount != 1 || answer.UnreadableNameCount != 1 {
		t.Errorf("films with its files: %d %+v; want its one folder and two files, 2 hidden, 1 link, 1 name not UTF-8",
			status, answer)
	}
	_, answer = listing(t, handler, nodeproto.FoldersRequest{Path: films})
	if answer.Files != nil || answer.HiddenCount != 1 || answer.LinkCount != 1 || answer.UnreadableNameCount != 1 {
		t.Errorf("films without its files: %+v; want no files, 1 hidden folder, 1 link, 1 name not UTF-8", answer)
	}
}

// oddFolder makes a folder holding films, which holds a folder, a hidden one, one whose name is not
// UTF-8, two files, a hidden one and a link to its folder, and returns its path.
func oddFolder(t *testing.T) string {
	t.Helper()
	directory := t.TempDir()
	for _, folder := range []string{"films/Arkon", "films/.cache", "films/odd\xff"} {
		if err := os.MkdirAll(filepath.Join(directory, folder), 0o700); err != nil {
			t.Fatal(err)
		}
	}
	for _, file := range []string{"films/a.mkv", "films/b.nfo", "films/.notes"} {
		if err := os.WriteFile(filepath.Join(directory, file), nil, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink("Arkon", filepath.Join(directory, "films", "linked")); err != nil {
		t.Fatal(err)
	}
	return directory
}

// A folder's files are cut at nodeproto.FolderFilesMost, the first in byte order, and the listing
// says so; at that many it is whole. Its folders are never cut (file-picker.md §4).
func TestServeFolders_CutsAFoldersFilesAtTheMostAndSaysSo(t *testing.T) {
	t.Parallel()
	root := nodetest.OpenMediaRoot(t, t.TempDir())
	var fileCount atomic.Int64
	names := func(count int) []string {
		made := make([]string, count)
		for index := range made {
			made[index] = numberedFile(index)
		}
		return made
	}
	handler := byteserver.New([]*confine.MediaRoot{root}).
		ReadingContentsWith(func(*confine.MediaRoot, string, bool) (confine.FolderContents, error) {
			count := int(fileCount.Load())
			return confine.FolderContents{Folders: names(count), Files: names(count)}, nil
		}).Handler()
	asked := nodeproto.FoldersRequest{Path: root.Path(), IncludesFiles: true, OmitsCounts: true}
	fileCount.Store(nodeproto.FolderFilesMost)
	_, answer := listing(t, handler, asked)
	if len(answer.Files) != nodeproto.FolderFilesMost || answer.IsFilesCut {
		t.Errorf("%d files: %d listed, cut %v; want all, not cut", nodeproto.FolderFilesMost, len(answer.Files),
			answer.IsFilesCut)
	}
	fileCount.Store(nodeproto.FolderFilesMost + 1)
	_, answer = listing(t, handler, asked)
	if len(answer.Files) != nodeproto.FolderFilesMost || !answer.IsFilesCut ||
		answer.Files[len(answer.Files)-1] != numberedFile(nodeproto.FolderFilesMost-1) ||
		len(answer.Folders) != nodeproto.FolderFilesMost+1 {
		t.Errorf("%d files: %d listed, cut %v, %d folders; want the first %d, cut, and every folder",
			nodeproto.FolderFilesMost+1, len(answer.Files), answer.IsFilesCut, len(answer.Folders),
			nodeproto.FolderFilesMost)
	}
}

// numberedFile is a video's file name of six digits, index's, which sort in byte order as index does.
func numberedFile(index int) string {
	return fmt.Sprintf("%06d", index) + ".mkv"
}

// A listing asked not to count counts nothing: no folder's count, and no count of its own
// (file-picker.md §5).
func TestServeFolders_AListingAskedNotToCountCountsNothing(t *testing.T) {
	t.Parallel()
	directory := t.TempDir()
	if err := os.MkdirAll(filepath.Join(directory, "films"), 0o700); err != nil {
		t.Fatal(err)
	}
	root := nodetest.OpenMediaRoot(t, directory)
	var countCount atomic.Int32
	handler := byteserver.New([]*confine.MediaRoot{root}).
		CountingVideosWith(func(context.Context, *confine.MediaRoot, string) (int64, error) {
			countCount.Add(1)
			return 1, nil
		}, clocktest.NewFake(time.Date(2026, 12, 29, 9, 0, 0, 0, time.UTC))).Handler()
	_, answer := listing(t, handler, nodeproto.FoldersRequest{Path: root.Path(), OmitsCounts: true})
	if answer.State != nodeproto.ProbeReadable || !slices.Equal(answer.Folders, []string{"films"}) ||
		answer.VideoCounts != nil || answer.OwnVideoCount != nil || countCount.Load() != 0 {
		t.Errorf("a listing asked not to count: %+v after %d counts; want films, no count", answer, countCount.Load())
	}
}

// A folder the node's user may not read fails, and says it is not allowed, beside the state older
// clients know; any other failure says no kind (file-picker.md §4).
func TestServeFolders_AFolderTheNodeMayNotReadSaysItIsNotAllowed(t *testing.T) {
	t.Parallel()
	root := nodetest.OpenMediaRoot(t, t.TempDir())
	failure := atomic.Pointer[error]{}
	handler := byteserver.New([]*confine.MediaRoot{root}).
		ReadingContentsWith(func(*confine.MediaRoot, string, bool) (confine.FolderContents, error) {
			return confine.FolderContents{}, *failure.Load()
		}).Handler()
	notAllowed := fmt.Errorf("open .: %w", fs.ErrPermission)
	failure.Store(&notAllowed)
	_, answer := folders(t, handler, root.Path())
	if answer.State != nodeproto.ProbeFailed || answer.FailureKind != nodeproto.FolderNotAllowed ||
		answer.Failure == "" {
		t.Errorf("a folder not allowed: %+v; want failed, notAllowed, with the node's words", answer)
	}
	other := fmt.Errorf("open .: %w", confine.ErrNotARealFolder)
	failure.Store(&other)
	_, answer = folders(t, handler, root.Path())
	if answer.State != nodeproto.ProbeFailed || answer.FailureKind != "" {
		t.Errorf("a folder failed otherwise: %+v; want failed, no kind", answer)
	}
}

// Asks of one folder share its running listing only when they ask for the same: an ask for its files
// while a listing without them runs is listed apart, never answered without them (file-picker.md §4).
func TestServeFolders_AsksShareARunningListingOnlyWhenTheyAskTheSame(t *testing.T) {
	t.Parallel()
	root := nodetest.OpenMediaRoot(t, t.TempDir())
	started, release := make(chan struct{}, 1), make(chan struct{})
	handler := byteserver.New([]*confine.MediaRoot{root}).
		ReadingContentsWith(func(_ *confine.MediaRoot, _ string, includesFiles bool) (confine.FolderContents, error) {
			if !includesFiles {
				started <- struct{}{}
				select {
				case <-release:
				case <-t.Context().Done():
				}
				return confine.FolderContents{Folders: []string{"a"}}, nil
			}
			return confine.FolderContents{Folders: []string{"a"}, Files: []string{"b.mkv"}}, nil
		}).Handler()
	answered := make(chan nodeproto.FolderListing, 1)
	go func() {
		_, answer := folders(t, handler, root.Path())
		answered <- answer
	}()
	testutil.Receive(t, started, "the listing without files")
	_, withFiles := listing(t, handler, nodeproto.FoldersRequest{Path: root.Path(), IncludesFiles: true})
	close(release)
	without := testutil.Receive(t, answered, "the listing without files' answer")
	if !slices.Equal(withFiles.Files, []string{"b.mkv"}) || without.Files != nil {
		t.Errorf("an ask with files while one without ran: %+v; the one without: %+v; want each its own",
			withFiles, without)
	}
}

// A listing's query that is not true or false is refused, not read as either.
func TestServeFolders_RefusesAChoiceThatIsNotTrueOrFalse(t *testing.T) {
	t.Parallel()
	root := nodetest.OpenMediaRoot(t, t.TempDir())
	handler := byteserver.New([]*confine.MediaRoot{root}).Handler()
	target := nodeproto.PathBytesFolders + "?includesFiles=maybe&path=" + root.Path()
	if recorder := request(t, handler, http.MethodGet, target, nil); recorder.Code != http.StatusBadRequest {
		t.Errorf("includesFiles=maybe: %d, want %d", recorder.Code, http.StatusBadRequest)
	}
}
