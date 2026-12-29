// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/core/certificate"
	"github.com/kstenerud/orpheum/internal/core/identity"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
)

// timestampLayout names backups so they sort by when they were taken.
const timestampLayout = instancedir.TimeLayout

// archiveSuffix ends every backup's name: a gzipped tar of the persistent directory (D242 §5).
const archiveSuffix = ".tar.gz"

// persistentDatabaseName is the database's name in the persistent directory, which a database
// snapshot alone restores.
const persistentDatabaseName = "persistent.db"

// restoringName is where a restore writes its database before moving it into place.
const restoringName = "persistent.db.restoring"

// inspectingName is where a restore's plan puts the backup's database, in the run directory, to
// read its schema without changing anything the instance keeps.
const inspectingName = "restore-inspecting.db"

// ErrNoKeyToInclude is a backup asked to include secret.key on an instance that has none yet.
var ErrNoKeyToInclude = errors.New("there is no secret.key to include; the server writes one at its first start")

// Written is a backup made: where it is, and whether it holds the server's keys; and, when a backup
// copies folder is kept, its copy there, which holds no keys, and whether the keys' file beside it was
// written, which it is once an admin chose its password (D861 §4), or why either was not. A copy that
// fails costs nothing else: the backup stands.
type Written struct {
	Path        string
	IncludesKey bool
	// CopyPath is the copy's path, empty when none was written; CopyErr why one asked for, or the keys'
	// file beside it, was not; IsKeysFileWritten whether the keys' file was.
	CopyPath          string
	CopyErr           error
	IsKeysFileWritten bool
}

// Write backs the persistent directory up into the backups directory: a tarball of its files, its
// database a VACUUM INTO snapshot, safe beside a live writer (D242 §5, D77). The server's keys are
// left out unless includeKey asks for them, for moving to another machine: secret.key, whoever holds
// which holds the secrets (D194 §4); and the identity key and the certificates' and ACME account's
// private keys, whoever holds which can pass for the server (D289 §2). A backup kept them all but
// secret.key in plain text, a scheduled one too (the second audit's T1, 2026-10-13).
func Write(
	ctx context.Context, database *store.Database, directories *instancedir.Directories, now time.Time, includeKey bool,
) (Written, error) {
	return write(ctx, database, directories, backupStem(now), includeKey, nil)
}

// backupStem names the backup made at now, and its copy.
func backupStem(now time.Time) string {
	return backupStemPrefix + now.UTC().Format(timestampLayout)
}

// copier makes the snapshot of the database a backup holds: store.Database.BackupInto.
type copier interface {
	BackupInto(ctx context.Context, path string) error
}

// write writes the backup stem.tar.gz, as Write says, its database's snapshot made by database; and,
// when copies is not nil, its copy of the same name there, from the same snapshot, without the server's
// keys, whatever the backup holds: they go beside it, sealed by a password, or not at all (D861 §4).
func write(
	ctx context.Context, database copier, directories *instancedir.Directories, stem string, includeKey bool,
	copies *instancedir.BackupCopies,
) (written Written, err error) {
	leftOut := serverKeys()
	if includeKey {
		if _, err = directories.ReadPersistentFile(secrets.KeyFileName); errors.Is(err, instancedir.ErrNotFound) {
			return Written{}, ErrNoKeyToInclude
		} else if err != nil {
			return Written{}, err
		}
		leftOut = neverBackedUp()
	}
	snapshotName := stem + ".snapshot.sqlite"
	snapshotPath, err := directories.BackupPath(snapshotName)
	if err != nil {
		return Written{}, err
	}
	if backupErr := database.BackupInto(ctx, snapshotPath); backupErr != nil {
		// A copy refused or cut short is removed, whatever ended it: one whose check a stop cancelled
		// was left, and `orpheum backup` in the same second could not take its name (cmd/orpheum's
		// canary, 2026-10-26). One there before this backup began is another's, and stays.
		if !errors.Is(backupErr, store.ErrCopyExists) {
			backupErr = errors.Join(backupErr, directories.RemoveBackupFile(snapshotName))
		}
		return Written{}, backupErr
	}
	defer func() { err = errors.Join(err, directories.RemoveBackupFile(snapshotName)) }()
	name := stem + archiveSuffix
	if archiveErr := directories.WriteBackupArchive(name, snapshotName, leftOut); archiveErr != nil {
		return Written{}, archiveErr
	}
	path, err := directories.BackupPath(name)
	written = Written{Path: path, IncludesKey: includeKey}
	if copies != nil {
		written.CopyErr = directories.WriteBackupCopy(copies, name, snapshotName, serverKeys())
		if written.CopyErr == nil {
			written.CopyPath = filepath.Join(copies.Directory(), name)
		}
	}
	return written, err
}

