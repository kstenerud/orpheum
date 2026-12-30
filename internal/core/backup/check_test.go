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

// A check reads a copy of the backup in the restore directory, never the file again, and the copy is
// removed once CheckKeptFor has passed on the server's clock, the check with it (file-picker.md §9.2).
func TestCheckBackup_ReadsACopyAndRemovesItPastItsTime(t *testing.T) {
	t.Parallel()
	bench := newCheckBench(t)
	check, err := bench.service.CheckBackup(t.Context(), PlaceBackups, bench.name)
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
	check, err := bench.service.CheckBackup(t.Context(), PlaceBackups, bench.name)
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
	check, err := bench.service.CheckBackup(t.Context(), PlaceBackups, bench.name)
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

// A check whose plan fails, as of a file that is not a backup, removes its copy at once
// (file-picker.md §9.2).
func TestCheckBackup_ARefusedFileLeavesNoCopy(t *testing.T) {
	t.Parallel()
	bench := newCheckBench(t)
	backups := bench.original.directories.BackupDirectory()
	if err := os.WriteFile(filepath.Join(backups, "notes.txt"), []byte("not a backup"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := bench.service.CheckBackup(t.Context(), PlaceBackups, "notes.txt"); err == nil {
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
		_, err := bench.service.CheckBackup(t.Context(), PlaceBackups, bench.name)
		ended <- err
	}()
	testutil.Receive(t, copying, "the first check to begin copying")
	second, err := bench.service.CheckBackup(t.Context(), PlaceBackups, bench.name)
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
	first, err := bench.service.CheckBackup(t.Context(), PlaceBackups, bench.name)
	if err != nil {
		t.Fatal(err)
	}
	second, err := bench.service.CheckBackup(t.Context(), PlaceBackups, bench.name)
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

// A check opens only a plain file of the place, through the folder: a link, a path out of it, and a
// place the server has not are refused, and leave no copy.
func TestCheckBackup_RefusesALinkAPathOutAndAPlaceThereIsNot(t *testing.T) {
	t.Parallel()
	bench := newCheckBench(t)
	backups := bench.original.directories.BackupDirectory()
	if err := os.Symlink(filepath.Join(backups, bench.name), filepath.Join(backups, "linked.tar")); err != nil {
		t.Fatal(err)
	}
	if _, err := bench.service.CheckBackup(t.Context(), PlaceBackups, "linked.tar"); !errors.Is(err,
		instancedir.ErrNotAPlainFile) {
		t.Errorf("a check of a link = %v; want ErrNotAPlainFile", err)
	}
	if _, err := bench.service.CheckBackup(t.Context(), PlaceBackups, "../persistent/persistent.db"); err == nil {
		t.Error("a check of a path out of the backups was not refused")
	}
	if _, err := bench.service.CheckBackup(t.Context(), PlaceCopies, bench.name); !errors.Is(err, ErrNoSuchPlace) {
		t.Errorf("a check in the copies of a server without them = %v; want ErrNoSuchPlace", err)
	}
	restoring, err := os.ReadDir(filepath.Dir(bench.original.directories.RestoreCopyPath()))
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range restoring {
		t.Errorf("a refused check left %s in the restore directory", entry.Name())
	}
}
