// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"time"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// The places a restore may take a backup from (file-picker.md §9.2): the backups directory, and the
// backup copies folder when the server has one.
const (
	PlaceBackups = "backups"
	PlaceCopies  = "copies"
)

// CheckKeptFor is how long a check's copy is kept for the restore it may be asked for, by the
// server's clock (file-picker.md §9.2).
const CheckKeptFor = 10 * time.Minute

var (
	// ErrNoSuchPlace is a place the server does not have: no backup copies folder.
	ErrNoSuchPlace = errors.New("the server has no such place to restore a backup from")
	// ErrCheckGone is a check this server does not hold: ended, replaced by the next, or older than
	// CheckKeptFor.
	ErrCheckGone = errors.New("the check of that backup has ended; check it again")
	// ErrKeysPasswordNeeded is a restore asked of a backup with sealed keys, without their password or
	// the choice to go without them.
	ErrKeysPasswordNeeded = errors.New("the backup's keys need their password, or the choice to restore without them")
)

// heldCheck is the one check the server holds: its id, the plan made of its copy, and stop, closed to
// end the goroutine that removes it after CheckKeptFor.
type heldCheck struct {
	id   string
	plan Plan
	stop chan struct{}
}

// Check is a backup checked for a restore: its id, which a restore names, the plan made of its copy,
// and the size and modified time of the file read.
type Check struct {
	ID         string
	Plan       Plan
	SizeBytes  int64
	ModifiedAt time.Time
}

// FolderOf is where place is on the server's machine, ErrNoSuchPlace when it has no such place.
func (service *Service) FolderOf(place string) (string, error) {
	switch {
	case place == PlaceBackups:
		return service.directories.BackupDirectory(), nil
	case place == PlaceCopies && service.copies != nil:
		return service.copies.Directory(), nil
	default:
		return "", fmt.Errorf("%q: %w", place, ErrNoSuchPlace)
	}
}

// CheckBackup copies the file at path, absolute on the server's machine and anywhere its process can
// read (D888), into the restore directory with the keys' file beside it, makes the plan of the copy,
// and holds it as the server's one check, ending the one before: the copy is removed after CheckKeptFor
// unless a restore of it was asked first (file-picker.md §9.2). A path instancedir.SplitChosenFile
// refuses, or whose name has no backup's ending (ErrNoBackupEnding), is refused before anything is
// opened. A check still being made is ended, and waited for, first. A copy whose plan fails, or whose
// check is ended before it answers, is removed at once.
func (service *Service) CheckBackup(ctx context.Context, path string) (Check, error) {
	folder, name, err := instancedir.SplitChosenFile(path)
	if err != nil {
		return Check{}, fmt.Errorf("check a backup: %w", err)
	}
	if !HasBackupEnding(name) {
		return Check{}, fmt.Errorf("%s: %w", name, ErrNoBackupEnding)
	}
	ctx, making := service.startMaking(ctx)
	defer service.doneMaking(making)
	service.checkMutex.Lock()
	defer service.checkMutex.Unlock()
	if endErr := service.endCheckLocked(); endErr != nil {
		return Check{}, endErr
	}
	check, err := service.checkBackupLocked(ctx, folder, name)
	if err != nil && ctx.Err() != nil { // ended by the next check, or its request gone
		return Check{}, fmt.Errorf("%w: %w", ErrCheckGone, err)
	}
	return check, err
}

// checkMakingNow is the check being made: end ends it.
type checkMakingNow struct {
	end context.CancelFunc
}

// startMaking ends the check being made, if any, and makes ctx's the one: ctx, cancelled by the next.
func (service *Service) startMaking(ctx context.Context) (context.Context, *checkMakingNow) {
	ctx, end := context.WithCancel(ctx)
	making := &checkMakingNow{end: end}
	service.makingMutex.Lock()
	defer service.makingMutex.Unlock()
	if service.making != nil {
		service.making.end()
	}
	service.making = making
	return ctx, making
}

// doneMaking ends making's context, and forgets it unless the next check has begun since.
func (service *Service) doneMaking(making *checkMakingNow) {
	making.end()
	service.makingMutex.Lock()
	defer service.makingMutex.Unlock()
	if service.making == making {
		service.making = nil
	}
}

