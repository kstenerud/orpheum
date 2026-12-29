// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
)

// A backup copies folder is named by an absolute path; a copy is written whole into it, mode 0600,
// leaving out only what it is told to; its listing names its plain, visible files alone, and a copy
// into a folder that is not there fails and makes none.
func TestBackupCopies_WritesACopyWholeAndListsOnlyPlainFiles(t *testing.T) {
	t.Parallel()
	if _, err := OpenBackupCopies("backups"); err == nil {
		t.Error("a relative backup copies folder is taken; want it refused")
	}
	source := prepareTemporaryDirectories(t)
	writeFiles(t, source.persistentDirectory, map[string]string{
		"persistent.db": "live", "secret.key": "key", "installation-id": "id",
	})
	writeFiles(t, source.backupsDirectory, map[string]string{"snapshot.sqlite": "snapshot"})
	folder := t.TempDir()
	writeFiles(t, folder, map[string]string{".hidden": "x", "notes.txt": "x"})
	if err := os.Mkdir(filepath.Join(folder, "sub"), 0o700); err != nil {
		t.Fatal(err)
	}
	copies, err := OpenBackupCopies(folder)
	if err != nil {
		t.Fatal(err)
	}
	err = source.WriteBackupCopy(copies, "backup.tar.gz", "snapshot.sqlite", []string{"installation-id"}, nil)
	if err != nil {
		t.Fatal(err)
	}
	copyPath := filepath.Join(folder, "backup.tar.gz")
	if info, statErr := os.Stat(copyPath); statErr != nil || info.Mode().Perm() != fileMode {
		t.Fatalf("the copy: %v, %v; want it written with mode 0600", info, statErr)
	}
	names, err := ListBackupArchive(t.Context(), copyPath)
	slices.Sort(names)
	if err != nil || !slices.Equal(names, []string{"persistent.db", "secret.key"}) {
		t.Errorf("the copy holds %v, %v; want the database and the key, not the installation id", names, err)
	}
	listed, err := copies.List()
	if err != nil || !slices.Equal(listed, []string{"backup.tar.gz", "notes.txt"}) {
		t.Errorf("the folder lists %v, %v; want its plain, visible files", listed, err)
	}
	if _, isFolder, listErr := ListIfFolder(copyPath); isFolder || listErr != nil {
		t.Errorf("a file is taken as a folder (%v)", listErr)
	}
	checkACopyIntoAMissingFolderFails(t, source, filepath.Join(folder, "not-there"))
}

// checkACopyIntoAMissingFolderFails checks that a copy from source into the missing folder fails and
// does not make the folder.
func checkACopyIntoAMissingFolderFails(t *testing.T, source *Directories, folder string) {
	t.Helper()
	missing, err := OpenBackupCopies(folder)
	if err != nil {
		t.Fatal(err)
	}
	if err = source.WriteBackupCopy(missing, "backup.tar.gz", "snapshot.sqlite", nil, nil); err == nil {
		t.Error("a copy into a folder that is not there is written; want it failed")
	}
	if _, statErr := os.Stat(missing.Directory()); !os.IsNotExist(statErr) {
		t.Errorf("a failed copy made its folder: %v", statErr)
	}
}