// serverKeys are the files a backup leaves out unless asked for them: the key that seals the secrets
// and the two a rotation of it keeps beside it, the core's identity key and the one a re-key holds
// pending, and the certificates' and ACME account's private keys.
func serverKeys() []string {
	keys := append([]string{
		secrets.KeyFileName, secrets.PendingKeyFileName, secrets.PreviousKeyFileName,
		identity.KeyFileName, identity.PendingKeyFileName,
	}, certificate.PrivateFileNames()...)
	return append(keys, neverBackedUp()...)
}

// neverBackedUp are the files no backup holds, even one asked for the keys: the installation id, so a
// copy restored on another machine is another installation, which its discovery admits only after the
// last holder of the realm has had its window to come back (D437 §5).
func neverBackedUp() []string {
	return []string{identity.InstallationFileName}
}

// ErrNewerBackup is returned for a backup a newer release made that this binary cannot use.
var ErrNewerBackup = errors.New("the backup was made by a newer release")

// Plan is what a restore would do, said before it does anything (backup-restore.md, Restore).
type Plan struct {
	SourcePath string
	// ChosenFrom is the folder a restore was asked for, whose newest backup SourcePath is; empty when
	// it was asked for a file.
	ChosenFrom  string
	SourceState store.SchemaState
	// RestoredFiles are the files the backup holds, by their names in the persistent directory.
	RestoredFiles []string
	// IsDatabaseOnly is a source that is a database snapshot alone, as the migration runner keeps
	// before it migrates, not a backup: it replaces persistent.db and nothing else.
	IsDatabaseOnly           bool
	TargetDirectory          string
	ReplacesExistingDatabase bool   // a persistent.db is there and will be replaced
	SnapshotPath             string // where what is replaced is kept, if anything is
	InstallsKey              bool
	BinarySchemaVersion      int
	// KeysFilePath is the keys' file beside a backup that holds no secret.key, empty when there is none;
	// keys are what it held, once OpenKeys opened it with its password (D861 §4).
	KeysFilePath string
	keys         map[string][]byte
}

// Describe says, in sentences, what the plan will do.
func (plan Plan) Describe() string {
	var text strings.Builder
	if plan.ChosenFrom != "" {
		fmt.Fprintf(&text, "The newest backup in %s is %s.\n", plan.ChosenFrom, filepath.Base(plan.SourcePath))
	}
	fmt.Fprintf(&text, "Restore %s (schema %d) into %s: %s.\n", plan.SourcePath, plan.SourceState.Version,
		plan.TargetDirectory, strings.Join(plan.RestoredFiles, ", "))
	if plan.ReplacesExistingDatabase {
		fmt.Fprintf(&text, "What is there now is replaced; a backup of it, key and all, is kept first as %s.\n",
			plan.SnapshotPath)
	} else {
		text.WriteString("There is no database there now; nothing is replaced.\n")
	}
	if plan.SourceState.Version < plan.BinarySchemaVersion {
		fmt.Fprintf(&text, "The backup is older than this release and is migrated from schema %d to %d on the "+
			"next start.\n", plan.SourceState.Version, plan.BinarySchemaVersion)
	}
	switch {
	case plan.InstallsKey:
		text.WriteString("The backup holds secret.key, which is installed, so sealed secrets open as before.\n")
	case plan.KeysFilePath != "":
		fmt.Fprintf(&text, "Beside it is the server's keys' file, %s, sealed by the password an admin chose for it: "+
			"with the password, the server's keys are installed, so sealed secrets open as before; without it, "+
			"this machine's keys, or new ones, are used: sealed secrets from a backup made elsewhere show "+
			"\"needs re-entering\" and the server is issued a new certificate.\n",
			plan.KeysFilePath)
	default:
		text.WriteString("The backup holds no secret.key: this machine's, or a new one, is used. Sealed secrets " +
			"from a backup made elsewhere show \"needs re-entering\"; nothing else is lost.\n")
	}
	return text.String()
}