// checkBackupLocked is CheckBackup once the check before is ended, its caller holding checkMutex.
func (service *Service) checkBackupLocked(ctx context.Context, folder, name string) (Check, error) {
	id := rand.Text()
	copyForCheck := service.copyForCheck
	if copyForCheck == nil {
		copyForCheck = service.directories.CopyForCheck
	}
	copied, err := copyForCheck(ctx, folder, name, KeysFileName, id)
	if err != nil {
		return Check{}, err
	}
	plan, err := makePlan(ctx, service.directories, copied.Path, id, service.clock.Now(), service.Zone(ctx))
	if err != nil {
		return Check{}, errors.Join(err, service.directories.RemoveCheck(id))
	}
	held := &heldCheck{id: id, plan: plan, stop: make(chan struct{})}
	service.check = held
	timer := service.clock.NewTimer(CheckKeptFor)
	logger := service.logger
	if logger == nil {
		logger = slog.New(slog.DiscardHandler)
	}
	guard.Go(context.WithoutCancel(ctx), logger, "restoreCheckKept", func() {
		select {
		case <-timer.C():
			service.checkMutex.Lock()
			defer service.checkMutex.Unlock()
			if service.check == held {
				service.logIfCheckNotRemoved(service.endCheckLocked())
			}
		case <-held.stop:
			timer.Stop()
		}
	})
	return Check{ID: id, Plan: plan, SizeBytes: copied.SizeBytes, ModifiedAt: copied.ModifiedAt}, nil
}

// EndCheck ends the check id and removes its copy; ErrCheckGone when the server holds no such check.
func (service *Service) EndCheck(id string) error {
	service.checkMutex.Lock()
	defer service.checkMutex.Unlock()
	if service.check == nil || service.check.id != id {
		return ErrCheckGone
	}
	return service.endCheckLocked()
}

// endCheckLocked ends the check the server holds, if any, and removes its copy, its caller holding
// checkMutex.
func (service *Service) endCheckLocked() error {
	if service.check == nil {
		return nil
	}
	held := service.check
	service.check = nil
	close(held.stop)
	return service.directories.RemoveCheck(held.id)
}

// RestoreChoice is what a person chose of a checked backup's sealed keys: their password, or to
// restore without them.
type RestoreChoice struct {
	KeysPassword secrets.Value
	WithoutKeys  bool
}

// AskRestore asks for the restore of the backup check id copied, as restoreID, the keys opened as
// choice says, and ends the check: the order keeps its own copy (Ask). ErrCheckGone when the server
// holds no such check; ErrKeysPasswordNeeded when the backup has sealed keys and choice neither opens
// them nor goes without; secrets.ErrWrongKeysPassword and secrets.ErrKeysNotThisBackups as OpenKeys
// says; ErrRestoreWaits while another order waits.
func (service *Service) AskRestore(ctx context.Context, id string, choice RestoreChoice, restoreID string) error {
	return service.askRestore(ctx, id, choice, restoreID, rand.Reader)
}

func (service *Service) askRestore(
	ctx context.Context, id string, choice RestoreChoice, restoreID string, random io.Reader,
) error {
	service.checkMutex.Lock()
	defer service.checkMutex.Unlock()
	if service.check == nil || service.check.id != id {
		return ErrCheckGone
	}
	plan := service.check.plan
	if plan.NeedsKeysPassword() && !choice.WithoutKeys {
		if choice.KeysPassword.IsZero() {
			return ErrKeysPasswordNeeded
		}
		opened, err := plan.OpenKeys(choice.KeysPassword)
		if err != nil {
			return err
		}
		plan = opened
	}
	if err := Ask(ctx, service.directories, plan, restoreID, random); err != nil {
		return err
	}
	return service.endCheckLocked()
}

// logIfCheckNotRemoved logs err, a check's copy that could not be removed past its time, which nothing
// else hears of: the next start removes it (instancedir.RemoveChecks).
func (service *Service) logIfCheckNotRemoved(err error) {
	if err != nil && service.logger != nil {
		service.logger.Warn("a backup's copy checked for a restore could not be removed past its time; the next "+
			"start removes it", slogx.EventKey, "restoreCheckNotRemoved", "err", err)
	}
}
