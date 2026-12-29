// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"log/slog"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/localtime"
)

// A backup is named for the minute it was made, in the server's local time, and its kind, a second of
// the same kind in the same minute counted on (web-restore.md §5, D864 §1); the names a release before
// gave are still read, and a name no backup of the server's has is not.
func TestBackupNames_SayTheLocalMinuteAndKindAndTheOldOnesAreStillRead(t *testing.T) {
	t.Parallel()
	zone := berlin(t)
	minute := "2026-09-24-1400" // testTime, 12:00 UTC, in Berlin's summer time
	taken := map[string]bool{}
	for _, want := range []string{"", "-2", "-3"} {
		stem := backupStem(KindHourly, zone.Of(testTime), func(name string) bool { return taken[name] })
		if stem != namePrefix+minute+"-"+KindHourly+want {
			t.Fatalf("the backup made after %v is %q", taken, stem)
		}
		taken[stem+archiveSuffix] = true
	}
	for name, want := range map[string]string{
		namePrefix + minute + "-hourly.tar.gz":         KindHourly,
		namePrefix + minute + "-hourly-2.tar.gz":       KindHourly,
		namePrefix + minute + "-by-admin.tar.gz":       KindByAdmin,
		namePrefix + minute + "-before-restore.tar.gz": KindBeforeRestore,
		"backup-20260924T120000Z.tar.gz":               "",
		"pre-restore-20260924T120000Z.tar.gz":          KindBeforeRestore,
	} {
		madeAt, kind, isBackup := madeAtOf(name, zone)
		if !isBackup || kind != want || !madeAt.Equal(testTime.Truncate(time.Minute)) {
			t.Errorf("%s reads as made at %v, kind %q, a backup %v; want %v, %q", name, madeAt, kind, isBackup,
				testTime, want)
		}
	}
	for _, name := range []string{
		namePrefix + minute + "-weekly.tar.gz", namePrefix + minute + "-hourly-1.tar.gz",
		namePrefix + minute + "-hourly", "backup-mine.tar.gz", namePrefix + "2026-09-24-hourly.tar.gz",
	} {
		if _, _, isBackup := madeAtOf(name, zone); isBackup {
			t.Errorf("%s reads as a backup's", name)
		}
	}
	older := namePrefix + "2026-09-24-1300-hourly.tar.gz"
	names := []string{
		"backup-20260924T100000Z.tar.gz", older, namePrefix + minute + "-hourly.tar.gz",
		namePrefix + minute + "-hourly-2.tar.gz",
	}
	if sorted := newestFirst(names, zone); !slices.Equal(sorted, []string{names[3], names[2], names[1], names[0]}) {
		t.Errorf("newest first, the backups are %v", sorted)
	}
	if isMadeByTheServer("pre-restore-20260924T120000Z.tar.gz") ||
		isMadeByTheServer(namePrefix+minute+"-before-restore.tar.gz") || !isMadeByTheServer(older) {
		t.Error("what a restore kept counts as the server's own backup, or an hourly one does not")
	}
}

// A scheduled backup is hourly, one asked for by an admin is theirs, and the name says which, in the
// server's zone.
func TestHandleBackup_NamesAScheduledBackupHourlyAndAnAdminsByAdmin(t *testing.T) {
	t.Parallel()
	original := newServer(t)
	now := clocktest.NewFake(testTime)
	service := NewService(original.database, original.directories, now)
	service.UseQueue(&heardQueue{}, startingSettings{zone: berlin(t)})
	for _, step := range []struct{ args, want string }{
		{`{"isScheduled":true}`, "2026-09-24-1400-hourly"}, {`{}`, "2026-09-24-1500-by-admin"},
	} {
		if err := service.HandleBackup(t.Context(), jobs.Job{ArgsJSON: step.args}); err != nil {
			t.Fatal(err)
		}
		want := namePrefix + step.want + archiveSuffix
		if files, err := original.directories.ListBackups(); err != nil ||
			!slices.ContainsFunc(files, func(file instancedir.BackupFile) bool { return file.Name == want }) {
			t.Errorf("a job of %s left %v (%v); want %s", step.args, files, err, want)
		}
		now.Advance(time.Hour)
	}
}

