// SPDX-License-Identifier: AGPL-3.0-or-later

package loudness

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/kstenerud/orpheum/internal/core/decide"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// Settings are the settings loudness reads.
type Settings interface {
	Int(ctx context.Context, key settings.Key) (int64, error)
}

// Parts are what the loudness service is built from.
type Parts struct {
	Database *store.Database
	Settings Settings
	// Raises say the version of the recipe wanted of each track; the zero Set is the shipped ones.
	Raises raises.Set
}

// Service says the gain that levels each measured sound of a file's bytes (D226), from the
// measurements a read-through keeps (internal/core/readthrough).
type Service struct {
	database *store.Database
	settings Settings
	// raises say the version of the recipe wanted of each track (Parts.Raises).
	raises raises.Set
}

// Wanted is the version of the loudness recipe the raises want of each audio track of a file's
// bytes, by its stream index (raises.Wanted of raises.FactsOfSound, D649 §2), and of any other the
// newest: Set's.
type Wanted struct {
	set      raises.Set
	byStream map[int64]int
}

// Of is the version wanted of the track of streamIndex.
func (wanted Wanted) Of(streamIndex int64) int {
	if version, has := wanted.byStream[streamIndex]; has {
		return version
	}
	return wanted.set.Newest(raises.LoudnessRecipe)
}

// WantedOf is the version of the loudness recipe set wants of each audio track of probe's file.
func WantedOf(set raises.Set, probe nodeproto.Probe) Wanted {
	wanted := Wanted{set: set, byStream: map[int64]int{}}
	for _, track := range decide.AudioStreams(probe) {
		if facts, err := raises.FactsOfSound(probe, track.StreamIndex); err == nil {
			wanted.byStream[int64(track.StreamIndex)] = set.Wanted(raises.LoudnessRecipe, facts)
		}
	}
	return wanted
}

// WantedOfPayload is WantedOf the kept probe of a file of the bytes with payloadHash; where none is
// kept, or it cannot be read, the newest is wanted of every track.
func WantedOfPayload(
	ctx context.Context, queries *sqlcgen.Queries, set raises.Set, payloadHash []byte,
) (Wanted, error) {
	probeJSON, err := store.OrNotFound(queries.GetProbeOfPayload(ctx, payloadHash))
	switch {
	case errors.Is(err, store.ErrNotFound):
		return Wanted{set: set}, nil
	case err != nil:
		return Wanted{}, fmt.Errorf("read the probe of the measured bytes: %w", err)
	}
	probe, err := library.DecodeProbe(probeJSON)
	if err != nil {
		return Wanted{set: set}, nil //nolint:nilerr // an unreadable probe wants the newest, as none
	}
	return WantedOf(set, probe), nil
}

// Levelling are the measurements of rows that level their sounds: of each track's mix, the newest
// measured, not failed, at or below the version wanted of the track. A failure levels nothing and
// leaves an older measurement levelling: the older one levels until the new one is made (D649 §8), and
// a failed one is not made. One of a newer recipe than wanted levels nothing. The rows are in order of
// track, mix and recipe, as ListLoudnessOfPayload gives them.
func Levelling(rows []sqlcgen.ListLoudnessOfPayloadRow, wanted Wanted) []sqlcgen.ListLoudnessOfPayloadRow {
	return newestAtOrBelowWanted(rows, wanted, func(row sqlcgen.ListLoudnessOfPayloadRow) bool {
		return row.Failure == nil
	})
}

// newestAtOrBelowWanted are, of each track's mix, the newest of the rows taken that is kept at or
// below the version wanted of the track.
func newestAtOrBelowWanted(
	rows []sqlcgen.ListLoudnessOfPayloadRow, wanted Wanted, takes func(sqlcgen.ListLoudnessOfPayloadRow) bool,
) []sqlcgen.ListLoudnessOfPayloadRow {
	var newest []sqlcgen.ListLoudnessOfPayloadRow
	for _, row := range rows {
		if row.Recipe > int64(wanted.Of(row.StreamIndex)) || !takes(row) {
			continue
		}
		if last := len(newest) - 1; last >= 0 && newest[last].StreamIndex == row.StreamIndex &&
			newest[last].MeasuredMix == row.MeasuredMix {
			newest[last] = row
			continue
		}
		newest = append(newest, row)
	}
	return newest
}

