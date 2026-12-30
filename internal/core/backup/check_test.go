// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"sync/atomic"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// checkBench is a server with one backup made, and its service on a fake clock.
type checkBench struct {
	original server
	service  *Service
	clock    *clocktest.Fake
	name     string
}

func newCheckBench(t *testing.T) checkBench {
	t.Helper()
	original := newServer(t)
	original.populate(t)
	now := clocktest.NewFake(testTime)
	service := NewService(original.database, original.directories, now)
	written, err := service.Make(t.Context(), false)
	if err != nil {
		t.Fatal(err)
	}
	return checkBench{original: original, service: service, clock: now, name: filepath.Base(written.Path)}
}

// path is the backup's absolute path, which a check names.
func (bench checkBench) path() string {
	return filepath.Join(bench.original.directories.BackupDirectory(), bench.name)
}

// A check reads a copy of the backup in the restore directory, never the file again, and the copy is
// removed once CheckKeptFor has passed on the server's clock, the check with it (file-picker.md §9.2).
func TestCheckBackup_ReadsACopyAndRemovesItPastItsTime(t *testing.T) {
	t.Parallel()
	bench := newCheckBench(t)
	check, err := bench.service.CheckBackup(t.Context(), bench.path())
	if err != nil {
		t.Fatal(err)
	}
	restoreDirectory := filepath.Dir(bench.original.directories.RestoreCopyPath())
	if filepath.Dir(filepath.Dir(check.Plan.SourcePath)) != restoreDirectory ||
		filepath.Base(check.Plan.SourcePath) != bench.name || check.SizeBytes == 0 {
		t.Fatalf("the check read %s, %d bytes; want a copy of %s outside the backups", check.Plan.SourcePath,
			check.SizeBytes, bench.name)
	}
	if !bench.clock.AwaitArmed(t.Context(), 1) {
		t.Fatal("the check's time was never kept")
	}
	bench.clock.Advance(CheckKeptFor - time.Second)
	if _, statErr := os.Stat(check.Plan.SourcePath); statErr != nil {
		t.Fatalf("the copy before its time: %v; want it kept", statErr)
	}
	bench.clock.Advance(time.Second)
	for _, statErr := os.Stat(check.Plan.SourcePath); statErr == nil; _, statErr = os.Stat(check.Plan.SourcePath) {
		if t.Context().Err() != nil {
			t.Fatal("the copy was never removed past its time")
		}
		runtime.Gosched()
	}
	if endErr := bench.service.EndCheck(check.ID); !errors.Is(endErr, ErrCheckGone) {
		t.Errorf("ending a check past its time = %v; want ErrCheckGone", endErr)
	}
}

// A check unpacks the backup's database, every password's hash in it, into the restore directory,
// which no node is given, never the run directory, which every node can read (file-picker.md §9.2):
// with no run directory to write to, a check still checks, and it leaves its database nowhere.
func TestCheckBackup_NeverWritesTheDatabaseWhereANodeCanRead(t *testing.T) {
	t.Parallel()
	bench := newCheckBench(t)
	restoreDirectory := filepath.Dir(bench.original.directories.RestoreCopyPath())
	runDirectory := filepath.Join(filepath.Dir(restoreDirectory), "run")
	if err := os.Chmod(runDirectory, 0o500); err != nil { //nolint:gosec // the test's own folder
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := os.Chmod(runDirectory, 0o700); err != nil { //nolint:gosec // the test's own folder
			t.Error(err)
		}
	})
	check, err := bench.service.CheckBackup(t.Context(), bench.path())
	if err != nil {
		t.Fatalf("a check with no run directory to write to = %v; want it checked in the restore directory", err)
	}
	if err = bench.service.EndCheck(check.ID); err != nil {
		t.Fatal(err)
	}
	wantRestoreDirectoryEmpty(t, restoreDirectory, "an ended check")
}