// MakePlan checks a backup and says what restoring it would do, changing nothing the instance
// keeps: it reads the backup's database from a copy in the run directory, and removes it.
func MakePlan(
	ctx context.Context, directories *instancedir.Directories, sourcePath string, now time.Time,
) (Plan, error) {
	sourcePath, chosenFrom, err := newestIfFolder(sourcePath)
	if err != nil {
		return Plan{}, err
	}
	source, err := inspectSource(ctx, directories, sourcePath)
	if err != nil {
		return Plan{}, err
	}
	inspected := source.inspected
	binaryVersion, err := store.SchemaVersion()
	if err != nil {
		return Plan{}, err
	}
	if !inspected.State.UsableBy(binaryVersion) {
		return Plan{}, fmt.Errorf("%s is at schema %d and needs schema %d or newer; this release understands %d: %w",
			sourcePath, inspected.State.Version, inspected.State.CompatibleVersion, binaryVersion, ErrNewerBackup)
	}
	if err = store.RefuseBeforeBaseline(inspected.State); err != nil {
		return Plan{}, fmt.Errorf("%s cannot be restored by this release: %w", sourcePath, err)
	}
	databaseExists, err := directories.PersistentDatabaseExists()
	if err != nil {
		return Plan{}, err
	}
	plan := Plan{
		SourcePath: sourcePath, ChosenFrom: chosenFrom, SourceState: inspected.State, RestoredFiles: source.names,
		IsDatabaseOnly:  source.isDatabaseOnly,
		TargetDirectory: directories.PersistentDirectory(), ReplacesExistingDatabase: databaseExists,
		InstallsKey: slices.Contains(source.names, secrets.KeyFileName), BinarySchemaVersion: binaryVersion,
	}
	if !plan.InstallsKey && !plan.IsDatabaseOnly {
		if plan.KeysFilePath, _, err = keysFileBeside(sourcePath); err != nil {
			return Plan{}, err
		}
	}
	if databaseExists {
		plan.SnapshotPath, err = directories.BackupPath(preRestoreStem(now) + archiveSuffix)
	}
	return plan, err
}

// ErrNoBackupInFolder is a restore asked for a folder that holds no backup the server made.
var ErrNoBackupInFolder = errors.New("the folder holds no backup the server made (backup-<time>.tar.gz)")

// newestIfFolder is the restore's source: sourcePath, a file, as it is; or, when it is a folder, its
// newest backup by its name's time, with the folder it was chosen from.
func newestIfFolder(sourcePath string) (chosen, chosenFrom string, err error) {
	names, isFolder, err := instancedir.ListIfFolder(sourcePath)
	if err != nil || !isFolder {
		return sourcePath, "", err
	}
	backups := madeByTheServer(names)
	if len(backups) == 0 {
		return "", "", fmt.Errorf("%s: %w", sourcePath, ErrNoBackupInFolder)
	}
	slices.Sort(backups)
	return filepath.Join(sourcePath, backups[len(backups)-1]), sourcePath, nil
}

// inspectedSource is what a restore's source holds: its files, by their names in the persistent
// directory, its database's schema, and whether it is a database snapshot alone.
type inspectedSource struct {
	names          []string
	inspected      store.BackupDescription
	isDatabaseOnly bool
}

// inspectSource reads what a restore's source holds: a backup, or a database snapshot alone, as the
// migration runner keeps before it migrates (pre-migrate-vN.sqlite). A backup's database is read
// from a copy in the run directory, removed after.
func inspectSource(
	ctx context.Context, directories *instancedir.Directories, sourcePath string,
) (source inspectedSource, err error) {
	names, archiveErr := instancedir.ListBackupArchive(ctx, sourcePath)
	if errors.Is(archiveErr, instancedir.ErrNotABackupArchive) {
		inspected, inspectErr := store.InspectBackup(ctx, sourcePath)
		if inspectErr != nil {
			return source, fmt.Errorf("%s is neither a backup nor a database snapshot: %w",
				sourcePath, errors.Join(archiveErr, inspectErr))
		}
		return inspectedSource{names: []string{persistentDatabaseName}, inspected: inspected, isDatabaseOnly: true},
			nil
	}
	if archiveErr != nil {
		return source, archiveErr
	}
	inspecting, err := directories.ExtractBackupDatabase(ctx, sourcePath, inspectingName)
	if err != nil {
		return source, err
	}
	defer func() { err = errors.Join(err, directories.RemoveRunFile(inspectingName)) }()
	source = inspectedSource{names: names}
	source.inspected, err = store.InspectBackup(ctx, inspecting)
	return source, err
}

