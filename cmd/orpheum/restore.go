// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/backup"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/platform/clock"
)

// restoreOptions are how a restore opens the database it makes and migrates it, from the file.
func (config *Config) restoreOptions() backup.RestoreOptions {
	return backup.RestoreOptions{
		Open: config.openOptions(), FreeSpaceDatabaseMultiple: config.Database.MigrateFreeSpaceDBMultiple,
	}
}

// resumeRestore takes up a restore's order a stop left, before the core reads anything else of its
// instance (file-picker.md §9.3), and then reads config and report again, as the restore may have
// replaced them. The result is nil when there was no order to carry on.
func resumeRestore(ctx context.Context, config *Config, report *ConfigReport) (*backup.RestoreResult, error) {
	directories, err := instancedir.Open(config.Instance.paths())
	if err != nil {
		return nil, err
	}
	result, wasThere, err := backup.ResumeRestore(ctx, directories, clock.System{}.Now(), config.restoreOptions())
	if err != nil || !wasThere {
		return nil, err
	}
	*config, *report, err = loadInstanceConfig(config.Instance.directory, kindCore)
	return &result, err
}

// finishSwap ends the swap of a restore a stop left part way, before the full config, which is in the
// persistent directory being swapped, is read (file-picker.md §9.3): any command loading a core's
// config does, so none fails on the missing file and leaves the swap unfinished.
func finishSwap(instance Instance) error {
	if hasOrder, err := instancedir.HasRestoreOrder(instance.PersistentDir); err != nil || !hasOrder {
		return err
	}
	directories, err := instancedir.Open(instance.paths())
	if err != nil {
		return err
	}
	_, _, err = backup.FinishSwap(directories, clock.System{}.Now())
	return err
}

// refuseWhileRestoreWaits refuses a command that changes the instance while a restore's order waits
// for the next start: what it changed, the start would replace (file-picker.md §9.3).
func refuseWhileRestoreWaits(config Config) error {
	directories, err := instancedir.Open(config.Instance.paths())
	if err != nil {
		return err
	}
	isWaiting, err := backup.RestoreWaits(directories)
	if err != nil || !isWaiting {
		return err
	}
	return backup.ErrRestoreWaits
}

// checkRestoreWaits is doctor's word on a restore's order that waits for the next start, nil when
// none does.
func checkRestoreWaits(directories *instancedir.Directories) *finding {
	isWaiting, err := backup.RestoreWaits(directories)
	if err != nil {
		return &finding{api.VerdictFailure, "a restore's order cannot be read", err.Error()}
	}
	if !isWaiting {
		return nil
	}
	return &finding{
		api.VerdictWarning, "a restore waits for the next start",
		"start the server to finish it, or run `orpheum restore --cancel` while it is still only asked",
	}
}

// sayRestored is what a restore that ended says.
func sayRestored(result backup.RestoreResult) string {
	said := "Restored. Every sign-in is ended: everyone signs in again.\n"
	if result.Outcome != backup.OutcomeRestored {
		said = fmt.Sprintf("Nothing was restored: %s. What was there before is as it was.\n", result.Reason)
	}
	if result.Leftover != nil {
		said += fmt.Sprintf("What the restore left could not all be cleared: %v\n", result.Leftover)
	}
	return said
}
