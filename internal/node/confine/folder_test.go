// SPDX-License-Identifier: AGPL-3.0-or-later

package confine_test

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"syscall"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/nodetest"
)

// folderTree makes, under a configured root, films/Arkon, films/.cache, a file, a link to a folder
// inside the root and one to a folder outside it, and returns the root and the outside folder.
func folderTree(t *testing.T) (*confine.MediaRoot, string) {
	t.Helper()
	directory, outside := t.TempDir(), t.TempDir()
	for _, folder := range []string{"films/Arkon", "films/.cache", "shows/Dark"} {
		if err := os.MkdirAll(filepath.Join(directory, folder), 0o700); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(directory, "films", "notes.txt"), []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(directory, "shows"), filepath.Join(directory, "films", "inside")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(directory, "films", "outside")); err != nil {
		t.Fatal(err)
	}
	return nodetest.OpenMediaRoot(t, directory), outside
}

func TestMediaRoot_SubfoldersAreTheRealFoldersButTheHiddenOnes(t *testing.T) {
	t.Parallel()
	media, _ := folderTree(t)
	names, err := media.Subfolders("films")
	if err != nil || !slices.Equal(names, []string{"Arkon"}) {
		t.Errorf("films' subfolders: %v, %v; want only Arkon: no file, no link, no hidden folder (D359 §2)",
			names, err)
	}
	names, err = media.Subfolders(".")
	if err != nil || !slices.Equal(names, []string{"films", "shows"}) {
		t.Errorf("the root's subfolders: %v, %v; want films and shows", names, err)
	}
	for _, through := range []string{"films/inside", "films/outside", "films/notes.txt", "../", "films/../films"} {
		if _, err := media.Subfolders(through); !errors.Is(err, confine.ErrNotARealFolder) {
			t.Errorf("subfolders of %s: %v, want ErrNotARealFolder", through, err)
		}
	}
	if _, err := media.Subfolders("films/gone"); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("a folder not there: %v, want os.ErrNotExist", err)
	}
}

// A folder's contents are read once: its real folders and, asked for, its regular files, and each
// entry left out counted once for why: a name not UTF-8, a hidden one, a link. A pipe is none of
// them, and a file is counted only when files are asked for (file-picker.md §4).
func TestMediaRoot_ContentsAreTheRealFoldersAndFilesAndCountWhatIsLeftOut(t *testing.T) {
	t.Parallel()
	media, _ := folderTree(t)
	addOddEntries(t, filepath.Join(media.Path(), "films"))
	contents, err := media.Contents("films", true)
	want := shownContents{
		folders: "Arkon", files: "a.mkv notes.txt",
		hiddenCount: 2, linkCount: 3, unreadableNameCount: 3, entryCount: 12,
	}
	if got := shownOf(contents); err != nil || got != want {
		t.Errorf("films' contents with its files: %+v, %v; want %+v: 2 hidden (.cache, .notes), 3 links, "+
			"3 names not UTF-8, and all 12 entries", got, err, want)
	}
	contents, err = media.Contents("films", false)
	want = shownContents{folders: "Arkon", hiddenCount: 1, linkCount: 3, unreadableNameCount: 2, entryCount: 12}
	if got := shownOf(contents); err != nil || got != want || contents.Files != nil {
		t.Errorf("films' contents without its files: %+v, files %v, %v; want %+v: no files, 1 hidden folder, "+
			"3 links, 2 folder names not UTF-8", got, contents.Files, err, want)
	}
	if _, err := media.Contents("films/inside", true); !errors.Is(err, confine.ErrNotARealFolder) {
		t.Errorf("the contents of a link: %v, want ErrNotARealFolder", err)
	}
}