// IsOwed is whether a file's bytes are owed a measurement, rows being every one kept of them, failed
// or not: none is kept at or below the version wanted of its track, as before any was made or where
// only a newer recipe's than wanted is kept, or a track's newest so kept is of an older recipe than
// the one wanted of it (D649 §2). A failure at the wanted version is not owed again, though an older
// measurement levels (Levelling). A track with none while another has one is not owed, as before
// raises: its read gave it nothing.
func IsOwed(rows []sqlcgen.ListLoudnessOfPayloadRow, wanted Wanted) bool {
	kept := newestAtOrBelowWanted(rows, wanted, func(sqlcgen.ListLoudnessOfPayloadRow) bool { return true })
	return len(kept) == 0 || isAnyBelowWanted(kept, wanted)
}

// IsOwedByARaise is whether a file's bytes are owed a measurement because a raise wants one again
// (D649 §6): a track's newest kept at or below the version wanted of it is of an older recipe. Bytes
// never measured are owed (IsOwed), but not by a raise.
func IsOwedByARaise(rows []sqlcgen.ListLoudnessOfPayloadRow, wanted Wanted) bool {
	return isAnyBelowWanted(newestAtOrBelowWanted(rows, wanted,
		func(sqlcgen.ListLoudnessOfPayloadRow) bool { return true }), wanted)
}

// isAnyBelowWanted is whether any of rows is of an older recipe than the one wanted of its track.
func isAnyBelowWanted(rows []sqlcgen.ListLoudnessOfPayloadRow, wanted Wanted) bool {
	return slices.ContainsFunc(rows, func(row sqlcgen.ListLoudnessOfPayloadRow) bool {
		return row.Recipe < int64(wanted.Of(row.StreamIndex))
	})
}

// isEachAtOrBelowEveryWanted is whether every row's recipe is at or below the least version set may
// want of any file, its newest raise that concerns every file: then the newest of each is the one that
// levels, whatever the file's facts, and its probe need not be read.
func isEachAtOrBelowEveryWanted(set raises.Set, rows []sqlcgen.ListLoudnessOfPayloadRow) bool {
	least := 0
	for _, raise := range set.Since(raises.LoudnessRecipe, 0) {
		if len(raise.Concerns) == 0 {
			least = raise.Version
		}
	}
	return !slices.ContainsFunc(rows, func(row sqlcgen.ListLoudnessOfPayloadRow) bool {
		return row.Recipe > int64(least)
	})
}

// NewService returns the loudness service.
func NewService(parts Parts) *Service {
	return &Service{database: parts.Database, settings: parts.Settings, raises: parts.Raises}
}

// aim reads the level and the most a sound is raised from their settings.
func (service *Service) aim(ctx context.Context) (decide.LoudnessAim, error) {
	target, err := service.settings.Int(ctx, settings.LoudnessTargetLUFS)
	if err != nil {
		return decide.LoudnessAim{}, fmt.Errorf("read loudnessTargetLufs: %w", err)
	}
	maxRaise, err := service.settings.Int(ctx, settings.LoudnessMaxRaiseDB)
	if err != nil {
		return decide.LoudnessAim{}, fmt.Errorf("read loudnessMaxRaiseDb: %w", err)
	}
	return decide.LoudnessAim{TargetLUFS: float64(target), MaxRaiseDB: float64(maxRaise)}, nil
}

// Levels are the gains that level each measured sound of the bytes with payloadHash, each as the
// newest measurement kept at or below the version of the recipe wanted of its track measured it
// (Levelling): an older recipe's levels it until the wanted one is measured (D649 §8), and a newer
// recipe's than wanted, which a release going back leaves, levels nothing (D536 §3).
func (service *Service) Levels(ctx context.Context, payloadHash []byte) (decide.Levels, error) {
	aim, err := service.aim(ctx)
	if err != nil {
		return nil, err
	}
	queries := service.database.Read()
	rows, err := queries.ListLoudnessOfPayload(ctx, payloadHash)
	if err != nil {
		return nil, fmt.Errorf("read the loudness: %w", err)
	}
	wanted := Wanted{set: service.raises}
	if !isEachAtOrBelowEveryWanted(service.raises, rows) {
		if wanted, err = WantedOfPayload(ctx, queries, service.raises, payloadHash); err != nil {
			return nil, err
		}
	}
	rows = Levelling(rows, wanted)
	levels := make(decide.Levels, len(rows))
	for _, row := range rows {
		measured := decide.Measured{
			IntegratedLUFS: row.IntegratedLUFS, TruePeakDBTP: row.TruePeakDBTP, IsFailure: row.Failure != nil,
		}
		if level, isMeasured := decide.LevellingOf(measured, aim); isMeasured {
			levels[decide.SoundKey{StreamIndex: row.StreamIndex, Mix: row.MeasuredMix}] = level
		}
	}
	return levels, nil
}
