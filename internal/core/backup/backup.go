// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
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
	"github.com/kstenerud/orpheum/internal/platform/localtime"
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
// secret.key in plain text, a scheduled one too (the second audit's T1, 2026-10-13). Its name says
// now in zone, the server's (web-restore.md §5).
func Write(
	ctx context.Context, database *store.Database, directories *instancedir.Directories, now time.Time,
	zone localtime.Zone, includeKey bool,
) (Written, error) {
	return write(ctx, database, directories, writing{
		kind: KindByAdmin, madeAt: now, zone: zone, includeKey: includeKey,
	})
}

// writing is how write makes a backup: its kind and when, in the server's zone, which its name says,
// whether it holds the server's keys themselves, the copies folder it is copied to, nil for none, and
// what seals the keys inside it, nil for none (web-restore.md §5).
type writing struct {
	kind       string
	madeAt     time.Time
	zone       localtime.Zone
	includeKey bool
	copies     *instancedir.BackupCopies
	sealer     KeysSealer
}

// freeStem is backupStem's name for a backup of kind made at madeAt that no backup in the backups
// directory holds. A snapshot of another backup being made under it is still refused, as
// store.ErrCopyExists, and left alone.
func freeStem(directories *instancedir.Directories, kind string, madeAt localtime.Time) (string, error) {
	existing, err := directories.ListBackups()
	if err != nil {
		return "", err
	}
	return backupStem(kind, madeAt, func(name string) bool {
		return slices.ContainsFunc(existing, func(file instancedir.BackupFile) bool { return file.Name == name })
	}), nil
}

// copier makes the snapshot of the database a backup holds: store.Database.BackupInto.
type copier interface {
	BackupInto(ctx context.Context, path string) error
}