// A folder reached through a hidden one is listed as any other: what is hidden is left out of a
// listing, never a path through it (D882 §3; the owner, 2026-12-29).
func TestMediaRoot_AFolderInsideAHiddenOneListsItsEntries(t *testing.T) {
	t.Parallel()
	media, _ := folderTree(t)
	inside := filepath.Join(media.Path(), "films", ".cache", "kept")
	for _, folder := range []string{"Arkon", ".deeper"} {
		if err := os.MkdirAll(filepath.Join(inside, folder), 0o700); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(inside, "a.mkv"), nil, 0o600); err != nil {
		t.Fatal(err)
	}
	contents, err := media.Contents("films/.cache/kept", true)
	want := shownContents{folders: "Arkon", files: "a.mkv", hiddenCount: 1, entryCount: 3}
	if got := shownOf(contents); err != nil || got != want {
		t.Errorf("a folder inside .cache: %+v, %v; want %+v: listed, its own hidden folder left out", got, err, want)
	}
}

// addOddEntries adds to the folder at films a folder and a hidden folder whose names are not UTF-8, a
// video, a hidden file, a file whose name is not UTF-8, a link to a file and a pipe.
func addOddEntries(t *testing.T, films string) {
	t.Helper()
	for _, folder := range []string{"Bmore\xff", ".hidden\xfe"} {
		if err := os.Mkdir(filepath.Join(films, folder), 0o700); err != nil {
			t.Fatal(err)
		}
	}
	for _, file := range []string{"a.mkv", ".notes", "odd\xff.mkv"} {
		if err := os.WriteFile(filepath.Join(films, file), nil, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink("notes.txt", filepath.Join(films, "linked.txt")); err != nil {
		t.Fatal(err)
	}
	if err := syscall.Mkfifo(filepath.Join(films, "pipe"), 0o600); err != nil {
		t.Fatal(err)
	}
}

// shownContents is a folder's contents as a test compares them: its folders and files each joined by
// spaces, its counts, and how many entries it read.
type shownContents struct {
	folders, files                                          string
	hiddenCount, linkCount, unreadableNameCount, entryCount int
}

func shownOf(contents confine.FolderContents) shownContents {
	return shownContents{
		folders: strings.Join(contents.Folders, " "), files: strings.Join(contents.Files, " "),
		hiddenCount: contents.HiddenCount, linkCount: contents.LinkCount,
		unreadableNameCount: contents.UnreadableNameCount, entryCount: len(contents.Entries),
	}
}

func TestMediaRoot_AFolderIsARootOfItsOwnReachedWithoutALink(t *testing.T) {
	t.Parallel()
	media, _ := folderTree(t)
	folder, err := media.Folder("films/Arkon")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = folder.Close() }) //nolint:errcheck // read-only
	if want := filepath.Join(media.Path(), "films", "Arkon"); folder.Path() != want ||
		folder.ConfiguredPath() != media.Path() {
		t.Errorf("the folder is at %s in %s; want %s in %s", folder.Path(), folder.ConfiguredPath(), want,
			media.Path())
	}
	if _, err := folder.Open("../notes.txt"); err == nil {
		t.Error("the folder opened a file outside itself")
	}
	for _, through := range []string{"films/inside", "films/outside", "films/notes.txt", "..", "/etc"} {
		if _, err := media.Folder(through); !errors.Is(err, confine.ErrNotARealFolder) {
			t.Errorf("folder %s: %v, want ErrNotARealFolder (D359 §1)", through, err)
		}
	}
}

func TestHolding_IsTheConfiguredRootAFolderIsAtOrUnderByAPathThatCannotClimbOut(t *testing.T) {
	t.Parallel()
	media, outside := folderTree(t)
	roots := map[string]*confine.MediaRoot{media.Path(): media}
	for _, each := range []struct {
		path, relative string
		isHeld         bool
	}{
		{media.Path(), ".", true},
		{media.Path() + "/films/Arkon", "films/Arkon", true},
		{media.Path() + "/films/../../etc", "", false},
		{media.Path() + "/films/", "", false},
		{media.Path() + "X", "", false},
		{outside, "", false},
	} {
		root, relative, isHeld := confine.Holding(roots, each.path)
		if isHeld != each.isHeld || relative != each.relative || (isHeld && root != media) {
			t.Errorf("Holding(%s) = %v, %q, %v; want %q, %v", each.path, root, relative, isHeld, each.relative,
				each.isHeld)
		}
	}
}
