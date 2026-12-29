// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"bytes"
	"context"
	"crypto/rand"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/localtime"
)

// copiesBench is a populated server's backup service copying to a folder of its own, its clock at
// testTime, and what it logged.
type copiesBench struct {
	original server
	service  *Service
	copies   *instancedir.BackupCopies
	clock    *clocktest.Fake
	logged   *bytes.Buffer
}

func newCopiesBench(t *testing.T, folder string, hasPeople bool) copiesBench {
	t.Helper()
	original := newServer(t)
	original.populate(t)
	copies, err := instancedir.OpenBackupCopies(folder)
	if err != nil {
		t.Fatal(err)
	}
	now := clocktest.NewFake(testTime)
	logged := &bytes.Buffer{}
	service := NewService(original.database, original.directories, now)
	service.KeepCopiesIn(copies, func(context.Context) (bool, error) { return hasPeople, nil },
		slog.New(slog.NewTextHandler(logged, nil)))
	return copiesBench{original: original, service: service, copies: copies, clock: now, logged: logged}
}

// Each backup also lands in the backup copies folder, and the copy holds none of the server's keys
// (D861 §4); until an admin chooses the keys' password no keys are copied at all, and after, the keys'
// file beside the copies opens with that password alone, and a restore given it opens the secrets.
func TestMake_ACopyHoldsNoKeysAndTheKeysFileBesideItOpensWithThePassword(t *testing.T) {
	t.Parallel()
	bench := newCopiesBench(t, t.TempDir(), true)
	bench.service.SealKeysWith(secrets.NewStore(bench.original.database, bench.original.key, bench.clock, rand.Reader,
		settings.NewService(bench.original.database, bench.clock, slog.New(slog.NewTextHandler(t.Output(), nil)))))
	written, err := bench.service.Make(t.Context(), false)
	if err != nil || written.CopyErr != nil {
		t.Fatalf("a backup with a copies folder: %v, its copy %v", err, written.CopyErr)
	}
	if want := filepath.Join(bench.copies.Directory(), filepath.Base(written.Path)); written.CopyPath != want {
		t.Fatalf("the copy is at %q, want %q", written.CopyPath, want)
	}
	checkHoldsNoKeyAndCiphertextOnly(t, written)
	keysPath := filepath.Join(bench.copies.Directory(), KeysFileName)
	if _, statErr := os.Stat(keysPath); written.IsKeysFileWritten || !errors.Is(statErr, os.ErrNotExist) {
		t.Fatalf("before a keys' password is chosen the keys' file was written (%v, %v)", written.IsKeysFileWritten,
			statErr)
	}
	if err = bench.service.SetKeysPassword(t.Context(), secrets.NewValue("the first password"), nil); err != nil {
		t.Fatal(err)
	}
	if err = bench.service.SetKeysPassword(t.Context(), secrets.NewValue("the chosen password"), nil); err != nil {
		t.Fatal(err)
	}
	bench.clock.Advance(time.Hour)
	if written, err = bench.service.Make(t.Context(), false); err != nil || written.CopyErr != nil ||
		!written.IsKeysFileWritten {
		t.Fatalf("a backup once the keys' password is chosen: %v, its copy %v, keys' file %v", err, written.CopyErr,
			written.IsKeysFileWritten)
	}
	for _, name := range serverKeys() {
		if names, listErr := instancedir.ListBackupArchive(t.Context(), written.CopyPath); listErr != nil ||
			slices.Contains(names, name) {
			t.Fatalf("the copy holds %v (%v); want none of the server's keys", names, listErr)
		}
	}
	checkRestoresTheKeysWithThePassword(t, bench.copies.Directory(), keysPath)
}