// Only this server's key, or the one before it while the server keeps it, marks a backup this server
// made, of the kind it was; another server's, one whose kind or database was changed, says nothing of
// who made it (file-picker.md §9.1, §10).
func TestMakePlan_ABackupIsThisServersOnlyByItsMarkOverItsDatabaseAndKind(t *testing.T) {
	t.Parallel()
	original := newServer(t)
	original.populate(t)
	service := NewService(original.database, original.directories, clocktest.NewFake(testTime))
	made := map[string]string{}
	for _, kind := range []string{KindHourly, KindByAdmin, KindBeforeRestore} {
		written, err := service.makeOf(t.Context(), kind, false)
		if err != nil {
			t.Fatal(err)
		}
		made[kind] = written.Path
		if plan := planOf(t, original.directories, written.Path); plan.MadeHere != kind ||
			!strings.Contains(plan.Describe(), plan.MadeBy()) {
			t.Errorf("this server's %s backup reads as made by %q", kind, plan.MadeBy())
		}
	}
	if plan := planOf(t, newServer(t).directories, made[KindHourly]); plan.MadeHere != "" ||
		plan.MadeBy() != "It can't be checked that this server made it" {
		t.Errorf("another server reads this one's backup as made by %q", plan.MadeBy())
	}
	rotated := newServer(t)
	if err := rotated.directories.WritePersistentFile(secrets.PreviousKeyFileName,
		original.key.EncodeKeyFile()); err != nil {
		t.Fatal(err)
	}
	if plan := planOf(t, rotated.directories, made[KindByAdmin]); plan.MadeHere != KindByAdmin {
		t.Errorf("a server whose previous key is the one that made the backup reads it as made by %q", plan.MadeBy())
	}
	read := manifestOf(t, made[KindHourly])
	read.Kind = KindByAdmin
	relabelled := archiveWith(t, databaseOf(t, made[KindHourly]), read)
	stranger := newServer(t)
	stranger.populate(t)
	strangers, err := Write(t.Context(), stranger.database, stranger.directories, testTime, localtime.UTC(), false)
	if err != nil {
		t.Fatal(err)
	}
	planted := archiveWith(t, databaseOf(t, strangers.Path), manifestOf(t, made[KindHourly]))
	for name, path := range map[string]string{"relabelled": relabelled, "planted": planted} {
		if plan := planOf(t, original.directories, path); plan.MadeHere != "" {
			t.Errorf("a %s backup reads as made by %q", name, plan.MadeBy())
		}
	}
}

// The keys sealed inside a backup open with the backups password and only for the database it was
// made with: a database put in its place, before the plan reads it or after, is refused, and the keys
// installed by none (web-restore.md §5, D864 §2).
func TestRestore_TheKeysInsideABackupOpenOnlyForItsOwnDatabase(t *testing.T) {
	t.Parallel()
	original, written := backupWithKeysInside(t)
	planted := plantedBeside(t, written)
	plan := planOf(t, emptyInstance(t), planted)
	_, err := plan.OpenKeys(secrets.NewValue("the chosen password"))
	if !errors.Is(err, secrets.ErrKeysNotThisBackups) {
		t.Errorf("the keys inside opened for another database: %v", err)
	}

	target := emptyInstance(t)
	plan = planOf(t, target, written)
	if !plan.HasKeysInside || !plan.NeedsKeysPassword() || plan.KeysFilePath != "" {
		t.Fatalf("the plan holds keys inside %v, a keys' file %q", plan.HasKeysInside, plan.KeysFilePath)
	}
	if _, err = plan.OpenKeys(secrets.NewValue("another password")); !errors.Is(err, secrets.ErrWrongKeysPassword) {
		t.Errorf("the keys inside opened with another password: %v", err)
	}
	if plan, err = plan.OpenKeys(secrets.NewValue("the chosen password")); err != nil {
		t.Fatal(err)
	}
	if result, restoreErr := Restore(t.Context(), target, plan, testTime, restoreOptions()); restoreErr != nil ||
		result.Outcome != OutcomeRestored {
		t.Fatal(result, restoreErr)
	}
	installed, err := target.ReadPersistentFile(secrets.KeyFileName)
	if err != nil || string(installed) != string(original.key.EncodeKeyFile()) {
		t.Errorf("the restore installed another key (%v)", err)
	}
}

