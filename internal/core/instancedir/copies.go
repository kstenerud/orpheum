// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"

	"github.com/kstenerud/orpheum/pkg/atomics"
)

// BackupCopies is a folder outside the instance a copy of each backup is written to, one a
// deployment names where the instance's own directories die with their machine's Docker volume
// (D594): a Windows folder. It is the user's: the server reads it, writes its copies into it and
// removes only those, never making, chowning or renaming anything across into it.
type BackupCopies struct {
	directory string
}

// OpenBackupCopies names the backup copies folder at directory, which must be absolute. It is not
// made: a folder missing is a copy that fails, said, not one made somewhere nobody looks.
func OpenBackupCopies(directory string) (*BackupCopies, error) {
	if !filepath.IsAbs(directory) {
		return nil, fmt.Errorf("backup copies folder %q: want an absolute path", directory)
	}
	return &BackupCopies{directory: filepath.Clean(directory)}, nil
}

// Directory is the folder's path.
func (copies *BackupCopies) Directory() string {
	return copies.directory
}

// List lists the plain files in the folder, by name, sorted.
func (copies *BackupCopies) List() ([]string, error) {
	names, _, err := listFolder(copies.directory)
	return names, err
}

// Remove removes a file from the folder; a file already gone is not an error.
func (copies *BackupCopies) Remove(name string) error {
	return removeFileIn(copies.directory, name)
}

// Write replaces the file name in the folder atomically, mode 0600, as WritePersistentFile does: the
// keys' file beside the copies (D861 §4).
func (copies *BackupCopies) Write(name string, contents []byte) error {
	return writeFileIn(copies.directory, name, contents)
}

// RemoveTemporaries removes the temporaries a copy cut short by a crash left in the folder, those of
// the files isCopy says are the server's copies, and no other file: the folder is the user's.
func (copies *BackupCopies) RemoveTemporaries(isCopy func(name string) bool) error {
	entries, err := os.ReadDir(copies.directory)
	if err != nil {
		return fmt.Errorf("list %s: %w", copies.directory, err)
	}
	var removeErrs []error
	for _, entry := range entries {
		if name, isTemporary := atomics.TemporaryTarget(entry.Name()); isTemporary && entry.Type().IsRegular() &&
			isCopy(name) {
			removeErrs = append(removeErrs, removeTemporaryIn(copies.directory, entry.Name()))
		}
	}
	return errors.Join(removeErrs...)
}

// ListIfFolder lists the plain files in path when it is a folder, by name, sorted, and says
// whether it is: a restore's --from may name a folder of backups, meaning its newest.
func ListIfFolder(path string) (names []string, isFolder bool, err error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, false, fmt.Errorf("read %s: %w", path, err)
	}
	if !info.IsDir() {
		return nil, false, nil
	}
	return listFolder(path)
}

// listFolder lists directory's regular files that are not hidden, an atomic write's temporaries
// among those, by name, sorted.
func listFolder(directory string) ([]string, bool, error) {
	entries, err := os.ReadDir(directory)
	if err != nil {
		return nil, false, fmt.Errorf("list %s: %w", directory, err)
	}
	names := []string{}
	for _, entry := range entries {
		if entry.Type().IsRegular() && checkPlainFileName(entry.Name()) == nil {
			names = append(names, entry.Name())
		}
	}
	slices.Sort(names)
	return names, true, nil
}
