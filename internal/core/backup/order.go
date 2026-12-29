// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/identity"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// The states of a restore's order, in the order it passes through them (file-picker.md §9.3).
const (
	// Asked is an order written, its backup copied and checked, nothing yet made.
	stateAsked = "asked"
	// Making is persistent.new being made; a stop here is not tried again, and ends not restored.
	stateMaking = "making"
	// Swapping is persistent.new made in full and the swap begun.
	stateSwapping = "swapping"
	// Swapped is the restored data in place and cache.db still to be discarded.
	stateSwapped = "swapped"
	// Done is an order ended, restored or not; what is left of it is cleared after.
	stateDone = "done"
)

// The outcomes of an order at stateDone.
const (
	OutcomeRestored    = "restored"
	OutcomeNotRestored = "notRestored"
)

// order is a restore's record in the restore directory, written at each change of state so a stop
// anywhere is taken up by the next start where it was (file-picker.md §9.3).
type order struct {
	State string `json:"state"`
	// CopySHA256 is the SHA-256 of the backup's copy in the restore directory, checked again before
	// anything is made from it.
	CopySHA256     string `json:"copySha256"`
	IsDatabaseOnly bool   `json:"isDatabaseOnly"`
	// WithKeys is an order whose backup's keys' file was opened: the keys live only in the asking
	// process, so a start taking it up before the swap cannot install them and restores nothing.
	WithKeys  bool   `json:"withKeys"`
	Outcome   string `json:"outcome,omitempty"`
	Reason    string `json:"reason,omitempty"`
	EndedAtMs int64  `json:"endedAtMs,omitempty"`
}

// RestoreOptions are how a restore opens the database it makes and migrates it.
type RestoreOptions struct {
	Open                      store.OpenOptions
	FreeSpaceDatabaseMultiple int
}

// RestoreResult is how an order ended: Outcome is OutcomeRestored or OutcomeNotRestored, and Reason
// says why not.
type RestoreResult struct {
	Outcome string
	Reason  string
	// Leftover is what could not be cleared after the order ended, which stops nothing.
	Leftover error
}

// ErrMustHalt is an order the server must not start past: the data is in a state only a person can
// judge, and the order is left as it is (file-picker.md §9.3).
var ErrMustHalt = errors.New("a restore was stopped where the server must not start past it")

// ErrRestoreWaits refuses a command while a restore's order waits for the next start.
var ErrRestoreWaits = errors.New("a restore waits for the next start; start the server, or cancel it " +
	"with orpheum restore --cancel while it is still only asked")

// readOrder is the order in the restore directory, and false when there is none.
func readOrder(directories *instancedir.Directories) (order, bool, error) {
	contents, err := directories.ReadRestoreOrder()
	if errors.Is(err, instancedir.ErrNotFound) {
		return order{}, false, nil
	}
	if err != nil {
		return order{}, false, err
	}
	var read order
	if err = strictjson.UnmarshalKnownKeys(contents, &read); err != nil {
		return order{}, false, fmt.Errorf("the restore's order: %w", err)
	}
	return read, true, nil
}

// writeOrder writes the order durably, replacing the one there.
func writeOrder(directories *instancedir.Directories, written order) error {
	contents, err := json.Marshal(written)
	if err != nil {
		return err
	}
	return directories.WriteRestoreOrder(contents)
}

// RestoreWaits says whether an order waits for the next start: one there and not done.
func RestoreWaits(directories *instancedir.Directories) (bool, error) {
	read, isThere, err := readOrder(directories)
	return isThere && read.State != stateDone, err
}

