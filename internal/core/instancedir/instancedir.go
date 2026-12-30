// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/errs"
	"github.com/kstenerud/orpheum/pkg/atomics"
)

// The names of the files this package owns in the instance's directories, and the modes it makes
// them with.
const (
	persistentDatabaseName = "persistent.db"
	cacheDatabaseName      = "cache.db"
	directoryMode          = 0o700
	fileMode               = 0o600
)

// TimeLayout is how a file's name says when it was made, in UTC to the second, so the names of one
// kind sort by time: a backup's, a set-aside database's, a report's.
const TimeLayout = "20060102T150405Z"

// SetAsideName is the name persistent.db is set aside under at moment, for SetPersistentDatabaseAside
// (D249 §4).
func SetAsideName(moment time.Time) string {
	return "persistent-set-aside-" + moment.UTC().Format(TimeLayout) + ".db"
}

// ErrNotFound is returned when a persistent or run file, or a stored artwork file, does not exist.
var ErrNotFound = errors.New("file not found")

// Paths are where a core instance's directories are, as its top-level config says (D242 §3).
type Paths struct {
	// Persistent holds what a backup keeps: persistent.db, secret.key and the full config.
	Persistent string
	// Cache holds what can be rebuilt: cache.db and the artwork.
	Cache string
	// Backups is where backups and pre-migration snapshots go, outside Persistent.
	Backups string
	// Run holds what only a running server needs: its lock and the sockets the node reaches it by.
	Run string
	// Restore is where a restore is made and its order kept, beside Persistent, as
	// RestoreDirectoryBeside names it: on the same disk, seen by no node, in no backup
	// (file-picker.md §9.3). The setup code is kept there too (SetupCodeFileName).
	Restore string
}

// PathsIn are the directories an instance keeps inside its own directory, as `orpheum
// default-config` makes them: persistent, cache, backups and run (D242 §3).
func PathsIn(instanceDirectory string) Paths {
	return Paths{
		Persistent: filepath.Join(instanceDirectory, "persistent"), Cache: filepath.Join(instanceDirectory, "cache"),
		Backups: filepath.Join(instanceDirectory, "backups"), Run: filepath.Join(instanceDirectory, "run"),
		Restore: filepath.Join(instanceDirectory, RestoreDirectoryName),
	}
}

// Directories are a core instance's directories (D242 §3), each created on first use with mode
// 0700.
type Directories struct {
	persistentDirectory string
	cacheDirectory      string
	backupsDirectory    string
	runDirectory        string
	restoreDirectory    string
	// freeRoom is how many bytes may still be written on the filesystem holding a directory, which
	// bounds what unpacking a backup writes there (file-picker.md §10); a test sets its own.
	freeRoom func(directory string) (int64, error)
	// rename and removeAll are os.Rename and os.RemoveAll, through which a restore's swap moves and
	// removes directories; a test refuses them as a disk would.
	rename    func(from, to string) error
	removeAll func(path string) error
}

// Open creates the instance's directories if they are missing and refuses a persistent directory on
// a network filesystem, where SQLite's locking cannot be trusted (D31).
func Open(paths Paths) (*Directories, error) {
	for _, directory := range []string{paths.Persistent, paths.Cache, paths.Backups, paths.Run, paths.Restore} {
		if !filepath.IsAbs(directory) {
			return nil, fmt.Errorf("directory %q: want an absolute path", directory)
		}
		if err := os.MkdirAll(directory, directoryMode); err != nil {
			return nil, fmt.Errorf("create directory %s: %w", directory, err)
		}
	}
	if err := refuseNetworkFilesystem(paths.Persistent); err != nil {
		return nil, err
	}
	return &Directories{
		persistentDirectory: paths.Persistent, cacheDirectory: paths.Cache, backupsDirectory: paths.Backups,
		runDirectory: paths.Run, restoreDirectory: paths.Restore, freeRoom: freeRoomOn,
		rename: os.Rename, removeAll: os.RemoveAll,
	}, nil
}

// PersistentDirectory is the directory a backup keeps.
func (directories *Directories) PersistentDirectory() string {
	return directories.persistentDirectory
}

// CacheDirectory is the directory of what can be rebuilt.
func (directories *Directories) CacheDirectory() string {
	return directories.cacheDirectory
}

