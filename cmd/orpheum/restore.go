// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"errors"
	"fmt"
	"io"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/backup"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/localtime"
)

// restoreOptions are how a restore opens the database it makes and migrates it, from the file, and
// zone, the machine's, in which the copy kept of what it replaces is named: a restore names it before
// any database is open to read the server's chosen zone from.
func (config *Config) restoreOptions(zone localtime.Zone) backup.RestoreOptions {
	return backup.RestoreOptions{
		Open: config.openOptions(), FreeSpaceDatabaseMultiple: config.Database.MigrateFreeSpaceDBMultiple,
		Zone: zone,
	}
}

// resumeRestore takes up a restore's order a stop left, before the core reads anything else of its
// instance (file-picker.md §9.3), and then reads config and report again, as the restore may have
// replaced them. The result is nil when there was no order to carry on.
func resumeRestore(
	ctx context.Context, config *Config, report *ConfigReport, zone localtime.Zone,
) (*backup.RestoreResult, error) {
	directories, err := instancedir.Open(config.Instance.paths())
	if err != nil {
		return nil, err
	}
	result, wasThere, err := backup.ResumeRestore(ctx, directories, clock.System{}.Now(), config.restoreOptions(zone))
	if err != nil || !wasThere {
		return nil, err
	}
	*config, *report, err = loadInstanceConfig(config.Instance.directory, kindCore)
	return &result, err
}

// restoreStatusOf is what GET /health tells of the restore order in directories, read at each ask by
// the time on wallClock (backup.RestoreStatus).
func restoreStatusOf(
	directories *instancedir.Directories, wallClock clock.Clock,
) func() (restoreID, status string, err error) {
	return func() (string, string, error) {
		return backup.RestoreStatus(directories, wallClock.Now())
	}
}

// mustHalt says whether err is a restore's order the start must not pass (backup.ErrMustHalt).
func mustHalt(err error) bool {
	return errors.Is(err, backup.ErrMustHalt)
}

// haltForRestore is a start a restore's order stopped where only a person can judge the data
// (file-picker.md §9.3): it says why and waits, without exiting, until it is stopped, as a supervisor
// would start an exited server again, and every start would stop at the same place.
func haltForRestore(ctx context.Context, stderr io.Writer, err error) int {
	status := write(stderr, "orpheum: "+err.Error()+"\n"+haltedForRestore, exitFailure)
	<-ctx.Done()
	return status
}

// haltedForRestore is what a start halted by a restore's order says after why.
const haltedForRestore = "The server is halted and will not start until a person has looked at its data folder: " +
	"the restore's order and what it left are in restore/ beside persistent/. Stop it to end the wait.\n"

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
