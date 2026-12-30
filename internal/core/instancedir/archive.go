// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"archive/tar"
	"compress/gzip"
	"context"
	"crypto/sha256"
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

// BackupManifestName is the one entry a backup holds beside persistent/, written first: what the
// backup says of itself, as JSON, which the backup package writes and reads (file-picker.md §10,
// web-restore.md §5). A backup a release before it wrote has none.
const BackupManifestName = "orpheum-backup.json"

// backupManifestCeiling is the most a manifest may be, in bytes: it holds a few names, two hashes and
// the sealed keys, far less.
const backupManifestCeiling = 1 << 20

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
// persistent directory's own files are kept: it holds no folders. The manifest, when not nil, goes in
// first, as BackupManifestName.
func (directories *Directories) WriteBackupArchive(name, snapshotName string, leftOut []string, manifest []byte) error {
	return directories.writeBackupArchiveInto(directories.backupsDirectory, name, snapshotName, leftOut, manifest)
}

// WriteBackupCopy writes the archive name into the backup copies folder, as WriteBackupArchive writes
// one into the backups directory: from the same snapshot, already in the backups directory, through
// a temporary file beside name in that folder renamed over it, so nothing crosses a device and the
// folder never holds part of a copy (D594).
func (directories *Directories) WriteBackupCopy(
	copies *BackupCopies, name, snapshotName string, leftOut []string, manifest []byte,
) error {
	return directories.writeBackupArchiveInto(copies.directory, name, snapshotName, leftOut, manifest)
}