// PersistentDatabasePath is the path of persistent.db.
func (directories *Directories) PersistentDatabasePath() string {
	return filepath.Join(directories.persistentDirectory, persistentDatabaseName)
}

// CacheDatabasePath is the path of cache.db.
func (directories *Directories) CacheDatabasePath() string {
	return filepath.Join(directories.cacheDirectory, cacheDatabaseName)
}

// DiscardCacheDatabase removes cache.db and its WAL and shared-memory files, which is how a
// cache from before its parts, but the last version kept whole, is replaced (D646). Files already
// gone are not an error.
func (directories *Directories) DiscardCacheDatabase() (err error) {
	root, err := os.OpenRoot(directories.cacheDirectory)
	if err != nil {
		return fmt.Errorf("open the cache directory: %w", err)
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close the cache directory", root.Close())) }()
	for _, name := range []string{cacheDatabaseName + "-wal", cacheDatabaseName + "-shm", cacheDatabaseName} {
		if removeErr := root.Remove(name); removeErr != nil && !errors.Is(removeErr, os.ErrNotExist) {
			return fmt.Errorf("remove %s: %w", filepath.Join(directories.cacheDirectory, name), removeErr)
		}
	}
	return nil
}

// BackupDirectory is where backups and pre-migration snapshots are written.
func (directories *Directories) BackupDirectory() string {
	return directories.backupsDirectory
}

// PersistentDatabaseExists reports whether persistent.db is there.
func (directories *Directories) PersistentDatabaseExists() (bool, error) {
	_, err := os.Stat(directories.PersistentDatabasePath())
	switch {
	case err == nil:
		return true, nil
	case errors.Is(err, os.ErrNotExist):
		return false, nil
	}
	return false, fmt.Errorf("look for %s: %w", directories.PersistentDatabasePath(), err)
}

// ReadPersistentFile reads a file this package keeps directly in the persistent directory.
func (directories *Directories) ReadPersistentFile(name string) ([]byte, error) {
	return readFileIn(directories.persistentDirectory, name)
}

// WritePersistentFile replaces a persistent file atomically, mode 0600: it writes a temporary file
// beside it, syncs it, and renames it into place, so a crash leaves the old file or the new one.
func (directories *Directories) WritePersistentFile(name string, contents []byte) error {
	return writeFileIn(directories.persistentDirectory, name, contents)
}

// RemovePersistentFile removes a persistent file; a file already gone is not an error.
func (directories *Directories) RemovePersistentFile(name string) error {
	return removeFileIn(directories.persistentDirectory, name)
}

// ReadRunFile reads a file this package keeps directly in the run directory: the setup code.
func (directories *Directories) ReadRunFile(name string) ([]byte, error) {
	return readFileIn(directories.runDirectory, name)
}

// WriteRunFile replaces a run file atomically, mode 0600, as WritePersistentFile does.
func (directories *Directories) WriteRunFile(name string, contents []byte) error {
	return writeFileIn(directories.runDirectory, name, contents)
}

// RemoveRunFile removes a run file; a file already gone is not an error.
func (directories *Directories) RemoveRunFile(name string) error {
	return removeFileIn(directories.runDirectory, name)
}

// SetupCodeFileName is the setup code's file, mode 0600, which `orpheum setup-code` prints until the
// first admin is made. It is in the restore directory, which no node is given, not the run directory,
// which every compose file gives the node: a node taken over can neither make the first admin nor
// order a restore onto a new server with it (file-picker.md §9.4).
const SetupCodeFileName = "setup-code"

// ReadSetupCode reads the setup code's file; ErrNotFound when there is none.
func (directories *Directories) ReadSetupCode() ([]byte, error) {
	return readFileIn(directories.restoreDirectory, SetupCodeFileName)
}

// WriteSetupCode replaces the setup code's file atomically, mode 0600, and removes the one an earlier
// release kept in the run directory, which no longer holds the code.
func (directories *Directories) WriteSetupCode(code []byte) error {
	if err := writeFileIn(directories.restoreDirectory, SetupCodeFileName, code); err != nil {
		return err
	}
	return removeFileIn(directories.runDirectory, SetupCodeFileName)
}

// RemoveSetupCode removes the setup code's file, and the one an earlier release kept in the run
// directory; a file already gone is not an error.
func (directories *Directories) RemoveSetupCode() error {
	return errors.Join(removeFileIn(directories.restoreDirectory, SetupCodeFileName),
		removeFileIn(directories.runDirectory, SetupCodeFileName))
}

// WriteFileBeside replaces the file at path atomically, mode 0600, as WriteRunFile does: for a file the
// core keeps outside its instance, the setup code's copy in the deployment directory (D449 §3).
func WriteFileBeside(path string, contents []byte) error {
	return writeFileIn(filepath.Dir(path), filepath.Base(path), contents)
}

// ReadFileBeside reads the file at path, outside the instance: the keys' file beside the backup a
// restore takes (D861 §4). A file not there is ErrNotFound; one larger than fileBesideCeiling,
// which no keys' file is, ErrFileTooLarge, read no further (file-picker.md §9.2).
func ReadFileBeside(path string) (contents []byte, err error) {
	directory, name := filepath.Dir(path), filepath.Base(path)
	if nameErr := checkPlainFileName(name); nameErr != nil {
		return nil, nameErr
	}
	root, err := openRoot(directory)
	if err != nil {
		return nil, err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close "+directory, root.Close())) }()
	file, err := root.Open(name)
	if errors.Is(err, os.ErrNotExist) {
		return nil, fmt.Errorf("%s: %w", path, ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("open %s: %w", path, err)
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close "+path, file.Close())) }()
	contents, err = io.ReadAll(io.LimitReader(file, fileBesideCeiling+1))
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", path, err)
	}
	if len(contents) > fileBesideCeiling {
		return nil, fmt.Errorf("%s: %w", path, ErrFileTooLarge)
	}
	return contents, nil
}

// fileBesideCeiling is the most ReadFileBeside reads: a keys' file holds a few keys and certificates.
const fileBesideCeiling = 1 << 20

// ErrFileTooLarge is a file outside the instance larger than any the core reads there.
var ErrFileTooLarge = errors.New("the file is larger than any the server reads there")

// RemoveFileBeside removes the file at path, which WriteFileBeside wrote; a file already gone is not
// an error.
func RemoveFileBeside(path string) error {
	return removeFileIn(filepath.Dir(path), filepath.Base(path))
}

// readFileIn reads the plain name in directory.
func readFileIn(directory, name string) (contents []byte, err error) {
	if nameErr := checkPlainFileName(name); nameErr != nil {
		return nil, nameErr
	}
	root, err := openRoot(directory)
	if err != nil {
		return nil, err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close "+directory, root.Close())) }()
	contents, err = root.ReadFile(name)
	if errors.Is(err, os.ErrNotExist) {
		return nil, fmt.Errorf("%s: %w", filepath.Join(directory, name), ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", filepath.Join(directory, name), err)
	}
	return contents, nil
}

// writeFileIn replaces the plain name in directory atomically, mode 0600.
func writeFileIn(directory, name string, contents []byte) (err error) {
	if nameErr := checkPlainFileName(name); nameErr != nil {
		return nameErr
	}
	root, err := openRoot(directory)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close "+directory, root.Close())) }()
	if err := atomics.WriteFile(root, name, contents, fileMode); err != nil {
		return fmt.Errorf("write %s: %w", filepath.Join(directory, name), err)
	}
	return nil
}

// removeFileIn removes the plain name in directory; a file already gone is not an error.
func removeFileIn(directory, name string) error {
	if nameErr := checkPlainFileName(name); nameErr != nil {
		return nameErr
	}
	return removeIn(directory, name)
}

// removeTemporaryIn removes the temporary a write cut short left in directory, which
// atomics.TemporaryTarget says temporary is; one already gone is not an error.
func removeTemporaryIn(directory, temporary string) error {
	if _, isTemporary := atomics.TemporaryTarget(temporary); !isTemporary || temporary != filepath.Base(temporary) {
		return fmt.Errorf("file %q: want a write's temporary", temporary)
	}
	return removeIn(directory, temporary)
}

// removeIn removes name, already checked, in directory; a file already gone is not an error.
func removeIn(directory, name string) (err error) {
	root, err := openRoot(directory)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close "+directory, root.Close())) }()
	err = root.Remove(name)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("remove %s: %w", filepath.Join(directory, name), err)
	}
	return nil
}

// BackupFile is one file in the backup directory.
type BackupFile struct {
	Name       string
	SizeBytes  int64
	ModifiedAt time.Time
}

// ListBackups lists the backup directory, newest first.
func (directories *Directories) ListBackups() ([]BackupFile, error) {
	files, err := listRegularFiles(directories.BackupDirectory(), func(string) bool { return true })
	if err != nil {
		return nil, fmt.Errorf("list the backup directory: %w", err)
	}
	return files, nil
}

// ReplacePersistentDatabase moves a restored copy, already written into the persistent directory under
// the name restoredName, into place as persistent.db. The old database's WAL and shared-memory files
// are removed first: a stale WAL beside a different database is replayed into it. The caller
// has already snapshotted the old database.
func (directories *Directories) ReplacePersistentDatabase(restoredName string) (err error) {
	if nameErr := checkPlainFileName(restoredName); nameErr != nil {
		return nameErr
	}
	root, err := openRoot(directories.persistentDirectory)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close the persistent directory", root.Close())) }()
	for _, walFile := range []string{persistentDatabaseName + "-wal", persistentDatabaseName + "-shm"} {
		if err = ignoreMissing(root.Remove(walFile)); err != nil {
			return fmt.Errorf("remove %s: %w", walFile, err)
		}
	}
	if err = root.Rename(restoredName, persistentDatabaseName); err != nil {
		return fmt.Errorf("move %s into place: %w", restoredName, err)
	}
	if err := atomics.SyncDirectory(root); err != nil {
		return fmt.Errorf("make the restored database's move durable: %w", err)
	}
	return nil
}

// SetPersistentDatabaseAside moves persistent.db into the backups directory under the plain name
// asideName, with its WAL beside it as asideName-wal when there is one, and removes its
// shared-memory file, so the next open starts an empty database (D249 §4). It returns the path the
// database was moved to. The caller has closed the database.
func (directories *Directories) SetPersistentDatabaseAside(asideName string) (string, error) {
	if err := checkPlainFileName(asideName); err != nil {
		return "", err
	}
	aside := filepath.Join(directories.backupsDirectory, asideName)
	for _, moved := range []struct{ from, to string }{
		{persistentDatabaseName + "-wal", aside + "-wal"},
		{persistentDatabaseName, aside},
	} {
		from := filepath.Join(directories.persistentDirectory, moved.from)
		if err := ignoreMissing(os.Rename(from, moved.to)); err != nil {
			return "", fmt.Errorf("move %s to %s: %w", from, moved.to, err)
		}
	}
	shm := filepath.Join(directories.persistentDirectory, persistentDatabaseName+"-shm")
	if err := ignoreMissing(os.Remove(shm)); err != nil {
		return "", fmt.Errorf("remove %s: %w", shm, err)
	}
	return aside, nil
}

// PersistentPath is the path of a persistent file, for a caller that must hand a path to SQLite (a
// restored copy written by VACUUM INTO). It refuses anything but a plain name.
func (directories *Directories) PersistentPath(name string) (string, error) {
	if err := checkPlainFileName(name); err != nil {
		return "", err
	}
	return filepath.Join(directories.persistentDirectory, name), nil
}

// ErrNotAPlainName is a file's name that is not a plain one: empty, a path, or hidden.
var ErrNotAPlainName = errors.New("want a plain file name")

// checkPlainFileName refuses a name that is not a plain file name. An os.Root already keeps every
// operation inside its directory; this also keeps out hidden and temporary names.
func checkPlainFileName(name string) error {
	if name == "" || name != filepath.Base(name) || strings.HasPrefix(name, ".") {
		return fmt.Errorf("file %q: %w", name, ErrNotAPlainName)
	}
	return nil
}

// openRoot opens directory as an os.Root.
func openRoot(directory string) (*os.Root, error) {
	root, err := os.OpenRoot(directory)
	if err != nil {
		return nil, fmt.Errorf("open %s: %w", directory, err)
	}
	return root, nil
}

func ignoreMissing(err error) error {
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}
