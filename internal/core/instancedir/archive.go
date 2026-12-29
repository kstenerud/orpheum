// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"archive/tar"
	"compress/gzip"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"

	"github.com/kstenerud/orpheum/internal/platform/diskspace"
	"github.com/kstenerud/orpheum/internal/platform/errs"
	"github.com/kstenerud/orpheum/pkg/atomics"
)

// archiveFolder is the folder a backup archive keeps the persistent directory's files under, so an
// archive unpacked by hand makes a persistent directory (D242 §5).
const archiveFolder = "persistent/"

// ErrNotABackupArchive is an archive that is not a backup of a persistent directory: one that holds
// anything but plain files under persistent/, or no persistent.db.
var ErrNotABackupArchive = errors.New("not a backup of a persistent directory")

// BackupPath is the path of a file in the backups directory, for a caller that must hand a path to
// SQLite (a database snapshot written by VACUUM INTO). It refuses anything but a plain name.
func (directories *Directories) BackupPath(name string) (string, error) {
	if err := checkPlainFileName(name); err != nil {
		return "", err
	}
	return filepath.Join(directories.backupsDirectory, name), nil
}

// RemoveBackupFile removes a file from the backups directory; a file already gone is not an error.
func (directories *Directories) RemoveBackupFile(name string) error {
	return removeFileIn(directories.backupsDirectory, name)
}

// WriteBackupArchive writes the archive name into the backups directory, atomically, mode 0600: a
// gzipped tar of the persistent directory's files under persistent/ (D242 §5). The live database
// and its WAL are not read; the snapshot snapshotName, a VACUUM INTO copy already in the backups
// directory, goes in as persistent.db instead. The files leftOut names are left out. Only the
// persistent directory's own files are kept: it holds no folders.
func (directories *Directories) WriteBackupArchive(name, snapshotName string, leftOut []string) error {
	return directories.writeBackupArchiveInto(directories.backupsDirectory, name, snapshotName, leftOut)
}

// WriteBackupCopy writes the archive name into the backup copies folder, as WriteBackupArchive writes
// one into the backups directory: from the same snapshot, already in the backups directory, through
// a temporary file beside name in that folder renamed over it, so nothing crosses a device and the
// folder never holds part of a copy (D594).
func (directories *Directories) WriteBackupCopy(
	copies *BackupCopies, name, snapshotName string, leftOut []string,
) error {
	return directories.writeBackupArchiveInto(copies.directory, name, snapshotName, leftOut)
}

// writeBackupArchiveInto writes the archive name into target, as WriteBackupArchive says.
func (directories *Directories) writeBackupArchiveInto(
	target, name, snapshotName string, leftOut []string,
) (err error) {
	for _, plain := range []string{name, snapshotName} {
		if nameErr := checkPlainFileName(plain); nameErr != nil {
			return nameErr
		}
	}
	persistentRoot, err := openRoot(directories.persistentDirectory)
	if err != nil {
		return err
	}
	defer func() {
		err = errors.Join(err, errs.WrapIf("close the persistent directory", persistentRoot.Close()))
	}()
	backupsRoot, err := openRoot(directories.backupsDirectory)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close the backups directory", backupsRoot.Close())) }()
	names, err := persistentFileNames(directories.persistentDirectory, leftOut)
	if err != nil {
		return err
	}
	targetRoot := backupsRoot
	if target != directories.backupsDirectory {
		if targetRoot, err = openRoot(target); err != nil {
			return err
		}
		defer func() { err = errors.Join(err, errs.WrapIf("close "+target, targetRoot.Close())) }()
	}
	err = atomics.WriteStream(targetRoot, name, fileMode, func(output io.Writer) error {
		return writeArchive(output, func(add func(archived string, source *os.Root, sourceName string) error) error {
			if addErr := add(persistentDatabaseName, backupsRoot, snapshotName); addErr != nil {
				return addErr
			}
			for _, fileName := range names {
				if addErr := add(fileName, persistentRoot, fileName); addErr != nil {
					return addErr
				}
			}
			return nil
		})
	})
	if err != nil {
		return fmt.Errorf("write the backup %s: %w", filepath.Join(target, name), err)
	}
	return nil
}

// persistentFileNames are the persistent directory's own regular files a backup keeps: all but the
// live database, its WAL and shared memory, the hidden files of an atomic write, and leftOut.
func persistentFileNames(directory string, leftOut []string) ([]string, error) {
	entries, err := os.ReadDir(directory)
	if err != nil {
		return nil, fmt.Errorf("list the persistent directory: %w", err)
	}
	skipped := append([]string{
		persistentDatabaseName, persistentDatabaseName + "-wal", persistentDatabaseName + "-shm",
	}, leftOut...)
	var names []string
	for _, entry := range entries {
		if !entry.Type().IsRegular() || strings.HasPrefix(entry.Name(), ".") || slices.Contains(skipped, entry.Name()) {
			continue
		}
		names = append(names, entry.Name())
	}
	return names, nil
}