// writeBackupArchiveInto writes the archive name into target, as WriteBackupArchive says.
func (directories *Directories) writeBackupArchiveInto(
	target, name, snapshotName string, leftOut []string, manifest []byte,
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
		return writeArchive(output, manifest, func(add addToArchive) error {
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

// addToArchive copies sourceName under source into an archive as persistent/archived.
type addToArchive func(archived string, source *os.Root, sourceName string) error

// writeArchive writes a gzipped tar to output: the manifest first, when not nil, and then the files,
// as addAll calls add once for each, which copies sourceName under source into the archive as
// persistent/archived, mode 0600.
func writeArchive(output io.Writer, manifest []byte, addAll func(add addToArchive) error) error {
	zipped := gzip.NewWriter(output)
	archive := tar.NewWriter(zipped)
	if manifest != nil {
		header := &tar.Header{
			Typeflag: tar.TypeReg, Name: BackupManifestName, Mode: fileMode, Size: int64(len(manifest)),
		}
		if err := archive.WriteHeader(header); err != nil {
			return fmt.Errorf("archive %s: %w", BackupManifestName, err)
		}
		if _, err := archive.Write(manifest); err != nil {
			return fmt.Errorf("archive %s: %w", BackupManifestName, err)
		}
	}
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
	err := readArchive(ctx, archivePath, nil, func(name string, _ int64, _ io.Reader) error {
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

// A backup's database is unpacked to be read, its schema and its SHA-256, into the restore directory,
// which no node is given, never the run directory, which every node can read: it holds every
// password's hash (file-picker.md §9.2). Its name is inspectionPrefix, an id and inspectionSuffix: a
// check's id, so that it goes with the check's copy, or an id of its own.
const (
	inspectionPrefix = "inspecting-"
	inspectionSuffix = ".db"
)

// inspectionName is the name in the restore directory of the database inspectionID unpacks.
func inspectionName(inspectionID string) (string, error) {
	if err := checkPlainFileName(inspectionID); err != nil {
		return "", err
	}
	return inspectionPrefix + inspectionID + inspectionSuffix, nil
}

// ExtractBackupDatabase writes the persistent.db a backup archive holds into the restore directory
// under inspectionID's name, for a restore to inspect before it changes anything, and returns its
// path. RemoveInspection removes it.
func (directories *Directories) ExtractBackupDatabase(
	ctx context.Context, archivePath, inspectionID string,
) (string, error) {
	target, err := inspectionName(inspectionID)
	if err != nil {
		return "", err
	}
	if removeErr := removeFileIn(directories.restoreDirectory, target); removeErr != nil {
		return "", removeErr
	}
	err = directories.extractInto(ctx, archivePath, directories.restoreDirectory, func(name string) (string, bool) {
		return target, name == persistentDatabaseName
	})
	if err != nil {
		return "", err
	}
	return filepath.Join(directories.restoreDirectory, target), nil
}

// InspectionSHA256 is the SHA-256 of the database inspectionID unpacked (ExtractBackupDatabase).
// Cancelling ctx ends the reading.
func (directories *Directories) InspectionSHA256(ctx context.Context, inspectionID string) ([sha256.Size]byte, error) {
	name, err := inspectionName(inspectionID)
	if err != nil {
		return [sha256.Size]byte{}, err
	}
	return fileSHA256(ctx, directories.restoreDirectory, name)
}

// RemoveInspection removes the database inspectionID unpacked; one already gone is not an error.
func (directories *Directories) RemoveInspection(inspectionID string) error {
	name, err := inspectionName(inspectionID)
	if err != nil {
		return err
	}
	return removeFileIn(directories.restoreDirectory, name)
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
	return readArchive(ctx, archivePath, nil, func(name string, size int64, contents io.Reader) error {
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

// ReadBackupManifest is the manifest a backup archive holds, as BackupManifestName; nil when it holds
// none, as a backup a release before manifests wrote. It reads the whole archive, refusing one that
// is not a backup (ErrNotABackupArchive), so a manifest is never taken from an archive that is not
// one. Cancelling ctx ends the reading.
func ReadBackupManifest(ctx context.Context, archivePath string) ([]byte, error) {
	var manifest []byte
	err := readArchive(ctx, archivePath, func(contents io.Reader) error {
		read, readErr := io.ReadAll(contents)
		manifest = read
		return errs.WrapIf("read "+BackupManifestName, readErr)
	}, func(string, int64, io.Reader) error { return nil })
	if err != nil {
		return nil, err
	}
	return manifest, nil
}

// ReadBackupFiles is the files of names a backup archive holds, by name, each no larger than ceiling
// bytes; a name it does not hold is absent. It reads the whole archive, refusing one that is not a
// backup (ErrNotABackupArchive), and a named file larger than ceiling (ErrFileTooLarge). Cancelling
// ctx ends the reading.
func ReadBackupFiles(
	ctx context.Context, archivePath string, names []string, ceiling int64,
) (map[string][]byte, error) {
	files := map[string][]byte{}
	err := readArchive(ctx, archivePath, nil, func(name string, size int64, contents io.Reader) error {
		if !slices.Contains(names, name) {
			return nil
		}
		if size > ceiling {
			return fmt.Errorf("%s holds %s, %d bytes: %w", archivePath, name, size, ErrFileTooLarge)
		}
		read, readErr := io.ReadAll(io.LimitReader(contents, ceiling))
		files[name] = read
		return errs.WrapIf("read "+name, readErr)
	})
	if err != nil {
		return nil, err
	}
	return files, nil
}

// readArchive reads a gzipped tar, calling each with every file's name in the persistent directory,
// its size and its contents, and manifest, when not nil, with the manifest's contents. It refuses,
// as ErrNotABackupArchive, an entry that is not a regular file, whose name is not a plain name under
// persistent/, is one isRefusedArchiveName refuses, or is one an entry before it had: with one name
// twice, the last would win, so a check of the first could install the second. The one entry it
// takes beside persistent/ is the manifest, once and no larger than backupManifestCeiling.
// Cancelling ctx ends the reading with ctx's error.
func readArchive(
	ctx context.Context, archivePath string, manifest func(contents io.Reader) error,
	each func(name string, size int64, contents io.Reader) error,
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
	entries := archiveEntries{archivePath: archivePath, manifest: manifest, each: each, seen: map[string]bool{}}
	for {
		header, nextErr := archive.Next()
		if errors.Is(nextErr, io.EOF) {
			return nil
		}
		if nextErr != nil {
			return notABackup(ctx, archivePath, nextErr)
		}
		if takeErr := entries.take(header, archive); takeErr != nil {
			return takeErr
		}
	}
}

// archiveEntries is readArchive's reading of one archive's entries: whom it hands them to, and the
// names, and whether the manifest, it has already met.
type archiveEntries struct {
	archivePath    string
	manifest       func(contents io.Reader) error
	each           func(name string, size int64, contents io.Reader) error
	seen           map[string]bool
	isManifestSeen bool
}

// take checks the entry header names, as readArchive says, and hands its contents on.
func (entries *archiveEntries) take(header *tar.Header, contents io.Reader) error {
	if header.Name == BackupManifestName {
		return entries.takeManifest(header, contents)
	}
	name, isUnderFolder := strings.CutPrefix(header.Name, archiveFolder)
	if header.Typeflag != tar.TypeReg || !isUnderFolder || checkPlainFileName(name) != nil ||
		path.Clean(header.Name) != header.Name || isRefusedArchiveName(name) || entries.seen[name] {
		return fmt.Errorf("%s holds %q: %w", entries.archivePath, header.Name, ErrNotABackupArchive)
	}
	entries.seen[name] = true
	return entries.each(name, header.Size, contents)
}

// takeManifest takes the manifest's entry: once, a regular file, no larger than backupManifestCeiling.
func (entries *archiveEntries) takeManifest(header *tar.Header, contents io.Reader) error {
	if header.Typeflag != tar.TypeReg || header.Size > backupManifestCeiling || entries.isManifestSeen {
		return fmt.Errorf("%s holds a second or a malformed %s: %w", entries.archivePath, header.Name,
			ErrNotABackupArchive)
	}
	entries.isManifestSeen = true
	if entries.manifest == nil {
		return nil
	}
	return entries.manifest(io.LimitReader(contents, backupManifestCeiling))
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

// BackupFileSHA256 is the SHA-256 of the file name in the backups directory: a snapshot, whose hash
// a backup's manifest holds. Cancelling ctx ends the reading.
func (directories *Directories) BackupFileSHA256(ctx context.Context, name string) ([sha256.Size]byte, error) {
	return fileSHA256(ctx, directories.backupsDirectory, name)
}

// fileSHA256 is the SHA-256 of the file name in directory.
func fileSHA256(ctx context.Context, directory, name string) (sum [sha256.Size]byte, err error) {
	if nameErr := checkPlainFileName(name); nameErr != nil {
		return sum, nameErr
	}
	root, err := openRoot(directory)
	if err != nil {
		return sum, err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close "+directory, root.Close())) }()
	file, err := root.Open(name)
	if err != nil {
		return sum, fmt.Errorf("open %s: %w", name, err)
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close "+name, file.Close())) }()
	hash := sha256.New()
	if _, err = io.Copy(hash, contextReader{ctx, file}); err != nil {
		return sum, fmt.Errorf("read %s: %w", name, err)
	}
	return [sha256.Size]byte(hash.Sum(nil)), nil
}