// Restore carries out a plan, with the server stopped, through an order (file-picker.md §9.3): it
// takes the instance's lock, copies the backup into the restore directory, and makes the restored
// persistent directory there apart from the live one: the present files, the backup's over them,
// the keys the plan's keys' file held (D861 §4), this machine's installation id, the database
// migrated and every sign-in ended (§10). Only then is it swapped in, the old data kept until the
// order ends restored. A backup of what is replaced, key and all, is kept first in the backups
// directory. A stop anywhere is taken up by the next start (ResumeRestore).
func Restore(
	ctx context.Context, directories *instancedir.Directories, plan Plan, now time.Time, options RestoreOptions,
) (result RestoreResult, err error) {
	lock, err := directories.LockInstance()
	if err != nil {
		return result, err
	}
	defer func() { err = errors.Join(err, lock.Release()) }()
	if isWaiting, waitErr := RestoreWaits(directories); waitErr != nil || isWaiting {
		return result, errors.Join(waitErr, ifTrue(isWaiting, ErrRestoreWaits))
	}
	sum, err := directories.CopyIntoRestore(ctx, plan.SourcePath)
	if err != nil {
		return result, err
	}
	asked := order{State: stateAsked, CopySHA256: sum, IsDatabaseOnly: plan.IsDatabaseOnly, WithKeys: plan.keys != nil}
	if writeErr := writeOrder(directories, asked); writeErr != nil {
		return result, writeErr
	}
	return carryOut(ctx, directories, asked, plan.keys, now, options)
}

// ifTrue is err when isTrue, otherwise nil.
func ifTrue(isTrue bool, err error) error {
	if isTrue {
		return err
	}
	return nil
}

// ResumeRestore takes up the order a stop left, if there is one, under the instance's lock, before a
// start opens its database: from asked it makes the restore, from making it ends it not restored, not
// trying again, from swapping or swapped it ends the swap, and at done it clears what is left. It
// returns false when there was no order to carry on, none or one ended before. An ErrMustHalt the start must not pass.
func ResumeRestore(
	ctx context.Context, directories *instancedir.Directories, now time.Time, options RestoreOptions,
) (result RestoreResult, wasThere bool, err error) {
	return underLock(directories, func(read order) (RestoreResult, bool, error) {
		if read.State == stateDone {
			ended, finishErr := finish(directories, read)
			return ended, false, finishErr
		}
		carried, carryErr := carryOut(ctx, directories, read, nil, now, options)
		return carried, true, carryErr
	})
}

// ErrRestoreBeingFinished is an order past its swap's start whose lock another process holds.
var ErrRestoreBeingFinished = errors.New("a restore is being finished; try again once it is")

// FinishSwap ends the swap of an order a stop left at swapping or swapped, under the instance's lock,
// before anything reads the instance's config, which is in the persistent directory being swapped
// (file-picker.md §9.3); an order before it or after it is left as it is, the old data used. It
// returns true when it ended one; the lock held elsewhere is ErrRestoreBeingFinished.
func FinishSwap(directories *instancedir.Directories, now time.Time) (result RestoreResult, wasThere bool, err error) {
	read, isThere, err := readOrder(directories)
	if err != nil || !isThere || (read.State != stateSwapping && read.State != stateSwapped) {
		return result, false, err
	}
	result, wasThere, err = underLock(directories, func(read order) (RestoreResult, bool, error) {
		if read.State != stateSwapping && read.State != stateSwapped {
			return RestoreResult{}, false, nil
		}
		carried, carryErr := endSwap(directories, read, now)
		return carried, true, carryErr
	})
	if errors.Is(err, instancedir.ErrInUse) {
		return result, false, ErrRestoreBeingFinished
	}
	return result, wasThere, err
}

// underLock reads the order under the instance's lock, and hands it to carry when there is one.
func underLock(
	directories *instancedir.Directories, carry func(read order) (RestoreResult, bool, error),
) (result RestoreResult, wasThere bool, err error) {
	if _, isThere, readErr := readOrder(directories); readErr != nil || !isThere {
		return result, false, readErr
	}
	lock, err := directories.LockInstance()
	if err != nil {
		return result, false, err
	}
	defer func() { err = errors.Join(err, lock.Release()) }()
	read, isThere, err := readOrder(directories)
	if err != nil || !isThere {
		return result, false, err
	}
	return carry(read)
}

