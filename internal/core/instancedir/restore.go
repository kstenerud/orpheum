// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/kstenerud/orpheum/internal/platform/errs"
	"github.com/kstenerud/orpheum/pkg/atomics"
)

// A restore is made whole beside the live data, in the restore directory, and then swapped in, so a
// power cut leaves the old data or the new, never a mix (file-picker.md §9.3).
const (
	// RestoreDirectoryName is the restore directory's name beside the persistent directory.
	RestoreDirectoryName = "restore"
	// The order, the restore's state, is restoreOrderName, which only the restore directory holds: the
	// node is given the run directory to write, and must not be able to order a restore.
	restoreOrderName = "order.json"
	// The backup restored is restoreCopyName, copied into the restore directory and checked against
	// the SHA-256 its order holds before anything is made from it.
	restoreCopyName = "backup.copy"
	// The persistent directory being made is stagedName; oldName is the one it replaced, kept until the
	// restore is known good; strayName one found at the persistent path between the two renames.
	stagedName = "persistent.new"
	oldName    = "persistent.old"
	strayName  = "persistent.stray"
	// The full config a persistent directory in use holds is fullConfigName.
	fullConfigName = "config.toml"
)

// RestoreDirectoryBeside is the restore directory of the instance whose persistent directory is
// persistent: beside it, so on the same disk, where a rename moves a directory whole.
func RestoreDirectoryBeside(persistent string) string {
	return filepath.Join(filepath.Dir(persistent), RestoreDirectoryName)
}

// HasRestoreOrder says whether the restore directory beside persistent holds an order, without
// making any directory: what a command looks at before it opens the instance's directories.
func HasRestoreOrder(persistent string) (bool, error) {
	return exists(filepath.Join(RestoreDirectoryBeside(persistent), restoreOrderName))
}

// ReadRestoreOrder reads the restore's order; ErrNotFound when none is waiting or was ever written.
func (directories *Directories) ReadRestoreOrder() ([]byte, error) {
	return readFileIn(directories.restoreDirectory, restoreOrderName)
}

// WriteRestoreOrder replaces the restore's order whole and durably: each state is renamed into place and
// synced before what follows it.
func (directories *Directories) WriteRestoreOrder(contents []byte) error {
	return writeFileIn(directories.restoreDirectory, restoreOrderName, contents)
}

// RestoreCopyPath is the path of the backup copied for a restore, for reading as an archive or a
// database snapshot.
func (directories *Directories) RestoreCopyPath() string {
	return filepath.Join(directories.restoreDirectory, restoreCopyName)
}

// ErrCopyChanged is a restore's copy whose SHA-256 is not the one its order holds.
var ErrCopyChanged = errors.New("the backup's copy is not the one checked")

