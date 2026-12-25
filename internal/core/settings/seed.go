// SPDX-License-Identifier: AGPL-3.0-or-later

package settings

import (
	"context"
	"fmt"
	"slices"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// SeedReport is what a seed did, and what it found and left alone.
type SeedReport struct {
	// Inserted are the settings that had no row and now have their starting value.
	Inserted []Key
	// Updated are settings nobody changed whose starting value this release changed: they now
	// have the new one. A setting a person set is never updated (D201).
	Updated []Key
	// Unused are rows no setting reads. They are reported, never deleted (D202).
	Unused []UnusedSetting
	// Raised are argon2id costs a person set below their floor, which an older release allowed
	// (D861 §1): they now hold the floor, still marked as set.
	Raised []RaisedSetting
}

// RaisedSetting is a stored number Seed raised to its setting's floor: the value it held and the
// value it holds now.
type RaisedSetting struct {
	Key      Key
	Was, Now int64
}

// Seed writes the starting value of every setting that has no row: all of them on a new
// server, on an upgrade the keys the new release introduced, and any row that was removed. A row
// nobody changed follows its starting value, so a release that changes one — to fix a bad
// choice — moves it; a row a person set, even to the starting value, is never touched. It also
// reports the rows nothing reads. The server seeds at every start, before anything reads a setting
// (D201, D202). An argon2id cost a person set below its floor is raised to it and reported, so no
// password is hashed under it (D861 §1); any other setting set outside bounds a release narrowed is read
// as stored (D541 §3).
func (service *Service) Seed(ctx context.Context) (SeedReport, error) {
	report := SeedReport{Inserted: []Key{}, Updated: []Key{}, Unused: []UnusedSetting{}, Raised: []RaisedSetting{}}
	setAt := service.clock.Now().UnixMilli()
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		rows, err := queries.ListSettings(ctx)
		if err != nil {
			return fmt.Errorf("list setting keys: %w", err)
		}
		report.Unused = unusedIn(rows)
		rowByKey := map[string]sqlcgen.Setting{}
		for _, row := range rows {
			rowByKey[row.Key] = row
		}
		for _, definition := range Registry() {
			row, isPresent := rowByKey[string(definition.Key)]
			if seedErr := seedOne(ctx, queries, definition, isPresent, setAt, &report); seedErr != nil {
				return seedErr
			}
			if isPresent && row.IsModified == 1 && isRaisedToItsFloor(definition.Key) {
				if raiseErr := raiseToFloor(ctx, queries, definition, row, setAt, &report); raiseErr != nil {
					return raiseErr
				}
			}
		}
		return nil
	})
	service.readStored(ctx)
	return report, err
}

// seedOne writes a missing setting's starting value, or moves an unmodified one to it.
func seedOne(
	ctx context.Context, queries *sqlcgen.Queries, definition Definition, isPresent bool, setAt int64,
	report *SeedReport,
) error {
	start := compactJSON(definition.StartJSON)
	if !isPresent {
		err := queries.InsertSettingIfMissing(ctx, sqlcgen.InsertSettingIfMissingParams{
			Key: string(definition.Key), ValueJSON: start, SetAtMs: setAt,
		})
		if err != nil {
			return fmt.Errorf("seed %s: %w", definition.Key, err)
		}
		report.Inserted = append(report.Inserted, definition.Key)
		return nil
	}
	updatedCount, err := queries.UpdateUnmodifiedSetting(ctx, sqlcgen.UpdateUnmodifiedSettingParams{
		Key: string(definition.Key), ValueJSON: start, SetAtMs: setAt,
	})
	if err != nil {
		return fmt.Errorf("update %s to its starting value: %w", definition.Key, err)
	}
	if updatedCount > 0 {
		report.Updated = append(report.Updated, definition.Key)
	}
	return nil
}

// isRaisedToItsFloor says whether a start enforces key's floor on a stored value: only argon2id's
// costs, whose floor is OWASP's (D861 §1). Every other setting is read as stored (D541 §3).
func isRaisedToItsFloor(key Key) bool {
	return slices.Contains([]Key{Argon2MemoryKiB, Argon2Iterations, Argon2Parallelism}, key)
}

// raiseToFloor raises a number a person set below its setting's floor to the floor, keeping who set it
// and its mark as set. An unmodified row needs none: it follows its starting value, which is above.
func raiseToFloor(
	ctx context.Context, queries *sqlcgen.Queries, definition Definition, row sqlcgen.Setting, setAt int64,
	report *SeedReport,
) error {
	var stored int64
	if err := strictjson.Unmarshal([]byte(row.ValueJSON), &stored); err != nil {
		return nil //nolint:nilerr // not a whole number: a read refuses it, as it would without the floor
	}
	if stored >= definition.Minimum {
		return nil
	}
	err := upsert(ctx, queries, settingWrite{
		key: row.Key, value: fmt.Sprint(definition.Minimum), setByUserID: row.SetByUserID, setAt: setAt,
		isModified: true,
	})
	if err != nil {
		return fmt.Errorf("raise %s to its floor: %w", definition.Key, err)
	}
	report.Raised = append(report.Raised, RaisedSetting{Key: definition.Key, Was: stored, Now: definition.Minimum})
	return nil
}