// ErrNotCancellable is an order past asked: only the start can take it further.
var ErrNotCancellable = errors.New("the restore is past being asked; start the server to finish it")

// CancelRestore takes back an order still at asked, so nothing is restored; one past it is
// ErrNotCancellable, and none is no error.
func CancelRestore(directories *instancedir.Directories, now time.Time) (err error) {
	lock, err := directories.LockInstance()
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, lock.Release()) }()
	read, isThere, err := readOrder(directories)
	if err != nil || !isThere || read.State == stateDone {
		return err
	}
	if read.State != stateAsked {
		return ErrNotCancellable
	}
	ended, err := end(directories, read, OutcomeNotRestored, "cancelled", now)
	if err != nil {
		return err
	}
	_, err = finish(directories, ended)
	return err
}

// carryOut takes an order from its state to done, writing each state as it reaches it. Its keys are the
// opened keys' file's, which only the asking process holds.
func carryOut(
	ctx context.Context, directories *instancedir.Directories, current order, keys map[string][]byte,
	now time.Time, options RestoreOptions,
) (RestoreResult, error) {
	var err error
	switch current.State {
	case stateMaking:
		// A stop while the data was made is not tried again (file-picker.md §9.3): what stopped it
		// would stop it again, and the start would never come.
		current, err = end(directories, current, OutcomeNotRestored,
			"the restore was stopped while the restored data was being made, and is not tried again", now)
		if err != nil {
			return RestoreResult{}, err
		}
	case stateAsked:
		if current.WithKeys && keys == nil {
			current, err = end(directories, current, OutcomeNotRestored, "the restore was stopped before its keys "+
				"were installed, and only the command that asked held them", now)
		} else {
			current, err = stage(ctx, directories, current, keys, now, options)
		}
		if err != nil {
			return RestoreResult{}, err
		}
	}
	return endSwap(directories, current, now)
}

// endSwap takes an order at swapping or swapped to done, and clears what an order at done left; an
// order at any other state it only clears. It needs no context: nothing it does reads the backup.
func endSwap(directories *instancedir.Directories, current order, now time.Time) (RestoreResult, error) {
	var err error
	if current.State == stateSwapping {
		if current, err = swap(directories, current, now); err != nil {
			return RestoreResult{}, err
		}
	}
	if current.State == stateSwapped {
		if discardErr := directories.DiscardCacheDatabase(); discardErr != nil {
			return RestoreResult{}, fmt.Errorf("%w: the restored data is in place, but cache.db could not be "+
				"discarded: %w", ErrMustHalt, discardErr)
		}
		if current, err = end(directories, current, OutcomeRestored, "", now); err != nil {
			return RestoreResult{}, err
		}
	}
	return finish(directories, current)
}

// stage writes making and makes the restored persistent directory; a failure ends the order not
// restored, its reason the failure's, with the live data untouched.
func stage(
	ctx context.Context, directories *instancedir.Directories, current order, keys map[string][]byte,
	now time.Time, options RestoreOptions,
) (order, error) {
	current.State = stateMaking
	if err := writeOrder(directories, current); err != nil {
		return current, err
	}
	if madeErr := makeRestored(ctx, directories, current, keys, now, options); madeErr != nil {
		return end(directories, current, OutcomeNotRestored, madeErr.Error(), now)
	}
	current.State = stateSwapping
	return current, writeOrder(directories, current)
}