// checkRestoresTheKeysWithThePassword fails t unless a restore from folder names the keys' file at
// keysPath, which the password it was changed from does not open and the chosen one does, and the
// restore given it installs the keys the copied secrets open with.
func checkRestoresTheKeysWithThePassword(t *testing.T, folder, keysPath string) {
	t.Helper()
	target := emptyInstance(t)
	plan, err := MakePlan(t.Context(), target, folder, testTime, localtime.UTC())
	// The keys are sealed inside the copy too, which a restore opens before the file beside it.
	if err != nil || plan.KeysFilePath != keysPath || !plan.HasKeysInside ||
		!strings.Contains(plan.Describe(), "It holds the server's keys") {
		t.Fatalf("the plan from the copies folder: %v, keys' file %q, keys inside %v; want %q and keys inside", err,
			plan.KeysFilePath, plan.HasKeysInside, keysPath)
	}
	if _, err = plan.OpenKeys(secrets.NewValue("the first password")); !errors.Is(err, secrets.ErrWrongKeysPassword) {
		t.Errorf("the keys' file opened with the password it was changed from: %v", err)
	}
	if plan, err = plan.OpenKeys(secrets.NewValue("the chosen password")); err != nil {
		t.Fatal(err)
	}
	if result, restoreErr := Restore(t.Context(), target, plan, testTime, restoreOptions()); restoreErr != nil ||
		result.Outcome != OutcomeRestored {
		t.Fatal(result, restoreErr)
	}
	installed, err := target.ReadPersistentFile(secrets.KeyFileName)
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := secrets.ParseKeyFile(installed)
	if err != nil {
		t.Fatal(err)
	}
	restored := openAt(t, target)
	_, err = secrets.NewStore(restored, parsed, clocktest.NewFake(testTime), rand.Reader,
		settings.NewService(restored, clocktest.NewFake(testTime), slog.New(slog.NewTextHandler(t.Output(), nil)))).
		Open(t.Context(), secrets.TMDBAPIKey)
	if err != nil {
		t.Errorf("restored from the copy with the keys' password, the secret does not open: %v", err)
	}
}

// A copy that cannot be written fails nothing: the backup stands, and the failure is logged once
// for its cause, not at every backup.
func TestMake_ACopyThatFailsLeavesTheBackupStandingAndIsLoggedOnce(t *testing.T) {
	t.Parallel()
	bench := newCopiesBench(t, filepath.Join(t.TempDir(), "not-there"), true)
	for range 2 {
		written, err := bench.service.Make(t.Context(), false)
		if err != nil {
			t.Fatalf("a backup whose copy failed: %v; want it made", err)
		}
		if written.CopyErr == nil || written.CopyPath != "" {
			t.Fatalf("a copy into a missing folder: %q, %v; want it failed", written.CopyPath, written.CopyErr)
		}
		if _, statErr := os.Stat(written.Path); statErr != nil {
			t.Fatalf("the backup is not standing: %v", statErr)
		}
		bench.clock.Advance(time.Hour)
	}
	if warned := strings.Count(bench.logged.String(), "level=WARN"); warned != 1 {
		t.Errorf("two copies failing for one cause warned %d times, want once:\n%s", warned, bench.logged)
	}
}

// The last copy's failure is kept, its whole text, for Updates and backups to show, and cleared by a
// copy written after it (D595 §8); a service with no copies folder names none.
func TestCopyFailure_IsKeptUntilACopyIsWrittenAgain(t *testing.T) {
	t.Parallel()
	folder := filepath.Join(t.TempDir(), "not-yet")
	bench := newCopiesBench(t, folder, true)
	if failure := bench.service.CopyFailure(); failure != "" {
		t.Fatalf("before any copy, the failure is %q; want none", failure)
	}
	written, err := bench.service.Make(t.Context(), false)
	if err != nil || written.CopyErr == nil {
		t.Fatalf("a copy into a missing folder: %v, %v; want it failed and the backup made", err, written.CopyErr)
	}
	if failure := bench.service.CopyFailure(); failure != written.CopyErr.Error() {
		t.Fatalf("the failure kept is %q; want %q", failure, written.CopyErr)
	}
	if err = os.Mkdir(folder, 0o700); err != nil {
		t.Fatal(err)
	}
	bench.clock.Advance(time.Hour)
	if written, err = bench.service.Make(t.Context(), false); err != nil || written.CopyErr != nil {
		t.Fatalf("a copy into the folder made: %v, %v", err, written.CopyErr)
	}
	if failure := bench.service.CopyFailure(); failure != "" {
		t.Errorf("after a copy was written, the failure is %q; want none", failure)
	}
	if got := bench.service.CopiesDirectory(); got != bench.copies.Directory() {
		t.Errorf("the copies folder is %q; want %q", got, bench.copies.Directory())
	}
	none := NewService(bench.original.database, bench.original.directories, bench.clock)
	if got := none.CopiesDirectory(); got != "" {
		t.Errorf("a service with no copies folder names %q; want none", got)
	}
}

