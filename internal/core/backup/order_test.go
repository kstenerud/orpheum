// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"errors"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/identity"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/platform/localtime"
)

// marked is a server whose persistent file "marker" says whose it is, and whose installation id is
// name's own.
func marked(t *testing.T, name string) server {
	t.Helper()
	marked := newServer(t)
	for file, contents := range map[string]string{"marker": name, identity.InstallationFileName: name + "-machine"} {
		if err := marked.directories.WritePersistentFile(file, []byte(contents)); err != nil {
			t.Fatal(err)
		}
	}
	return marked
}

// readPersistent is the persistent file name of directories, "" when there is none.
func readPersistent(t *testing.T, directories *instancedir.Directories, name string) string {
	t.Helper()
	contents, err := directories.ReadPersistentFile(name)
	if errors.Is(err, instancedir.ErrNotFound) {
		return ""
	}
	if err != nil {
		t.Fatal(err)
	}
	return string(contents)
}

// backupAndTarget is a backup of a server marked "original" and the plan to restore it into a server
// marked "target".
func backupAndTarget(t *testing.T) (*instancedir.Directories, Plan) {
	t.Helper()
	original := marked(t, "original")
	written, err := Write(t.Context(), original.database, original.directories, testTime, localtime.UTC(), false)
	if err != nil {
		t.Fatal(err)
	}
	target := marked(t, "target")
	plan, err := MakePlan(t.Context(), target.directories, written.Path, testTime, localtime.UTC())
	if err != nil {
		t.Fatal(err)
	}
	return target.directories, plan
}

// isRestored checks the persistent directory holds the backup's files and this machine's own
// installation id, and that no order waits.
func isRestored(t *testing.T, directories *instancedir.Directories, want bool) {
	t.Helper()
	wantMarker := map[bool]string{true: "original", false: "target"}[want]
	if got := readPersistent(t, directories, "marker"); got != wantMarker {
		t.Errorf("the persistent directory is %q's, want %q's", got, wantMarker)
	}
	if got := readPersistent(t, directories, identity.InstallationFileName); got != "target-machine" {
		t.Errorf("the installation id is %q, want this machine's own", got)
	}
	if isWaiting, err := RestoreWaits(directories); err != nil || isWaiting {
		t.Errorf("an order still waits (%v)", err)
	}
}

// A restore makes the restored data apart, swaps it in, keeps this machine's installation id, and
// ends restored with its order done (file-picker.md §9.3).
func TestRestore_SwapsTheBackupInAndKeepsThisMachinesInstallation(t *testing.T) {
	t.Parallel()
	target, plan := backupAndTarget(t)
	result, err := Restore(t.Context(), target, plan, testTime, restoreOptions())
	if err != nil || result.Outcome != OutcomeRestored || result.Leftover != nil {
		t.Fatalf("restore: %+v, %v", result, err)
	}
	isRestored(t, target, true)
	if isOld, err := target.HasRestoreOld(); err != nil || isOld {
		t.Errorf("the old data is kept after a restored order (%v)", err)
	}
}

// orderAt is an order a stop left at state, with what a restore had done by then.
func orderAt(t *testing.T, target *instancedir.Directories, plan Plan, state string) {
	t.Helper()
	sum, err := target.CopyIntoRestore(t.Context(), plan.SourcePath)
	if err != nil {
		t.Fatal(err)
	}
	stopped := order{State: stateAsked, CopySHA256: sum, IsDatabaseOnly: plan.IsDatabaseOnly}
	if state == stateSwapping || state == stateSwapped {
		if err = makeRestored(t.Context(), target, stopped, nil, testTime, restoreOptions()); err != nil {
			t.Fatal(err)
		}
	}
	if state == stateSwapped {
		if outcome, swapErr := target.SwapInRestore(); outcome != instancedir.Swapped {
			t.Fatal(outcome, swapErr)
		}
	}
	stopped.State = state
	if err = writeOrder(target, stopped); err != nil {
		t.Fatal(err)
	}
}