// A start removes every check's copy, as no order names one: an order keeps its own (file-picker.md
// §9.2).
func TestRemoveChecks_ByAStartLeavesNoCheckCopy(t *testing.T) {
	t.Parallel()
	bench := newCheckBench(t)
	check, err := bench.service.CheckBackup(t.Context(), bench.path())
	if err != nil {
		t.Fatal(err)
	}
	if _, statErr := os.Stat(check.Plan.SourcePath); statErr != nil {
		t.Fatalf("the check's copy: %v", statErr)
	}
	if err = bench.original.directories.RemoveChecks(); err != nil {
		t.Fatal(err)
	}
	wantRestoreDirectoryEmpty(t, filepath.Dir(bench.original.directories.RestoreCopyPath()), "a start")
}

// A check reads a backup wherever the server's process can read it, outside the backups folder too,
// and says when the file read was last modified (D888 §1).
func TestCheckBackup_ReadsABackupOutsideTheBackupsFolder(t *testing.T) {
	t.Parallel()
	bench := newCheckBench(t)
	elsewhere := filepath.Join(t.TempDir(), "elsewhere", bench.name)
	if err := os.Mkdir(filepath.Dir(elsewhere), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.Link(bench.path(), elsewhere); err != nil {
		t.Fatal(err)
	}
	modifiedAt := time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	if err := os.Chtimes(elsewhere, modifiedAt, modifiedAt); err != nil {
		t.Fatal(err)
	}
	check, err := bench.service.CheckBackup(t.Context(), elsewhere)
	if err != nil {
		t.Fatalf("a check of a backup outside the backups folder = %v; want it checked", err)
	}
	if !check.ModifiedAt.Equal(modifiedAt) {
		t.Errorf("the check's modified time = %v; want %v, the file's", check.ModifiedAt, modifiedAt)
	}
	if err = bench.service.EndCheck(check.ID); err != nil {
		t.Fatal(err)
	}
}

// A check whose plan fails, as of a file with a backup's ending that is not a backup, removes its copy
// at once (file-picker.md §9.2).
func TestCheckBackup_ARefusedFileLeavesNoCopy(t *testing.T) {
	t.Parallel()
	bench := newCheckBench(t)
	notes := filepath.Join(bench.original.directories.BackupDirectory(), "notes.tar.gz")
	if err := os.WriteFile(notes, []byte("not a backup"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := bench.service.CheckBackup(t.Context(), notes); err == nil {
		t.Fatal("a check of a file that is not a backup was not refused")
	}
	wantRestoreDirectoryEmpty(t, filepath.Dir(bench.original.directories.RestoreCopyPath()), "a refused check")
}

// A new check ends the one still being made, and waits until it has stopped, so a tab closed on a
// check locks no one out; the one ended answers ErrCheckGone (file-picker.md §9.2).
func TestCheckBackup_ANewCheckEndsTheOneBeingMade(t *testing.T) {
	t.Parallel()
	bench := newCheckBench(t)
	copying := make(chan struct{})
	var calls atomic.Int32
	bench.service.copyForCheck = func(
		ctx context.Context, folder, name, keysName, checkID string,
	) (instancedir.CheckCopy, error) {
		if calls.Add(1) == 1 {
			close(copying)
			<-ctx.Done() // a read that only its ending stops
			return instancedir.CheckCopy{}, ctx.Err()
		}
		return bench.original.directories.CopyForCheck(ctx, folder, name, keysName, checkID)
	}
	ended := make(chan error, 1)
	go func() {
		_, err := bench.service.CheckBackup(t.Context(), bench.path())
		ended <- err
	}()
	testutil.Receive(t, copying, "the first check to begin copying")
	second, err := bench.service.CheckBackup(t.Context(), bench.path())
	if err != nil {
		t.Fatalf("a check while another was being made = %v; want it to end that one and check", err)
	}
	if firstErr := testutil.Receive(t, ended, "the first check to end"); !errors.Is(firstErr, ErrCheckGone) {
		t.Errorf("the check a new one ended = %v; want ErrCheckGone", firstErr)
	}
	if err = bench.service.EndCheck(second.ID); err != nil {
		t.Errorf("ending the new check = %v; want it the one held", err)
	}
}

// wantRestoreDirectoryEmpty fails unless the restore directory holds nothing after what happened.
func wantRestoreDirectoryEmpty(t *testing.T, restoreDirectory, after string) {
	t.Helper()
	left, err := os.ReadDir(restoreDirectory)
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range left {
		t.Errorf("%s left %s in the restore directory", after, entry.Name())
	}
}

// The server holds one check: the next ends the one before and removes its copy; a restore asked of a
// check writes the order and ends the check, which no second restore can name (file-picker.md §9.2).
func TestAskRestore_AsksOnlyTheCheckTheServerHoldsAndEndsIt(t *testing.T) {
	t.Parallel()
	bench := newCheckBench(t)
	first, err := bench.service.CheckBackup(t.Context(), bench.path())
	if err != nil {
		t.Fatal(err)
	}
	second, err := bench.service.CheckBackup(t.Context(), bench.path())
	if err != nil {
		t.Fatal(err)
	}
	if _, statErr := os.Stat(first.Plan.SourcePath); !errors.Is(statErr, os.ErrNotExist) {
		t.Errorf("the first check's copy after a second check: %v; want it removed", statErr)
	}
	if askErr := bench.service.AskRestore(t.Context(), first.ID, RestoreChoice{}, "restore-1"); !errors.Is(askErr,
		ErrCheckGone) {
		t.Fatalf("a restore of the check a second one ended = %v; want ErrCheckGone", askErr)
	}
	if err = bench.service.AskRestore(t.Context(), second.ID, RestoreChoice{}, "restore-1"); err != nil {
		t.Fatal(err)
	}
	if isWaiting, waitErr := RestoreWaits(bench.original.directories); waitErr != nil || !isWaiting {
		t.Errorf("after a restore was asked, an order waits = %t, %v; want one", isWaiting, waitErr)
	}
	if _, statErr := os.Stat(second.Plan.SourcePath); !errors.Is(statErr, os.ErrNotExist) {
		t.Errorf("the check's copy after its restore was asked: %v; want it removed", statErr)
	}
	if askErr := bench.service.AskRestore(t.Context(), second.ID, RestoreChoice{}, "restore-2"); !errors.Is(askErr,
		ErrCheckGone) {
		t.Errorf("a second restore of the same check = %v; want ErrCheckGone", askErr)
	}
}

// A check opens only a regular file by an absolute, clean path whose name has a backup's ending: a
// link, a relative path, a ".." step, a hidden file and a name of another ending are refused, and leave
// no copy (D888).
func TestCheckBackup_RefusesALinkAPathOutAndANameOfAnotherEnding(t *testing.T) {
	t.Parallel()
	bench := newCheckBench(t)
	backups := bench.original.directories.BackupDirectory()
	if err := os.Symlink(bench.path(), filepath.Join(backups, "linked.tar.gz")); err != nil {
		t.Fatal(err)
	}
	if _, err := bench.service.CheckBackup(t.Context(), filepath.Join(backups, "linked.tar.gz")); !errors.Is(err,
		instancedir.ErrNotAPlainFile) {
		t.Errorf("a check of a link = %v; want ErrNotAPlainFile", err)
	}
	for _, path := range []string{bench.name, backups + "/../backups/" + bench.name, backups + "/./" + bench.name} {
		if _, err := bench.service.CheckBackup(t.Context(), path); !errors.Is(err, instancedir.ErrNotAnAbsolutePath) {
			t.Errorf("a check of %s = %v; want ErrNotAnAbsolutePath", path, err)
		}
	}
	hidden := filepath.Join(backups, "."+bench.name)
	if err := os.Link(bench.path(), hidden); err != nil {
		t.Fatal(err)
	}
	if _, err := bench.service.CheckBackup(t.Context(), hidden); !errors.Is(err, instancedir.ErrNotAPlainName) {
		t.Errorf("a check of a hidden file = %v; want ErrNotAPlainName", err)
	}
	// A backup under another ending is never opened: its name alone refuses it.
	renamed := filepath.Join(backups, "renamed.txt")
	if err := os.Link(bench.path(), renamed); err != nil {
		t.Fatal(err)
	}
	if _, err := bench.service.CheckBackup(t.Context(), renamed); !errors.Is(err, ErrNoBackupEnding) {
		t.Errorf("a check of a backup named .txt = %v; want ErrNoBackupEnding", err)
	}
	restoring, err := os.ReadDir(filepath.Dir(bench.original.directories.RestoreCopyPath()))
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range restoring {
		t.Errorf("a refused check left %s in the restore directory", entry.Name())
	}
}