// preRestoreStem names the backup a restore keeps of what it replaces.
func preRestoreStem(now time.Time) string {
	return "pre-restore-" + now.UTC().Format(timestampLayout)
}

// Restore carries out a plan, with the server stopped: it takes the instance's lock, keeps a
// backup of what it replaces, key and all, and writes the backup's files into the persistent
// directory, and then the keys the plan's keys' file held, when OpenKeys opened it (D861 §4). An older
// backup is migrated by the ordinary runner on the next start; one below the baseline, which the
// runner cannot migrate, MakePlan has already refused (D228).
func Restore(
	ctx context.Context, directories *instancedir.Directories, plan Plan, now time.Time, options store.OpenOptions,
) (err error) {
	lock, err := directories.LockInstance()
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, lock.Release()) }()
	if plan.ReplacesExistingDatabase {
		if keepErr := keepWhatIsReplaced(ctx, directories, now, options); keepErr != nil {
			return keepErr
		}
	}
	if !plan.IsDatabaseOnly {
		err = directories.RestorePersistentFromArchive(ctx, plan.SourcePath, restoringName)
		if err != nil || plan.keys == nil {
			return err
		}
		return installKeys(directories, plan.keys)
	}
	return restoreDatabaseOnly(ctx, directories, plan.SourcePath)
}

// restoreDatabaseOnly replaces the database with a snapshot of one; the config and the key stay as
// they are.
func restoreDatabaseOnly(ctx context.Context, directories *instancedir.Directories, snapshotPath string) error {
	if err := directories.RemovePersistentFile(restoringName); err != nil {
		return err
	}
	restoringPath, err := directories.PersistentPath(restoringName)
	if err != nil {
		return err
	}
	if err := store.CopyBackup(ctx, snapshotPath, restoringPath); err != nil {
		return err
	}
	return directories.ReplacePersistentDatabase(restoringName)
}

// keepWhatIsReplaced backs the persistent directory up, key and all, before a restore replaces it.
func keepWhatIsReplaced(
	ctx context.Context, directories *instancedir.Directories, now time.Time, options store.OpenOptions,
) (err error) {
	database, err := store.Open(ctx, directories.PersistentDatabasePath(), options)
	if err != nil {
		return fmt.Errorf("open the database being replaced, to keep a copy: %w", err)
	}
	defer func() { err = errors.Join(err, database.Close()) }()
	// The key goes in too, when there is one: a backup that holds a key replaces it, and the copy
	// kept is this machine's own.
	_, keyErr := directories.ReadPersistentFile(secrets.KeyFileName)
	if keyErr != nil && !errors.Is(keyErr, instancedir.ErrNotFound) {
		return keyErr
	}
	if _, err = write(ctx, database, directories, preRestoreStem(now), keyErr == nil, nil); err != nil {
		return fmt.Errorf("keep what is being replaced: %w", err)
	}
	return nil
}

// Service makes backups of the running server's instance from the admin interface, one at a time
// (D242 §5), and lists them.
type Service struct {
	database    *store.Database
	directories *instancedir.Directories
	clock       clock.Clock

	// mutex makes one backup at a time: two in the same second would share a name.
	mutex sync.Mutex

	// queue and settings are where backups are asked for as jobs and their schedule read
	// (UseQueue); nil until the server's queue is made.
	queue    Queue
	settings Settings
	// commits counts the database's commits (store.Database.Commits), and commitsAtBackup was it
	// when the last backup began, so a scheduled one is skipped when nothing changed (D305 §2);
	// hasBackedUp is whether this server made one since it started. Guarded by mutex.
	commits         func() int64
	commitsAtBackup int64
	hasBackedUp     bool

	// copies is the backup copies folder each backup is copied to, nil for none (KeepCopiesIn);
	// hasPeople says whether the server has anyone yet, and logger hears of a copy that fails.
	copies    *instancedir.BackupCopies
	hasPeople func(ctx context.Context) (bool, error)
	logger    *slog.Logger
	// copyMutex guards copyCause, why the last copy failed, empty after one written, so each cause
	// is logged once, and copyFailure, that failure's whole text, which Updates and backups shows (D595 §8).
	copyMutex   sync.Mutex
	copyCause   string
	copyFailure string
	// keys seals the keys' file written beside each copy, once an admin chose its password; nil for none
	// (SealKeysWith, D861 §4).
	keys KeysSealer
}