// writeArchive writes a gzipped tar to output: addAll calls add once for each file, which copies
// sourceName under source into the archive as persistent/archived, mode 0600.
func writeArchive(
	output io.Writer, addAll func(add func(archived string, source *os.Root, sourceName string) error) error,
) error {
	zipped := gzip.NewWriter(output)
	archive := tar.NewWriter(zipped)
	add := func(archived string, source *os.Root, sourceName string) (err error) {
		file, err := source.Open(sourceName)
		if err != nil {
			return fmt.Errorf("open %s to back it up: %w", sourceName, err)
		}
		defer func() { err = errors.Join(err, errs.WrapIf("close "+sourceName, file.Close())) }()
		info, err := file.Stat()
		if err != nil {
			return fmt.Errorf("read %s: %w", sourceName, err)
		}
		header := &tar.Header{
			Typeflag: tar.TypeReg, Name: archiveFolder + archived, Mode: fileMode, Size: info.Size(),
			ModTime: info.ModTime(),
		}
		if err = archive.WriteHeader(header); err != nil {
			return fmt.Errorf("archive %s: %w", archived, err)
		}
		if _, err = io.Copy(archive, file); err != nil {
			return fmt.Errorf("archive %s: %w", archived, err)
		}
		return nil
	}
	if err := addAll(add); err != nil {
		return err
	}
	if err := archive.Close(); err != nil {
		return fmt.Errorf("finish the archive: %w", err)
	}
	if err := zipped.Close(); err != nil {
		return fmt.Errorf("finish the archive: %w", err)
	}
	return nil
}

// ListBackupArchive lists the files a backup archive holds, by their names in the persistent
// directory, refusing an archive that is not a backup of one (ErrNotABackupArchive). Cancelling ctx
// ends the reading.
func ListBackupArchive(ctx context.Context, archivePath string) ([]string, error) {
	var names []string
	err := readArchive(ctx, archivePath, func(name string, _ int64, _ io.Reader) error {
		names = append(names, name)
		return nil
	})
	if err != nil {
		return nil, err
	}
	if !slices.Contains(names, persistentDatabaseName) {
		return nil, fmt.Errorf("%s holds no %s: %w", archivePath, persistentDatabaseName, ErrNotABackupArchive)
	}
	return names, nil
}

// ExtractBackupDatabase writes the persistent.db a backup archive holds into the run directory as
// target, for a restore to inspect before it changes anything, and returns its path.
func (directories *Directories) ExtractBackupDatabase(ctx context.Context, archivePath, target string) (string, error) {
	if err := checkPlainFileName(target); err != nil {
		return "", err
	}
	if err := removeFileIn(directories.runDirectory, target); err != nil {
		return "", err
	}
	err := directories.extractInto(ctx, archivePath, directories.runDirectory, func(name string) (string, bool) {
		return target, name == persistentDatabaseName
	})
	if err != nil {
		return "", err
	}
	return filepath.Join(directories.runDirectory, target), nil
}

// RestorePersistentFromArchive writes every file a backup archive holds into the persistent
// directory, each atomically, and its persistent.db last, through restoredName and
// ReplacePersistentDatabase. A file the persistent directory has and the archive does not, as
// secret.key when the backup left it out, is kept.
func (directories *Directories) RestorePersistentFromArchive(
	ctx context.Context, archivePath, restoredName string,
) error {
	if err := checkPlainFileName(restoredName); err != nil {
		return err
	}
	if err := removeFileIn(directories.persistentDirectory, restoredName); err != nil {
		return err
	}
	err := directories.extractInto(ctx, archivePath, directories.persistentDirectory,
		func(name string) (string, bool) {
			if name == persistentDatabaseName {
				return restoredName, true
			}
			return name, true
		})
	if err != nil {
		return err
	}
	return directories.ReplacePersistentDatabase(restoredName)
}

// ErrNoRoom is a backup that would unpack to more than its disk has room for.
var ErrNoRoom = errors.New("the backup unpacks to more than the disk has room for")