// CopyIntoRestore copies the backup at sourcePath into the restore directory, bounded by the room
// free there, and returns its SHA-256 in hex.
func (directories *Directories) CopyIntoRestore(ctx context.Context, sourcePath string) (sum string, err error) {
	source, err := os.Open(sourcePath) //nolint:gosec // G304: the operator or an admin names the backup to restore
	if err != nil {
		return "", fmt.Errorf("open the backup %s: %w", sourcePath, err)
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close "+sourcePath, source.Close())) }()
	room, err := directories.freeRoom(directories.restoreDirectory)
	if err != nil {
		return "", err
	}
	root, err := openRoot(directories.restoreDirectory)
	if err != nil {
		return "", err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close the restore directory", root.Close())) }()
	hash := sha256.New()
	err = atomics.WriteStream(root, restoreCopyName, fileMode, func(output io.Writer) error {
		copied, copyErr := io.Copy(io.MultiWriter(output, hash), io.LimitReader(contextReader{ctx, source}, room+1))
		if copyErr != nil {
			return copyErr //nolint:wrapcheck // wrapped below, with the path
		}
		if copied > room {
			return fmt.Errorf("the backup is larger than the %d bytes free: %w", room, ErrNoRoom)
		}
		return nil
	})
	if err != nil {
		return "", fmt.Errorf("copy %s for the restore: %w", sourcePath, err)
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

// CheckRestoreCopy refuses, as ErrCopyChanged, a restore's copy whose SHA-256 is not sum.
func (directories *Directories) CheckRestoreCopy(ctx context.Context, sum string) (err error) {
	copied, err := os.Open(directories.RestoreCopyPath())
	if err != nil {
		return fmt.Errorf("open the restore's copy: %w", err)
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close the restore's copy", copied.Close())) }()
	hash := sha256.New()
	if _, err = io.Copy(hash, contextReader{ctx, copied}); err != nil {
		return fmt.Errorf("read the restore's copy: %w", err)
	}
	if hex.EncodeToString(hash.Sum(nil)) != sum {
		return ErrCopyChanged
	}
	return nil
}

// StageRestore removes any persistent.new and persistent.old left from before and makes an empty
// persistent.new, and returns the directories a restore makes its data in: persistent.new as the
// persistent directory, and the restore directory for the rest, so a migration's snapshot stays there
// rather than taking the place of the live server's own in the backups directory.
func (directories *Directories) StageRestore() (*Directories, error) {
	for _, name := range []string{oldName, stagedName} {
		if err := directories.removeAll(filepath.Join(directories.restoreDirectory, name)); err != nil {
			return nil, fmt.Errorf("remove the %s a restore left: %w", name, err)
		}
	}
	staged := filepath.Join(directories.restoreDirectory, stagedName)
	if err := os.Mkdir(staged, directoryMode); err != nil {
		return nil, fmt.Errorf("make %s: %w", staged, err)
	}
	return directories.stagedDirectories(), nil
}

// stagedDirectories are the directories a restore makes its data in, as StageRestore says.
func (directories *Directories) stagedDirectories() *Directories {
	return &Directories{
		persistentDirectory: filepath.Join(directories.restoreDirectory, stagedName),
		cacheDirectory:      directories.restoreDirectory, backupsDirectory: directories.restoreDirectory,
		runDirectory: directories.restoreDirectory, restoreDirectory: directories.restoreDirectory,
		freeRoom: directories.freeRoom, rename: directories.rename, removeAll: directories.removeAll,
	}
}

// CarryPersistentFilesInto copies into staged the present persistent files a backup with its keys
// would hold (persistentFileNames), never a database set aside, a name no backup holds, nor a name
// skipped (file-picker.md §9.3).
func (directories *Directories) CarryPersistentFilesInto(staged *Directories, skipped []string) error {
	names, err := persistentFileNames(directories.persistentDirectory, skipped)
	if err != nil {
		return err
	}
	for _, name := range names {
		if strings.HasPrefix(name, persistentDatabaseName) || isRefusedArchiveName(name) {
			continue
		}
		contents, readErr := directories.ReadPersistentFile(name)
		if readErr != nil {
			return readErr
		}
		if err := staged.WritePersistentFile(name, contents); err != nil {
			return err
		}
	}
	return nil
}

// SwapOutcome is what swapping a made restore in came to.
type SwapOutcome int

const (
	// Swapped is persistent.new in place, persistent.old the data it replaced when there was any.
	Swapped SwapOutcome = iota
	// NotSwapped is the old data still in place: nothing was restored.
	NotSwapped
	// MustHalt is a rename back that was refused: persistent.old is the only old data, and nothing may
	// start over it; the server halts with words and does not exit.
	MustHalt
)

// ErrPersistentNotOurs is a persistent directory that holds files but no config.toml, which a restore
// will not move aside.
var ErrPersistentNotOurs = errors.New("the persistent directory holds files but no config.toml")

// SwapInRestore swaps the made persistent.new in, judged by persistent.new and then persistent.old
// (D881 §1), so it can be run again after a stop at any point and finishes what was begun:
//   - persistent.new gone: both renames are done.
//   - persistent.new and persistent.old there: the first rename is done, and whatever is at the
//     persistent path was written since and holds none of the data, so it is moved aside to
//     persistent.stray, which nothing removes.
//   - persistent.new alone: a persistent directory holding config.toml is renamed to persistent.old;
//     a missing one is as done; an empty one is removed, as a rename replaces no folder; one holding
//     files but no config.toml is NotSwapped.
//
// Then persistent.new is renamed into place; refused, persistent.old is renamed back, and refused too
// is MustHalt. Both parents are synced after each rename. A refused first rename, as where the
// persistent directory is a mount of its own, is NotSwapped with nothing changed.
func (directories *Directories) SwapInRestore() (SwapOutcome, error) {
	persistent := directories.persistentDirectory
	staged := filepath.Join(directories.restoreDirectory, stagedName)
	old := filepath.Join(directories.restoreDirectory, oldName)
	if isThere, err := exists(staged); err != nil || !isThere {
		return orNotSwapped(Swapped, err)
	}
	isOldThere, err := exists(old)
	if err != nil {
		return NotSwapped, err
	}
	if isOldThere {
		if strayErr := directories.moveStrayAside(); strayErr != nil {
			return MustHalt, strayErr
		}
	} else if outcome, moveErr := directories.moveOldAside(); outcome != Swapped {
		return outcome, moveErr
	}
	if err = directories.renameSynced(staged, persistent); err != nil {
		if backErr := directories.renameBack(); backErr != nil {
			return MustHalt, errors.Join(err, backErr)
		}
		return NotSwapped, err
	}
	return Swapped, nil
}

// orNotSwapped is outcome, or NotSwapped when err is not nil.
func orNotSwapped(outcome SwapOutcome, err error) (SwapOutcome, error) {
	if err != nil {
		return NotSwapped, err
	}
	return outcome, nil
}

// moveOldAside makes way for persistent.new at the persistent path, as SwapInRestore says: Swapped
// when it is clear.
func (directories *Directories) moveOldAside() (SwapOutcome, error) {
	persistent := directories.persistentDirectory
	entries, err := os.ReadDir(persistent)
	switch {
	case errors.Is(err, os.ErrNotExist):
		return Swapped, nil
	case err != nil:
		return NotSwapped, fmt.Errorf("list %s: %w", persistent, err)
	case len(entries) == 0:
		if removeErr := os.Remove(persistent); removeErr != nil {
			return NotSwapped, fmt.Errorf("remove the empty %s: %w", persistent, removeErr)
		}
		return Swapped, nil
	}
	if isThere, configErr := exists(filepath.Join(persistent, fullConfigName)); configErr != nil || !isThere {
		return NotSwapped, errors.Join(configErr, fmt.Errorf("%s: %w", persistent, ErrPersistentNotOurs))
	}
	if err := directories.renameSynced(persistent, filepath.Join(directories.restoreDirectory, oldName)); err != nil {
		return NotSwapped, err
	}
	return Swapped, nil
}

// moveStrayAside moves whatever is at the persistent path to the first free persistent.stray name in
// the restore directory; nothing there is not an error.
func (directories *Directories) moveStrayAside() error {
	persistent := directories.persistentDirectory
	if isThere, err := exists(persistent); err != nil || !isThere {
		return err
	}
	for index := 0; ; index++ {
		name := strayName
		if index > 0 {
			name += "." + strconv.Itoa(index)
		}
		stray := filepath.Join(directories.restoreDirectory, name)
		if isThere, err := exists(stray); err != nil {
			return err
		} else if !isThere {
			return directories.renameSynced(persistent, stray)
		}
	}
}

// renameBack puts persistent.old back at the persistent path, a stray there moved aside first; with
// no persistent.old there is nothing to put back.
func (directories *Directories) renameBack() error {
	old := filepath.Join(directories.restoreDirectory, oldName)
	if isThere, err := exists(old); err != nil || !isThere {
		return err
	}
	if err := directories.moveStrayAside(); err != nil {
		return err
	}
	return directories.renameSynced(old, directories.persistentDirectory)
}

// renameSynced renames from to to, and syncs both parents, so the rename is durable.
func (directories *Directories) renameSynced(from, to string) error {
	if err := directories.rename(from, to); err != nil {
		return fmt.Errorf("rename %s to %s: %w", from, to, err)
	}
	for _, parent := range []string{filepath.Dir(from), filepath.Dir(to)} {
		if err := syncDirectoryAt(parent); err != nil {
			return err
		}
	}
	return nil
}

// syncDirectoryAt makes a rename in directory durable.
func syncDirectoryAt(directory string) (err error) {
	root, err := openRoot(directory)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close "+directory, root.Close())) }()
	if err = atomics.SyncDirectory(root); err != nil {
		return fmt.Errorf("sync %s: %w", directory, err)
	}
	return nil
}

// FinishRestore clears what a restore that ended left. Not restored, persistent.old is renamed back
// while the persistent directory holds no config.toml, and a refused rename back is MustHalt.
// Restored, nothing is renamed back: the order says restored only once the swap put the made data in
// place, so putting the old back would leave the data and the order saying different things.
// Then persistent.new and the copy are removed, and persistent.old too when the restore was restored
// and the persistent directory holds a config.toml, never when it was not (D881 §1); one kept for want
// of a config.toml is said, with Swapped. A refused removal is returned with Swapped, as it never stops a start;
// the next one tries again.
func (directories *Directories) FinishRestore(isRestored bool) (SwapOutcome, error) {
	isConfigThere, err := exists(filepath.Join(directories.persistentDirectory, fullConfigName))
	if err != nil {
		return MustHalt, err
	}
	if !isRestored && !isConfigThere {
		if backErr := directories.renameBack(); backErr != nil {
			return MustHalt, backErr
		}
	}
	removed := []string{stagedName, restoreCopyName}
	var keptErr error
	switch {
	case isRestored && isConfigThere:
		removed = append(removed, oldName)
	case isRestored:
		// The made data stays, as the order says, but persistent.old is never removed while persistent
		// holds no config.toml (file-picker.md §9.3): it may be the only data whole.
		keptErr = fmt.Errorf("%s holds no %s, so the data the restore replaced is kept in %s",
			directories.persistentDirectory, fullConfigName, filepath.Join(directories.restoreDirectory, oldName))
	}
	var removeErrs []error
	for _, name := range removed {
		removeErrs = append(removeErrs, directories.removeAll(filepath.Join(directories.restoreDirectory, name)))
	}
	if err = errors.Join(removeErrs...); err != nil {
		return Swapped, errors.Join(fmt.Errorf("clear what the restore left: %w", err), keptErr)
	}
	return Swapped, keptErr
}

// HasRestoreOld says whether persistent.old is kept: the data a restore replaced, or, after a restore
// that failed, the old data a person may need to put back.
func (directories *Directories) HasRestoreOld() (bool, error) {
	return exists(filepath.Join(directories.restoreDirectory, oldName))
}

// exists says whether path is there.
func exists(path string) (bool, error) {
	_, err := os.Lstat(path)
	switch {
	case err == nil:
		return true, nil
	case errors.Is(err, os.ErrNotExist):
		return false, nil
	}
	return false, fmt.Errorf("look for %s: %w", path, err)
}