// A backup changed after the plan opened its keys is refused at the restore, and no key installed.
func TestRestore_ABackupChangedAfterItsKeysOpenedIsRefused(t *testing.T) {
	t.Parallel()
	_, written := backupWithKeysInside(t)
	swapped := emptyInstance(t)
	plan, err := planOf(t, swapped, written).OpenKeys(secrets.NewValue("the chosen password"))
	if err != nil {
		t.Fatal(err)
	}
	plan.SourcePath = plantedBeside(t, written)
	result, err := Restore(t.Context(), swapped, plan, testTime, restoreOptions())
	if !errors.Is(err, secrets.ErrKeysNotThisBackups) || result.Outcome == OutcomeRestored {
		t.Errorf("a backup changed after its keys opened restored: %v, %+v", err, result)
	}
	if _, readErr := swapped.ReadPersistentFile(secrets.KeyFileName); !errors.Is(readErr, instancedir.ErrNotFound) {
		t.Errorf("the refused restore installed a key (%v)", readErr)
	}
}

// backupWithKeysInside is a server with a keys' password chosen, and the path of a backup it made,
// which holds its keys sealed by "the chosen password".
func backupWithKeysInside(t *testing.T) (server, string) {
	t.Helper()
	original := newServer(t)
	original.populate(t)
	now := clocktest.NewFake(testTime)
	service := NewService(original.database, original.directories, now)
	service.SealKeysWith(secrets.NewStore(original.database, original.key, now, rand.Reader,
		settings.NewService(original.database, now, slog.New(slog.NewTextHandler(t.Output(), nil)))))
	if err := service.SetKeysPassword(t.Context(), secrets.NewValue("the chosen password"), nil); err != nil {
		t.Fatal(err)
	}
	written, err := service.Make(t.Context(), false)
	if err != nil {
		t.Fatal(err)
	}
	return original, written.Path
}

// plantedBeside is a backup holding another server's database under the manifest of the one at path.
func plantedBeside(t *testing.T, path string) string {
	t.Helper()
	stranger := newServer(t)
	stranger.populate(t)
	strangers, err := Write(t.Context(), stranger.database, stranger.directories, testTime, localtime.UTC(), false)
	if err != nil {
		t.Fatal(err)
	}
	return archiveWith(t, databaseOf(t, strangers.Path), manifestOf(t, path))
}

// berlin is a zone an hour or two ahead of UTC, so that a name written in UTC is told apart.
func berlin(t *testing.T) localtime.Zone {
	t.Helper()
	zone, err := localtime.Named("Europe/Berlin")
	if err != nil {
		t.Fatal(err)
	}
	return zone
}

// planOf is the plan of a restore of source into directories.
func planOf(t *testing.T, directories *instancedir.Directories, source string) Plan {
	t.Helper()
	plan, err := MakePlan(t.Context(), directories, source, testTime, localtime.UTC())
	if err != nil {
		t.Fatalf("MakePlan %s: %v", source, err)
	}
	return plan
}

// manifestOf is the manifest the backup at path holds.
func manifestOf(t *testing.T, path string) manifest {
	t.Helper()
	read, isRead, err := readManifest(t.Context(), path)
	if err != nil || !isRead {
		t.Fatalf("the manifest of %s: %v, read %v", path, err, isRead)
	}
	return read
}

// archiveWith is a backup archive holding the database at databasePath and the manifest given, as
// one planted or altered would.
func archiveWith(t *testing.T, databasePath string, given manifest) string {
	t.Helper()
	encoded, err := json.Marshal(given)
	if err != nil {
		t.Fatal(err)
	}
	return archiveHolding(t, databasePath, encoded)
}