// extractInto writes each file of the archive that keep keeps into directory, under the name keep
// gives it, atomically. What it writes is bounded by the room free on directory's disk when it
// starts: an entry larger than the room still left is refused, as ErrNoRoom, before any of it is
// written, so each entry and the whole are bounded (file-picker.md §10).
func (directories *Directories) extractInto(
	ctx context.Context, archivePath, directory string, keep func(name string) (target string, isKept bool),
) (err error) {
	room, err := directories.freeRoom(directory)
	if err != nil {
		return err
	}
	root, err := openRoot(directory)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close "+directory, root.Close())) }()
	return readArchive(ctx, archivePath, func(name string, size int64, contents io.Reader) error {
		target, isKept := keep(name)
		if !isKept {
			return nil
		}
		if size > room {
			return fmt.Errorf("%s: %s is %d bytes and %d are left to write in %s: %w",
				archivePath, name, size, room, directory, ErrNoRoom)
		}
		room -= size
		return atomics.WriteStream(root, target, fileMode, func(output io.Writer) error {
			if _, copyErr := io.Copy(output, io.LimitReader(contents, size)); copyErr != nil {
				return fmt.Errorf("extract %s: %w", name, copyErr)
			}
			return nil
		})
	})
}

// freeRoomOn is how much may still be written on the filesystem holding directory: what is free,
// less a reserve of a tenth of the filesystem or 1 GiB, whichever is smaller, so unpacking a backup
// never leaves the disk full.
func freeRoomOn(directory string) (int64, error) {
	space, err := diskspace.Measure(directory)
	if err != nil {
		return 0, fmt.Errorf("measure the room on %s: %w", directory, err)
	}
	return max(space.AvailableBytes-min(space.TotalBytes/10, diskspace.BytesPerGiB), 0), nil
}

// isRefusedArchiveName says whether name is one no backup the server writes holds, which a restore must never
// install (file-picker.md §10): the installation id, which a copy restored elsewhere must not carry
// (D437 §5); the database's WAL, shared memory and journal, which SQLite would read into the
// restored database; and the name a restore writes the database through before it is swapped in.
func isRefusedArchiveName(name string) bool {
	switch name {
	case "installation-id",
		persistentDatabaseName + "-wal", persistentDatabaseName + "-shm", persistentDatabaseName + "-journal",
		persistentDatabaseName + ".restoring":
		return true
	}
	return false
}

// readArchive reads a gzipped tar, calling each with every file's name in the persistent directory,
// its size and its contents. It refuses, as ErrNotABackupArchive, an entry that is not a regular
// file, whose name is not a plain name under persistent/, is one isRefusedArchiveName refuses, or is one an
// entry before it had: with one name twice, the last would win, so a check of the first could
// install the second. Cancelling ctx ends the reading with ctx's error.
func readArchive(
	ctx context.Context, archivePath string, each func(name string, size int64, contents io.Reader) error,
) (err error) {
	file, err := os.Open(archivePath) //nolint:gosec // G304: the operator names the archive to restore
	if err != nil {
		return fmt.Errorf("open the backup %s: %w", archivePath, err)
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close "+archivePath, file.Close())) }()
	zipped, err := gzip.NewReader(contextReader{ctx: ctx, reader: file})
	if err != nil {
		return notABackup(ctx, archivePath, err)
	}
	archive := tar.NewReader(zipped)
	seen := map[string]bool{}
	for {
		header, nextErr := archive.Next()
		if errors.Is(nextErr, io.EOF) {
			return nil
		}
		if nextErr != nil {
			return notABackup(ctx, archivePath, nextErr)
		}
		name, isUnderFolder := strings.CutPrefix(header.Name, archiveFolder)
		if header.Typeflag != tar.TypeReg || !isUnderFolder || checkPlainFileName(name) != nil ||
			path.Clean(header.Name) != header.Name || isRefusedArchiveName(name) || seen[name] {
			return fmt.Errorf("%s holds %q: %w", archivePath, header.Name, ErrNotABackupArchive)
		}
		seen[name] = true
		if eachErr := each(name, header.Size, archive); eachErr != nil {
			return eachErr
		}
	}
}

// notABackup is readArchive's error for err, met reading archivePath: ctx's own when it was
// cancelled, which ended the reading, and otherwise an archive that is not a backup.
func notABackup(ctx context.Context, archivePath string, err error) error {
	if ctxErr := ctx.Err(); ctxErr != nil {
		return fmt.Errorf("read the backup %s: %w", archivePath, ctxErr)
	}
	return fmt.Errorf("%s: %w: %w", archivePath, ErrNotABackupArchive, err)
}

// contextReader reads from reader until ctx is cancelled, and then fails with ctx's error.
type contextReader struct {
	ctx    context.Context //nolint:containedctx // it ends one read of one file, held for no longer
	reader io.Reader
}

// Read reads from the reader, or fails once ctx is cancelled.
func (reading contextReader) Read(buffer []byte) (int, error) {
	if err := reading.ctx.Err(); err != nil {
		return 0, fmt.Errorf("stopped: %w", err)
	}
	read, err := reading.reader.Read(buffer)
	return read, err //nolint:wrapcheck // io.EOF must reach the reader's caller as it is
}