// A server nobody has set up writes no copy: a fresh install's empty backup would otherwise be the
// newest a restore from the folder takes.
func TestMake_WritesNoCopyWhileTheServerHasNoOne(t *testing.T) {
	t.Parallel()
	bench := newCopiesBench(t, t.TempDir(), false)
	written, err := bench.service.Make(t.Context(), false)
	if err != nil || written.CopyPath != "" || written.CopyErr != nil {
		t.Fatalf("a backup of a server with no one: %+v, %v; want no copy", written, err)
	}
	if names, listErr := bench.copies.List(); listErr != nil || len(names) != 0 {
		t.Errorf("the copies folder holds %v (%v), want nothing", names, listErr)
	}
}

// Thinning removes the copy of each backup it prunes, and nothing else in the folder: not a file of
// another name, nor a copy of a backup this instance does not have (an earlier install's).
func TestPrune_RemovesAPrunedBackupsCopyAndLeavesEveryOtherFile(t *testing.T) {
	t.Parallel()
	older, newer := "backup-20261005T120500Z.tar.gz", "backup-20261005T130500Z.tar.gz"
	service, _, _ := scheduleBenchWith(t, startingSettings{hourly: 1, daily: 1, weekly: 1},
		time.Date(2026, 10, 5, 14, 0, 0, 0, time.UTC), older, newer)
	folder := t.TempDir()
	strangers := []string{"notes.txt", "backup-20250101T000000Z.tar.gz", "backup-mine.tar.gz"}
	for _, name := range append([]string{older, newer}, strangers...) {
		if err := os.WriteFile(filepath.Join(folder, name), []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	copies, err := instancedir.OpenBackupCopies(folder)
	if err != nil {
		t.Fatal(err)
	}
	service.KeepCopiesIn(copies, nil, nil)
	if err = service.prune(t.Context()); err != nil {
		t.Fatal(err)
	}
	left, err := copies.List()
	if err != nil {
		t.Fatal(err)
	}
	want := append([]string{newer}, strangers...)
	slices.Sort(want)
	if !slices.Equal(left, want) {
		t.Errorf("after thinning the copies folder holds %v, want %v", left, want)
	}
}

// At start, a copies folder without a copy of the newest backup asks for a backup, which is copied
// with the keys; one that has it, or a server with no backup yet, asks for nothing.
func TestCatchUpCopies_AsksForABackupWhenTheNewestHasNoCopy(t *testing.T) {
	t.Parallel()
	newest := "backup-20261005T130500Z.tar.gz"
	for _, check := range []struct {
		what    string
		backups []string
		copied  []string
		want    int
	}{
		{"no copy", []string{"backup-20261005T120500Z.tar.gz", newest}, nil, 1},
		{
			"an older copy alone",
			[]string{"backup-20261005T120500Z.tar.gz", newest},
			[]string{"backup-20261005T120500Z.tar.gz"},
			1,
		},
		{"the newest copied", []string{newest}, []string{newest}, 0},
		{"no backup yet", nil, nil, 0},
	} {
		service, queue, _ := scheduleBench(t, time.Date(2026, 10, 5, 13, 10, 0, 0, time.UTC), check.backups...)
		folder := t.TempDir()
		for _, name := range check.copied {
			if err := os.WriteFile(filepath.Join(folder, name), []byte("x"), 0o600); err != nil {
				t.Fatal(err)
			}
		}
		copies, err := instancedir.OpenBackupCopies(folder)
		if err != nil {
			t.Fatal(err)
		}
		service.KeepCopiesIn(copies, nil, nil)
		if err = service.CatchUpCopies(t.Context()); err != nil || len(queue.requests) != check.want {
			t.Errorf("%s: asked for %d (%v), want %d", check.what, len(queue.requests), err, check.want)
			continue
		}
		if check.want == 1 && queue.requests[0].ArgsJSON != `{"isScheduled":true}` {
			t.Errorf("%s: the backup asked for is %s, want a scheduled one", check.what, queue.requests[0].ArgsJSON)
		}
	}
}

// A restore asked for a folder takes its newest backup by its name's time, and the plan names the
// file it chose; a folder with no backup of the server's is refused.
func TestMakePlan_FromAFolderTakesTheNewestBackupAndNamesIt(t *testing.T) {
	t.Parallel()
	bench := newCopiesBench(t, t.TempDir(), true)
	var newest string
	for range 2 {
		written, err := bench.service.Make(t.Context(), false)
		if err != nil || written.CopyErr != nil {
			t.Fatalf("a backup: %v, %v", err, written.CopyErr)
		}
		newest = filepath.Base(written.CopyPath)
		bench.clock.Advance(time.Hour)
	}
	folder := bench.copies.Directory()
	if err := os.WriteFile(filepath.Join(folder, "zz-notes.txt"), []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	plan := restore(t, emptyInstance(t), folder)
	if plan.SourcePath != filepath.Join(folder, newest) {
		t.Errorf("a restore from the folder took %q, want its newest, %s", plan.SourcePath, newest)
	}
	if said := "The newest backup in " + folder + " is " + newest + "."; !strings.Contains(plan.Describe(), said) {
		t.Errorf("the plan says:\n%s\nwant it to say %q", plan.Describe(), said)
	}
	_, err := MakePlan(t.Context(), emptyInstance(t), t.TempDir(), testTime, localtime.UTC())
	if !errors.Is(err, ErrNoBackupInFolder) {
		t.Errorf("a restore from a folder with no backup: %v, want ErrNoBackupInFolder", err)
	}
}

// A copy cut short by a crash leaves its hidden temporary in the folder, which no later copy removes:
// the start removes it, and the keys' file's cut short (D861 §4), and no other file, a hidden one of
// the user's or another write's temporary among them, as the folder is the user's.
func TestCatchUpCopies_RemovesWhatACopyCutShortLeftAndNoOtherFile(t *testing.T) {
	t.Parallel()
	service, _, _ := scheduleBench(t, time.Date(2026, 10, 5, 13, 10, 0, 0, time.UTC))
	folder := t.TempDir()
	leftOver := ".backup-20261005T120500Z.tar.gz." + rand.Text()
	keysLeftOver := "." + KeysFileName + "." + rand.Text()
	kept := []string{
		".notes.txt", ".notes.txt." + rand.Text(), ".photo.tar.gz." + rand.Text(), "backup-20261005T120500Z.tar.gz",
	}
	for _, name := range append([]string{leftOver, keysLeftOver}, kept...) {
		if err := os.WriteFile(filepath.Join(folder, name), []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	copies, err := instancedir.OpenBackupCopies(folder)
	if err != nil {
		t.Fatal(err)
	}
	service.KeepCopiesIn(copies, nil, nil)
	if err = service.CatchUpCopies(t.Context()); err != nil {
		t.Fatal(err)
	}
	entries, err := os.ReadDir(folder)
	if err != nil {
		t.Fatal(err)
	}
	var left []string
	for _, entry := range entries {
		left = append(left, entry.Name())
	}
	slices.Sort(kept)
	if !slices.Equal(left, kept) {
		t.Errorf("the folder after the start holds %v; want %v, the cut-short temporaries alone gone",
			left, kept)
	}
}