// write writes a backup as Write says, named for its kind and time (backupStem), its database's
// snapshot made by database, its manifest first (manifest.go); and, when how.copies is not nil, its
// copy of the same name there, from the same snapshot, without the server's keys themselves, whatever
// the backup holds: they go inside it sealed by a password, and beside it, or not at all (D861 §4,
// D864 §2).
func write(
	ctx context.Context, database copier, directories *instancedir.Directories, how writing,
) (written Written, err error) {
	leftOut := serverKeys()
	includeKey, copies := how.includeKey, how.copies
	if includeKey {
		if _, err = directories.ReadPersistentFile(secrets.KeyFileName); errors.Is(err, instancedir.ErrNotFound) {
			return Written{}, ErrNoKeyToInclude
		} else if err != nil {
			return Written{}, err
		}
		leftOut = neverBackedUp()
	}
	stem, err := freeStem(directories, how.kind, how.zone.Of(how.madeAt))
	if err != nil {
		return Written{}, err
	}
	snapshotName := stem + instancedir.SnapshotSuffix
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
	manifest, err := makeManifest(ctx, directories, snapshotName, how)
	if err != nil {
		return Written{}, err
	}
	name := stem + archiveSuffix
	if archiveErr := directories.WriteBackupArchive(name, snapshotName, leftOut, manifest); archiveErr != nil {
		return Written{}, archiveErr
	}
	path, err := directories.BackupPath(name)
	written = Written{Path: path, IncludesKey: includeKey}
	if copies != nil {
		written.CopyErr = directories.WriteBackupCopy(copies, name, snapshotName, serverKeys(), manifest)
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
	// HasKeysInside is a backup holding the server's keys sealed by the backups password, inside it,
	// for its own database alone (web-restore.md §5); keysInside are they, and databaseSHA256 the hash
	// of the database the plan read, which they must name.
	HasKeysInside  bool
	keysInside     []byte
	databaseSHA256 [sha256.Size]byte
	// keysForDatabase is the database the opened keys were sealed for, when they name one: the restore's
	// copy must hold it.
	keysForDatabase *[sha256.Size]byte
	// MadeHere is the kind of backup a mark this server's key made says it is, empty when it can't be
	// checked that this server made it: another server's, one planted or altered, one made before the
	// mark, or a database alone (file-picker.md §10). It warns; it refuses nothing.
	MadeHere string
	// IsReachChanged is a restore after which the server is reached at other names or ports than now,
	// by the config and network settings it restores; RestoredAddress is the address to open then,
	// empty when they name none (file-picker.md §9.3).
	IsReachChanged  bool
	RestoredAddress string
	// AdministersFromAway is the restored database's setting shouldAdministerFromAway (D866): off, an
	// admin away from home administers nothing until at home.
	AdministersFromAway bool
}

// NeedsKeysPassword says whether the backup's keys, sealed inside it or in the keys' file beside it,
// open with the backups password (OpenKeys).
func (plan Plan) NeedsKeysPassword() bool {
	return plan.HasKeysInside || plan.KeysFilePath != ""
}

// MadeBy says who made the backup, as far as its mark proves it (file-picker.md §9.1, §10).
func (plan Plan) MadeBy() string {
	switch plan.MadeHere {
	case KindHourly:
		return "This server, by itself"
	case KindByAdmin:
		return "An admin, on this server"
	case KindBeforeRestore:
		return "This server, before a restore"
	default:
		return "It can't be checked that this server made it"
	}
}

// Describe says, in sentences, what the plan will do.
func (plan Plan) Describe() string {
	var text strings.Builder
	if plan.ChosenFrom != "" {
		fmt.Fprintf(&text, "The newest backup in %s is %s.\n", plan.ChosenFrom, filepath.Base(plan.SourcePath))
	}
	fmt.Fprintf(&text, "Restore %s (schema %d) into %s: %s.\n", plan.SourcePath, plan.SourceState.Version,
		plan.TargetDirectory, strings.Join(plan.RestoredFiles, ", "))
	fmt.Fprintf(&text, "Made by: %s.\n", plan.MadeBy())
	if plan.ReplacesExistingDatabase {
		fmt.Fprintf(&text, "What is there now is replaced; a backup of it, key and all, is kept first as %s.\n",
			plan.SnapshotPath)
	} else {
		text.WriteString("There is no database there now; nothing is replaced.\n")
	}
	if plan.SourceState.Version < plan.BinarySchemaVersion {
		fmt.Fprintf(&text, "The backup is older than this release and is migrated from schema %d to %d as it "+
			"is restored.\n", plan.SourceState.Version, plan.BinarySchemaVersion)
	}
	text.WriteString("Every sign-in the backup kept is ended: everyone signs in again (a node's and a relay's " +
		"pairing stays).\n")
	switch {
	case plan.InstallsKey:
		text.WriteString("The backup holds secret.key, which is installed, so sealed secrets open as before.\n")
	case plan.HasKeysInside:
		text.WriteString("It holds the server's keys, sealed by the password an admin chose for them: with the " +
			"password, they are installed, so sealed secrets open as before; without it, this machine's keys, or " +
			"new ones, are used: sealed secrets from a backup made elsewhere show \"needs re-entering\" and the " +
			"server is issued a new certificate.\n")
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
// keeps: it reads the backup's database from a copy in the restore directory, and removes it. Names
// are read and written in zone, the server's (web-restore.md §5).
func MakePlan(
	ctx context.Context, directories *instancedir.Directories, sourcePath string, now time.Time,
	zone localtime.Zone,
) (Plan, error) {
	return makePlan(ctx, directories, sourcePath, rand.Text(), now, zone)
}

// makePlan is MakePlan, the backup's database copied under inspectionID's name: a check's id, so that
// its copy goes with the check's (file-picker.md §9.2).
func makePlan(
	ctx context.Context, directories *instancedir.Directories, sourcePath, inspectionID string, now time.Time,
	zone localtime.Zone,
) (Plan, error) {
	sourcePath, chosenFrom, err := newestIfFolder(sourcePath, zone)
	if err != nil {
		return Plan{}, err
	}
	source, err := inspectSource(ctx, directories, sourcePath, inspectionID)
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
		MadeHere: source.madeHere, databaseSHA256: source.databaseSHA256,
		AdministersFromAway: source.administersFromAway,
	}
	if reachErr := planReach(ctx, directories, &plan); reachErr != nil {
		return Plan{}, reachErr
	}
	if !plan.InstallsKey && len(source.manifest.Keys) > 0 {
		plan.HasKeysInside, plan.keysInside = true, source.manifest.Keys
	}
	if !plan.InstallsKey && !plan.IsDatabaseOnly {
		if plan.KeysFilePath, _, err = keysFileBeside(sourcePath); err != nil {
			return Plan{}, err
		}
	}
	if databaseExists {
		stem, stemErr := freeStem(directories, KindBeforeRestore, zone.Of(now))
		if stemErr != nil {
			return Plan{}, stemErr
		}
		plan.SnapshotPath, err = directories.BackupPath(stem + archiveSuffix)
	}
	return plan, err
}

// ErrNoBackupInFolder is a restore asked for a folder that holds no backup the server made.
var ErrNoBackupInFolder = errors.New("the folder holds no backup the server made (backup-<time>.tar.gz)")

// newestIfFolder is the restore's source: sourcePath, a file, as it is; or, when it is a folder, its
// newest backup by its name's time, with the folder it was chosen from.
func newestIfFolder(sourcePath string, zone localtime.Zone) (chosen, chosenFrom string, err error) {
	names, isFolder, err := instancedir.ListIfFolder(sourcePath)
	if err != nil || !isFolder {
		return sourcePath, "", err
	}
	backups := madeByTheServer(names)
	if len(backups) == 0 {
		return "", "", fmt.Errorf("%s: %w", sourcePath, ErrNoBackupInFolder)
	}
	return filepath.Join(sourcePath, newestFirst(backups, zone)[0]), sourcePath, nil
}

// inspectedSource is what a restore's source holds: its files, by their names in the persistent
// directory, its database's schema and SHA-256, whether it is a database snapshot alone, its manifest,
// and the kind this server's mark says it is, empty when none of its keys made the mark.
type inspectedSource struct {
	names          []string
	inspected      store.BackupDescription
	isDatabaseOnly bool
	databaseSHA256 [sha256.Size]byte
	manifest       manifest
	madeHere       string
	// administersFromAway is its database's setting shouldAdministerFromAway (D866).
	administersFromAway bool
}

// inspectSource reads what a restore's source holds: a backup, or a database snapshot alone, as the
// migration runner keeps before it migrates (pre-migrate-vN.sqlite). A backup's database is read
// from a copy in the restore directory under inspectionID's name, removed after.
func inspectSource(
	ctx context.Context, directories *instancedir.Directories, sourcePath, inspectionID string,
) (source inspectedSource, err error) {
	names, archiveErr := instancedir.ListBackupArchive(ctx, sourcePath)
	if errors.Is(archiveErr, instancedir.ErrNotABackupArchive) {
		inspected, inspectErr := store.InspectBackup(ctx, sourcePath)
		if inspectErr != nil {
			return source, fmt.Errorf("%s is neither a backup nor a database snapshot: %w",
				sourcePath, errors.Join(archiveErr, inspectErr))
		}
		isOn, settingErr := administersFromAway(ctx, sourcePath)
		return inspectedSource{
			names: []string{persistentDatabaseName}, inspected: inspected, isDatabaseOnly: true,
			administersFromAway: isOn,
		}, settingErr
	}
	if archiveErr != nil {
		return source, archiveErr
	}
	inspecting, err := directories.ExtractBackupDatabase(ctx, sourcePath, inspectionID)
	if err != nil {
		return source, err
	}
	defer func() { err = errors.Join(err, directories.RemoveInspection(inspectionID)) }()
	source = inspectedSource{names: names}
	if source.inspected, err = store.InspectBackup(ctx, inspecting); err != nil {
		return source, err
	}
	if source.databaseSHA256, err = directories.InspectionSHA256(ctx, inspectionID); err != nil {
		return source, err
	}
	if source.administersFromAway, err = administersFromAway(ctx, inspecting); err != nil {
		return source, err
	}
	read, isRead, err := readManifest(ctx, sourcePath)
	if err != nil || !isRead {
		return source, err
	}
	source.manifest = read
	source.madeHere, err = madeHere(directories, read, source.databaseSHA256)
	return source, err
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
	ctx context.Context, directories *instancedir.Directories, now time.Time, zone localtime.Zone,
	options store.OpenOptions,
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
	if _, err = write(ctx, database, directories, writing{
		kind: KindBeforeRestore, madeAt: now, zone: zone, includeKey: keyErr == nil,
	}); err != nil {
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
	// checkMutex makes one check of a backup for a restore at a time, and guards check, the one the
	// server holds, nil for none (CheckBackup).
	checkMutex sync.Mutex
	check      *heldCheck
	// makingMutex guards making, the check being made, nil when none is: the next check ends it, so a
	// tab closed on a check locks no one out (file-picker.md §9.2).
	makingMutex sync.Mutex
	making      *checkMakingNow
	// copyForCheck copies a backup for a check, instancedir.Directories.CopyForCheck when nil; a test
	// sets one that waits.
	copyForCheck func(ctx context.Context, folder, name, keysName, checkID string) (instancedir.CheckCopy, error)
}

// NewService returns the backup service of the server whose database and directories these are.
func NewService(database *store.Database, directories *instancedir.Directories, clockSource clock.Clock) *Service {
	service := &Service{database: database, directories: directories, clock: clockSource}
	if database != nil {
		service.commits = database.Commits
	}
	return service
}

// Make writes an admin's backup now, as Write says.
func (service *Service) Make(ctx context.Context, includeKey bool) (Written, error) {
	return service.makeOf(ctx, KindByAdmin, includeKey)
}

// makeOf writes a backup of kind now, as Write says, its keys sealed inside once an admin chose their
// password.
func (service *Service) makeOf(ctx context.Context, kind string, includeKey bool) (Written, error) {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	var commitsAtStart int64
	if service.commits != nil {
		commitsAtStart = service.commits() // what commits while it copies is a change since
	}
	copies := service.copiesFor(ctx)
	written, err := write(ctx, service.database, service.directories, writing{
		kind: kind, madeAt: service.clock.Now(), zone: service.Zone(ctx), includeKey: includeKey, copies: copies,
		sealer: service.keys,
	})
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
