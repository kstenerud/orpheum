// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"fmt"
	"log/slog"
	"os"
	"time"

	"github.com/kstenerud/orpheum/internal/node/chunks"
	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/prepared"
	"github.com/kstenerud/orpheum/internal/node/speedtrial"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/diskspace"
	"github.com/kstenerud/orpheum/internal/platform/readonly"
)

// preparedDirectory is the node's prepared directory: opened for the byte socket to read, the
// maker of the chunks it holds, and the shelf that keeps it within its budget (D217 §5). Its zero
// value is a node that makes no chunks.
type preparedDirectory struct {
	root       *confine.MediaRoot
	chunkMaker *chunks.Maker
	shelf      *prepared.Shelf
	// speedTrials are the node's start-up speed trials of making chunks (internal/node/speedtrial).
	speedTrials *speedtrial.Trials
}

// shut ends what the node did in its prepared directory: its speed trials first, waited for, so none
// writes on, then the directory itself.
func (directory preparedDirectory) shut() {
	directory.speedTrials.Stop()
	readonly.Close(directory.root)
}

// preparedBudget is what the node's config says its prepared directory may hold (D217 §5).
func preparedBudget(config Config) prepared.Budget {
	return prepared.Budget{
		MaxBytes:             config.Node.PreparedBudgetGiB * diskspace.BytesPerGiB,
		KeptAfterLastPlay:    time.Duration(config.Node.PreparedKeptAfterPlayHours) * time.Hour,
		WatchedWithin:        time.Duration(config.Node.PreparedWatchedMinutes) * time.Minute,
		DiskUsedLimitPercent: int(config.Node.PreparedDiskUsedLimitPercent),
		MinFreeBytes:         config.Node.PreparedDiskMinFreeMiB << 20,
	}
}

// openPreparedDirectory makes the node's prepared directory, in its instance's cache directory
// (D242 §3), if it is missing, and opens it.
func openPreparedDirectory(
	config Config, runner *execx.Runner, encoder encode.Encoding, hello nodeproto.Hello, logger *slog.Logger,
) (preparedDirectory, error) {
	path := config.Instance.preparedDir()
	if err := os.MkdirAll(path, 0o750); err != nil {
		return preparedDirectory{}, fmt.Errorf("make the prepared directory: %w", err)
	}
	root, err := confine.OpenMediaRoot(path)
	if err != nil {
		return preparedDirectory{}, err
	}
	shelf := prepared.New(root.Path(), preparedBudget(config), clock.System{}, logger)
	directory := preparedDirectory{root: root, shelf: shelf}
	directory.speedTrials = speedTrialsOf(config, runner, hello, encoder, directory, logger)
	// The maker asks the trials at each run, so what they find once ended holds from the next (D663 §4).
	directory.chunkMaker = chunks.NewMaker(
		runner, shelf, root.Path(), encoder, directory.speedTrials.CardCannotDecode, logger)
	return directory, nil
}
