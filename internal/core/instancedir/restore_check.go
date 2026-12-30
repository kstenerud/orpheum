// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/errs"
	"github.com/kstenerud/orpheum/pkg/atomics"
)

// A check of a backup an admin chose reads a private copy of it, never the file again (file-picker.md
// §9.2): the folder may be a share others write to, or not be mounted at the next start. Each check's
// copy is in a folder of its own in the restore directory, checkPrefix and its id, under the file's
// own name, with the keys' file beside it when the backup had one.
const checkPrefix = "check-"

// ErrNotAPlainFile is a backup chosen for a check that is not a regular file: a link, a folder, a
// device.
var ErrNotAPlainFile = errors.New("not a regular file")

// CheckCopy is a backup copied for a check: the copy's path, the size read, and when the file read was
// last modified, by the handle read.
type CheckCopy struct {
	Path       string
	SizeBytes  int64
	ModifiedAt time.Time
}

// CopyForCheck copies the plain name in folder into checkID's folder in the restore directory, mode
// 0600, bounded by the room free there, and keysName beside it, at most fileBesideCeiling, when the
// folder has it. Each is opened through the folder's os.Root, refused unless Lstat calls it a regular
// file, and read from the one handle opened, which must be the file Lstat saw. A copy that fails
// leaves nothing behind.
func (directories *Directories) CopyForCheck(
	ctx context.Context, folder, name, keysName, checkID string,
) (copied CheckCopy, err error) {
	for _, plain := range []string{name, keysName, checkID} {
		if nameErr := checkPlainFileName(plain); nameErr != nil {
			return copied, nameErr
		}
	}
	source, err := openRoot(folder)
	if err != nil {
		return copied, err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close "+folder, source.Close())) }()
	checkDirectory := filepath.Join(directories.restoreDirectory, checkPrefix+checkID)
	if err = os.Mkdir(checkDirectory, directoryMode); err != nil {
		return copied, fmt.Errorf("make the check's folder: %w", err)
	}
	defer func() {
		if err != nil {
			err = errors.Join(err, directories.RemoveCheck(checkID))
		}
	}()
	room, err := directories.freeRoom(directories.restoreDirectory)
	if err != nil {
		return copied, err
	}
	target, err := openRoot(checkDirectory)
	if err != nil {
		return copied, err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close the check's folder", target.Close())) }()
	size, modifiedAt, err := copyPlainFile(ctx, source, target, name, room)
	if err != nil {
		return copied, err
	}
	if _, _, keysErr := copyPlainFile(ctx, source, target, keysName, fileBesideCeiling); keysErr != nil &&
		!errors.Is(keysErr, ErrNotFound) {
		return copied, keysErr
	}
	return CheckCopy{Path: filepath.Join(checkDirectory, name), SizeBytes: size, ModifiedAt: modifiedAt}, nil
}

// copyPlainFile copies the regular file name from source to target, at most ceiling bytes: past it, a
// file read for a check is no room (ErrNoRoom), the keys' file one too large (ErrFileTooLarge). It says
// the size copied and when the file opened was last modified.
func copyPlainFile(
	ctx context.Context, source, target *os.Root, name string, ceiling int64,
) (size int64, modifiedAt time.Time, err error) {
	seen, err := source.Lstat(name)
	if errors.Is(err, os.ErrNotExist) {
		return 0, time.Time{}, fmt.Errorf("%s: %w", name, ErrNotFound)
	}
	if err != nil {
		return 0, time.Time{}, fmt.Errorf("look at %s: %w", name, err)
	}
	if !seen.Mode().IsRegular() {
		return 0, time.Time{}, fmt.Errorf("%s: %w", name, ErrNotAPlainFile)
	}
	file, err := source.Open(name)
	if err != nil {
		return 0, time.Time{}, fmt.Errorf("open %s: %w", name, err)
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close "+name, file.Close())) }()
	opened, err := file.Stat()
	if err != nil {
		return 0, time.Time{}, fmt.Errorf("look at %s: %w", name, err)
	}
	if !os.SameFile(seen, opened) {
		return 0, time.Time{}, fmt.Errorf("%s changed as it was opened: %w", name, ErrNotAPlainFile)
	}
	err = atomics.WriteStream(target, name, fileMode, func(output io.Writer) error {
		written, copyErr := io.Copy(output, io.LimitReader(contextReader{ctx, file}, ceiling+1))
		size = written
		if copyErr != nil {
			return copyErr //nolint:wrapcheck // wrapped below, with the name
		}
		if written > ceiling && ceiling == fileBesideCeiling {
			return fmt.Errorf("%s: %w", name, ErrFileTooLarge)
		}
		if written > ceiling {
			return fmt.Errorf("%s is larger than the %d bytes free: %w", name, ceiling, ErrNoRoom)
		}
		return nil
	})
	if err != nil {
		return 0, time.Time{}, fmt.Errorf("copy %s for its check: %w", name, err)
	}
	return size, opened.ModTime(), nil
}

// RemoveCheck removes checkID's copy and its folder, and the database its check unpacked
// (ExtractBackupDatabase); one already gone is not an error.
func (directories *Directories) RemoveCheck(checkID string) error {
	if err := checkPlainFileName(checkID); err != nil {
		return err
	}
	if err := directories.removeAll(filepath.Join(directories.restoreDirectory, checkPrefix+checkID)); err != nil {
		return fmt.Errorf("remove the check's copy: %w", err)
	}
	if err := directories.RemoveInspection(checkID); err != nil {
		return fmt.Errorf("remove the check's database: %w", err)
	}
	return nil
}

// RemoveChecks removes every check's copy and every database unpacked to be inspected, which a start
// does: no order names one, as an order keeps its own copy (CopyIntoRestore), and nothing inspects
// one before the start is done.
func (directories *Directories) RemoveChecks() error {
	entries, err := os.ReadDir(directories.restoreDirectory)
	if err != nil {
		return fmt.Errorf("list the restore directory: %w", err)
	}
	var removeErrs []error
	for _, entry := range entries {
		if checkID, isCheck := strings.CutPrefix(entry.Name(), checkPrefix); isCheck {
			removeErrs = append(removeErrs, directories.RemoveCheck(checkID))
		}
		inspected, isInspection := strings.CutPrefix(entry.Name(), inspectionPrefix)
		if inspectionID, isDatabase := strings.CutSuffix(inspected, inspectionSuffix); isInspection && isDatabase {
			removeErrs = append(removeErrs, directories.RemoveInspection(inspectionID))
		}
	}
	return errors.Join(removeErrs...)
}

// SnapshotSuffix ends the name of the database snapshot a backup writes into the backups directory
// and archives, removed once the archive is written. It and its side files are a backup being made,
// which no list shows (isBeingMade).
const SnapshotSuffix = ".snapshot.sqlite"

// isBeingMade says whether name is a backup's snapshot still being written, one of SQLite's side
// files beside it, or a hidden file, as the whole-file writer's archive is until it is renamed into
// place (atomics.WriteStream; hidden is never shown, D882): a list that showed it let a person, or a
// test, take a half-written backup (F39).
func isBeingMade(name string) bool {
	if strings.HasPrefix(name, ".") {
		return true
	}
	for _, side := range []string{"", "-journal", "-wal", "-shm"} {
		if strings.HasSuffix(name, SnapshotSuffix+side) {
			return true
		}
	}
	return false
}

// listRegularFiles lists folder's regular files whose names keep says to, newest first.
func listRegularFiles(folder string, keep func(name string) bool) ([]BackupFile, error) {
	entries, err := os.ReadDir(folder)
	if err != nil {
		return nil, fmt.Errorf("list %s: %w", folder, err)
	}
	files := []BackupFile{}
	for _, entry := range entries {
		if !entry.Type().IsRegular() || isBeingMade(entry.Name()) || !keep(entry.Name()) {
			continue
		}
		info, infoErr := entry.Info()
		if infoErr != nil {
			return nil, fmt.Errorf("read %s: %w", entry.Name(), infoErr)
		}
		files = append(files, BackupFile{Name: entry.Name(), SizeBytes: info.Size(), ModifiedAt: info.ModTime()})
	}
	slices.SortFunc(files, func(first, second BackupFile) int { return second.ModifiedAt.Compare(first.ModifiedAt) })
	return files, nil
}