// makeRestored makes persistent.new: the present persistent files, the backup's over them, the
// opened keys, this machine's installation id, and the database migrated with every sign-in ended.
func makeRestored(
	ctx context.Context, directories *instancedir.Directories, current order, keys map[string][]byte,
	now time.Time, options RestoreOptions,
) error {
	if err := directories.CheckRestoreCopy(ctx, current.CopySHA256); err != nil {
		return err
	}
	databaseExists, err := directories.PersistentDatabaseExists()
	if err != nil {
		return err
	}
	if databaseExists {
		if keepErr := keepWhatIsReplaced(ctx, directories, now, options.Open); keepErr != nil {
			return keepErr
		}
	}
	staged, err := directories.StageRestore()
	if err != nil {
		return err
	}
	if carryErr := directories.CarryPersistentFilesInto(staged, nil); carryErr != nil {
		return carryErr
	}
	if current.IsDatabaseOnly {
		err = restoreDatabaseOnly(ctx, staged, directories.RestoreCopyPath())
	} else {
		err = staged.RestorePersistentFromArchive(ctx, directories.RestoreCopyPath(), restoringName)
	}
	if err != nil {
		return err
	}
	if keys != nil {
		if err := installKeys(staged, keys); err != nil {
			return err
		}
	}
	if err := carryInstallation(directories, staged); err != nil {
		return err
	}
	return migrateAndEndSignIns(ctx, staged, now, options)
}

// carryInstallation writes this machine's installation id into staged, which no backup holds
// (neverBackedUp), so the restored server is still this machine's.
func carryInstallation(directories, staged *instancedir.Directories) error {
	installation, err := directories.ReadPersistentFile(identity.InstallationFileName)
	if errors.Is(err, instancedir.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	return staged.WritePersistentFile(identity.InstallationFileName, installation)
}

// migrateAndEndSignIns migrates the made database, its snapshot kept in the restore directory, and ends
// every sign-in the backup kept (file-picker.md §10).
func migrateAndEndSignIns(
	ctx context.Context, staged *instancedir.Directories, now time.Time, options RestoreOptions,
) (err error) {
	database, err := store.Open(ctx, staged.PersistentDatabasePath(), options.Open)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, database.Close()) }()
	err = database.Migrate(ctx, store.MigrateOptions{
		SnapshotDirectory: staged.BackupDirectory(), RemoveSnapshotFile: staged.RemoveBackupFile,
		FreeSpaceDatabaseMultiple: options.FreeSpaceDatabaseMultiple,
	})
	if err != nil {
		return err
	}
	return auth.EndSignInsAfterRestore(ctx, database, now)
}

// swap swaps persistent.new in: swapped, it writes swapped; not swapped, it ends the order not restored;
// a must-halt it leaves the order at swapping and returns ErrMustHalt.
func swap(directories *instancedir.Directories, current order, now time.Time) (order, error) {
	outcome, swapErr := directories.SwapInRestore()
	switch outcome {
	case instancedir.Swapped:
		current.State = stateSwapped
		return current, writeOrder(directories, current)
	case instancedir.NotSwapped:
		return end(directories, current, OutcomeNotRestored, swapErr.Error(), now)
	case instancedir.MustHalt:
		return current, fmt.Errorf("%w: %w", ErrMustHalt, swapErr)
	}
	return current, fmt.Errorf("%w: a swap's outcome %d is none known", ErrMustHalt, outcome)
}

// end writes the order done with its outcome.
func end(directories *instancedir.Directories, current order, outcome, reason string, now time.Time) (order, error) {
	current.State, current.Outcome, current.Reason, current.EndedAtMs = stateDone, outcome, reason, now.UnixMilli()
	return current, writeOrder(directories, current)
}

// finish clears what an ended order leaves: persistent.new and the copy, and persistent.old once
// restored. The order stays, done, to say how it ended.
func finish(directories *instancedir.Directories, ended order) (RestoreResult, error) {
	result := RestoreResult{Outcome: ended.Outcome, Reason: ended.Reason}
	outcome, err := directories.FinishRestore(ended.Outcome == OutcomeRestored)
	if outcome == instancedir.MustHalt {
		return result, fmt.Errorf("%w: %w", ErrMustHalt, err)
	}
	result.Leftover = err
	return result, nil
}
