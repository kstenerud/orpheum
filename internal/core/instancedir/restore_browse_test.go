// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

// A restore's picker sends an absolute, clean path alone: a relative one, a "." or ".." step, a doubled
// or trailing slash and a NUL are refused before anything is read (D888, file-picker.md §9.1).
func TestCheckAbsolutePath_RefusesARelativePathAndAnyStepOut(t *testing.T) {
	t.Parallel()
	folder := t.TempDir()
	for _, path := range []string{
		"", "backups", "./backups", "backups/x.tar.gz", folder + "/../x.tar.gz", folder + "/./x.tar.gz",
		folder + "//x.tar.gz", folder + "/", folder + "/x\x00.tar.gz", folder + "/\xff.tar.gz",
	} {
		if err := CheckAbsolutePath(path); !errors.Is(err, ErrNotAnAbsolutePath) {
			t.Errorf("CheckAbsolutePath(%q) = %v; want ErrNotAnAbsolutePath", path, err)
		}
		if _, err := ListFolder(path); !errors.Is(err, ErrNotAnAbsolutePath) {
			t.Errorf("ListFolder(%q) = %v; want ErrNotAnAbsolutePath", path, err)
		}
		if _, _, err := SplitChosenFile(path); !errors.Is(err, ErrNotAnAbsolutePath) {
			t.Errorf("SplitChosenFile(%q) = %v; want ErrNotAnAbsolutePath", path, err)
		}
	}
	if err := CheckAbsolutePath(folder); err != nil {
		t.Errorf("CheckAbsolutePath(%q) = %v; want it taken", folder, err)
	}
}

// A file chosen is split into its folder and its plain name; a hidden file, a backup still being made
// and the root itself are refused (D882, F39).
func TestSplitChosenFile_RefusesAHiddenFileAndABackupBeingMade(t *testing.T) {
	t.Parallel()
	folder, name, err := SplitChosenFile("/srv/elsewhere/orpheum-backup.tar.gz")
	if err != nil || folder != "/srv/elsewhere" || name != "orpheum-backup.tar.gz" {
		t.Errorf("SplitChosenFile = %q, %q, %v; want /srv/elsewhere and its name", folder, name, err)
	}
	for path, want := range map[string]error{
		"/srv/.orpheum-backup.tar.gz.RJDZ":      ErrNotAPlainName,
		"/":                                     ErrNotAPlainName,
		"/srv/backup" + SnapshotSuffix + "-wal": ErrBeingMade,
		"/srv/backup" + SnapshotSuffix:          ErrBeingMade,
	} {
		if _, _, splitErr := SplitChosenFile(path); !errors.Is(splitErr, want) {
			t.Errorf("SplitChosenFile(%q) = %v; want %v", path, splitErr, want)
		}
	}
}

// A folder anywhere is listed: its folders in byte order and its files newest first; hidden entries,
// links, a backup still being made and a socket's kind are counted or left out, never listed (D882).
func TestListFolder_ListsAnyFolderAndCountsWhatItLeavesOut(t *testing.T) {
	t.Parallel()
	above := t.TempDir()
	folder := makeFolderToList(t, above)
	listing, err := ListFolder(folder)
	if err != nil {
		t.Fatal(err)
	}
	if listing.State != FolderReadable || !slices.Equal(listing.Folders, []string{"a-folder", "b-folder"}) ||
		!slices.Equal(listing.Files, []string{"newer.sqlite", "notes.txt", "older.tar.gz"}) {
		t.Errorf("ListFolder = %+v; want two folders, then three files newest first", listing)
	}
	if listing.HiddenCount != 2 || listing.LinkCount != 1 || listing.UnlistedFileCount != 1 || listing.IsFilesCut {
		t.Errorf("ListFolder's counts = %+v; want two hidden, one link, the snapshot unlisted", listing)
	}
	upper, err := ListFolder(above)
	if err != nil || !slices.Equal(upper.Folders, []string{"elsewhere"}) {
		t.Errorf("ListFolder of the folder above = %+v, %v; want it listed", upper, err)
	}
	cut, err := listFolderCut(folder, 2)
	if err != nil || !cut.IsFilesCut || len(cut.Files) != 2 || cut.UnlistedFileCount != 2 {
		t.Errorf("a listing past its cut = %+v, %v; want two files and the rest counted", cut, err)
	}
}

// makeFolderToList makes "elsewhere" in above: three folders, one hidden; five files an hour apart,
// one hidden and one a snapshot being made; and a link.
func makeFolderToList(t *testing.T, above string) string {
	t.Helper()
	folder := filepath.Join(above, "elsewhere")
	for _, made := range []string{
		folder, filepath.Join(folder, "b-folder"), filepath.Join(folder, "a-folder"),
		filepath.Join(folder, ".hidden-folder"),
	} {
		if err := os.Mkdir(made, 0o700); err != nil {
			t.Fatal(err)
		}
	}
	madeAt := time.Date(2026, 12, 30, 1, 0, 0, 0, time.UTC)
	for offset, name := range []string{
		"older.tar.gz", "notes.txt", "newer.sqlite", ".hidden.tar.gz",
		"backup" + SnapshotSuffix,
	} {
		path := filepath.Join(folder, name)
		if err := os.WriteFile(path, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
		modifiedAt := madeAt.Add(time.Duration(offset) * time.Hour)
		if err := os.Chtimes(path, modifiedAt, modifiedAt); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink(filepath.Join(folder, "older.tar.gz"), filepath.Join(folder, "linked.tar.gz")); err != nil {
		t.Fatal(err)
	}
	return folder
}

// A folder not there, or a file, is missing; one the process may not read failed, not allowed.
func TestListFolder_SaysAFolderMissingOrNotAllowed(t *testing.T) {
	t.Parallel()
	folder := t.TempDir()
	file := filepath.Join(folder, "file.tar.gz")
	if err := os.WriteFile(file, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{filepath.Join(folder, "gone"), file} {
		if listing, err := ListFolder(path); err != nil || listing.State != FolderMissing {
			t.Errorf("ListFolder(%s) = %+v, %v; want missing", path, listing, err)
		}
	}
	shut := filepath.Join(folder, "shut")
	if err := os.Mkdir(shut, 0o000); err != nil {
		t.Fatal(err)
	}
	if os.Geteuid() == 0 {
		return // root reads every folder
	}
	if listing, err := ListFolder(shut); err != nil || listing.State != FolderFailed || !listing.IsNotAllowed {
		t.Errorf("ListFolder of a folder shut = %+v, %v; want failed, not allowed", listing, err)
	}
}