// NewService returns the backup service of the server whose database and directories these are.
func NewService(database *store.Database, directories *instancedir.Directories, clockSource clock.Clock) *Service {
	service := &Service{database: database, directories: directories, clock: clockSource}
	if database != nil {
		service.commits = database.Commits
	}
	return service
}

// Make writes a backup now, as Write says.
func (service *Service) Make(ctx context.Context, includeKey bool) (Written, error) {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	var commitsAtStart int64
	if service.commits != nil {
		commitsAtStart = service.commits() // what commits while it copies is a change since
	}
	copies := service.copiesFor(ctx)
	written, err := write(ctx, service.database, service.directories, backupStem(service.clock.Now()), includeKey,
		copies)
	if err == nil {
		service.commitsAtBackup, service.hasBackedUp = commitsAtStart, true
		if copies != nil {
			if written.CopyErr == nil {
				written.IsKeysFileWritten, written.CopyErr = service.writeKeysFile(ctx, copies)
			}
			service.sayCopy(ctx, written.CopyErr)
		}
	}
	return written, err
}

// KeepCopiesIn has every backup the service makes copied to copies, without the server's keys, which
// go beside them sealed by a password once an admin chooses one (D861 §4), once anyone uses the
// server, as hasPeople says: a copy of a server nobody has set up keeps nothing, and would be the
// newest a restore from the folder takes after a fresh install. A
// copy that fails is logged on logger, once for each cause. Set before the server answers requests.
func (service *Service) KeepCopiesIn(
	copies *instancedir.BackupCopies, hasPeople func(ctx context.Context) (bool, error), logger *slog.Logger,
) {
	service.copies, service.hasPeople, service.logger = copies, hasPeople, logger
}

// copiesFor is where the backup being made is copied to: the copies folder, or nil for none, or while
// the server has no one. A count that fails copies: a copy too many loses nothing.
func (service *Service) copiesFor(ctx context.Context) *instancedir.BackupCopies {
	if service.copies == nil || service.hasPeople == nil {
		return service.copies
	}
	if hasPeople, err := service.hasPeople(ctx); err == nil && !hasPeople {
		return nil
	}
	return service.copies
}

// sayCopy keeps whether the last copy failed, and why, for CopyFailure, and logs a copy that failed,
// once for each cause, the innermost error's (the folder missing, full or read-only), and that copies
// are written again after one did.
func (service *Service) sayCopy(ctx context.Context, err error) {
	service.copyMutex.Lock()
	defer service.copyMutex.Unlock()
	if err == nil {
		if service.copyCause != "" && service.logger != nil {
			service.logger.InfoContext(ctx, "backup copies are written again",
				slogx.EventKey, "backupWritesRecovered", "folder", service.copies.Directory())
		}
		service.copyCause, service.copyFailure = "", ""
		return
	}
	service.copyFailure = err.Error()
	cause := innermost(err).Error()
	if cause == service.copyCause {
		return
	}
	service.copyCause = cause
	if service.logger == nil {
		return
	}
	service.logger.WarnContext(ctx, "a backup's copy could not be written or removed; the backup itself stands, "+
		"and this is said again only for another cause", slogx.EventKey, "backupCopyFailed",
		"folder", service.copies.Directory(), "err", err)
}

// innermost is the error err wraps at its end, its first where it joins several.
func innermost(err error) error {
	for {
		var next error
		switch wrapping := err.(type) { //nolint:errorlint // walks the chain itself
		case interface{ Unwrap() []error }:
			if joined := wrapping.Unwrap(); len(joined) > 0 {
				next = joined[0]
			}
		case interface{ Unwrap() error }:
			next = wrapping.Unwrap()
		}
		if next == nil {
			return err
		}
		err = next
	}
}

// Directory is where the backups are.
func (service *Service) Directory() string {
	return service.directories.BackupDirectory()
}

// CopiesDirectory is the backup copies folder each backup is also written to, without the server's keys,
// as the server sees it; empty when there is none (D595 §1).
func (service *Service) CopiesDirectory() string {
	if service.copies == nil {
		return ""
	}
	return service.copies.Directory()
}

// CopyFailure is why the last copy into the backup copies folder could not be written or removed,
// empty when it was or none was tried since the server started (D595 §8).
func (service *Service) CopyFailure() string {
	service.copyMutex.Lock()
	defer service.copyMutex.Unlock()
	return service.copyFailure
}

// List lists the backups directory, newest first: the backups, and the copies kept before a
// restore or a migration.
func (service *Service) List() ([]instancedir.BackupFile, error) {
	return service.directories.ListBackups()
}