// A stop at any state is taken up by the next start, which ends the order restored; one that stopped
// while the data was made is not tried again, and ends not restored with the old data in place
// (file-picker.md §9.3).
func TestResumeRestore_TakesUpAnOrderStoppedAtEachState(t *testing.T) {
	t.Parallel()
	for _, state := range []string{stateAsked, stateMaking, stateSwapping, stateSwapped} {
		target, plan := backupAndTarget(t)
		orderAt(t, target, plan, state)
		result, wasThere, err := ResumeRestore(t.Context(), target, testTime, restoreOptions())
		isWanted := state != stateMaking
		want := map[bool]string{true: OutcomeRestored, false: OutcomeNotRestored}[isWanted]
		if err != nil || !wasThere || result.Outcome != want {
			t.Errorf("stopped at %s: %+v, %v, %v; want %s", state, result, wasThere, err, want)
			continue
		}
		isRestored(t, target, isWanted)
		_, again, againErr := ResumeRestore(t.Context(), target, testTime, restoreOptions())
		if again || againErr != nil {
			t.Errorf("stopped at %s: a second start carried the ended order again (%v)", state, againErr)
		}
	}
}

// An order whose keys only the asking process held, stopped before they were installed, restores
// nothing rather than restoring without keys nobody chose; a copy that changed restores nothing too.
// Either way the live data is untouched and the order ends saying why.
func TestResumeRestore_EndsNotRestoredWhenTheKeysOrTheCopyAreGone(t *testing.T) {
	t.Parallel()
	for _, broken := range []string{"keys", "copy"} {
		target, plan := backupAndTarget(t)
		orderAt(t, target, plan, stateAsked)
		stopped, _, err := readOrder(target)
		if err != nil {
			t.Fatal(err)
		}
		if broken == "keys" {
			stopped.WithKeys = true
		} else {
			stopped.CopySHA256 = strings.Repeat("0", len(stopped.CopySHA256))
		}
		if err = writeOrder(target, stopped); err != nil {
			t.Fatal(err)
		}
		result, _, err := ResumeRestore(t.Context(), target, testTime, restoreOptions())
		if result.Outcome != OutcomeNotRestored || result.Reason == "" {
			t.Errorf("the %s gone: %+v, %v; want not restored, saying why", broken, result, err)
		}
		isRestored(t, target, false)
	}
}

// Only an order still asked can be cancelled, and a command finding one waiting is told so; one
// stopped at swapping is finished by the next command that reads the config, and one stopped before
// it is left for the start.
func TestCancelRestore_TakesBackOnlyAnAskedOrder(t *testing.T) {
	t.Parallel()
	asked, plan := backupAndTarget(t)
	orderAt(t, asked, plan, stateAsked)
	if isWaiting, err := RestoreWaits(asked); err != nil || !isWaiting {
		t.Fatalf("an asked order is not said to wait (%v)", err)
	}
	if _, wasThere, err := FinishSwap(asked, testTime); err != nil || wasThere {
		t.Errorf("an asked order was carried by a command: %v, %v", wasThere, err)
	}
	if err := CancelRestore(asked, testTime); err != nil {
		t.Fatal(err)
	}
	isRestored(t, asked, false)
	swapping, plan := backupAndTarget(t)
	orderAt(t, swapping, plan, stateSwapping)
	if err := CancelRestore(swapping, testTime); !errors.Is(err, ErrNotCancellable) {
		t.Errorf("cancelling an order at swapping: %v, want ErrNotCancellable", err)
	}
	if result, wasThere, err := FinishSwap(swapping, testTime); err != nil || !wasThere ||
		result.Outcome != OutcomeRestored {
		t.Errorf("a command finding an order at swapping: %+v, %v, %v; want it finished", result, wasThere, err)
	}
	isRestored(t, swapping, true)
}

// A restore is refused while an order waits, and the lock held elsewhere refuses finishing a swap
// with ErrRestoreBeingFinished.
func TestRestore_RefusesWhileAnOrderWaits(t *testing.T) {
	t.Parallel()
	target, plan := backupAndTarget(t)
	orderAt(t, target, plan, stateSwapping)
	if _, err := Restore(t.Context(), target, plan, testTime, restoreOptions()); !errors.Is(err, ErrRestoreWaits) {
		t.Errorf("a restore while one waits: %v, want ErrRestoreWaits", err)
	}
	lock, err := target.LockInstance()
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err = FinishSwap(target, testTime); !errors.Is(err, ErrRestoreBeingFinished) {
		t.Errorf("finishing a swap whose lock is held: %v, want ErrRestoreBeingFinished", err)
	}
	if err = lock.Release(); err != nil {
		t.Fatal(err)
	}
}
