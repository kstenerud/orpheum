// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"context"
	"fmt"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// ForgetPreferencesOf deletes a removed person's preferences (D173 §4.6), their limited networks
// among them (D769). It writes through queries, the transaction that removes them
// (auth.RemoveUser).
func ForgetPreferencesOf(ctx context.Context, queries *sqlcgen.Queries, userID int64) error {
	if err := queries.DeletePreferencesOfUser(ctx, userID); err != nil {
		return fmt.Errorf("delete user %d's preferences: %w", userID, err)
	}
	if err := queries.DeleteLimitedNetworksOfUser(ctx, userID); err != nil {
		return fmt.Errorf("delete user %d's limited networks: %w", userID, err)
	}
	return nil
}

// ForgetPreferencesOfDevice deletes the choices kept at a removed device's scope (D103): its sound's
// range (D336 §2), its quality for limited networks (D850 §1) and whether its unnamed network is
// limited (D850 §3). It writes through queries, the transaction that removes the device
// (auth.RemoveDevice).
func ForgetPreferencesOfDevice(ctx context.Context, queries *sqlcgen.Queries, deviceID int64) error {
	if err := queries.DeletePreferencesOfDevice(ctx, deviceID); err != nil {
		return fmt.Errorf("delete device %d's preferences: %w", deviceID, err)
	}
	return nil
}

// ForgetPreferencesOfPurgedFiles deletes what each person chose in removed files about to be
// deleted (D306 §8): their subtitle and audio choices and offsets were about those files alone.
// It is given the files' ids as a JSON array, and writes through queries, the transaction that
// deletes them (library.FilePurger.PurgeRemovedFiles).
func ForgetPreferencesOfPurgedFiles(ctx context.Context, queries *sqlcgen.Queries, fileIDsJSON string) error {
	if err := queries.DeletePreferencesOfPurgedFiles(ctx, fileIDsJSON); err != nil {
		return fmt.Errorf("delete the choices made in the files: %w", err)
	}
	return nil
}

// MoveChoicesToCopysFile moves what each person chose in a file confirmed to be a copy of another onto
// that file, where they chose nothing of it there, in the copy's confirmation (library.CopyFold, D363
// §2); what they chose of it in both, the file's stays. Every person's sound offset moves the same
// way (D537): the bytes are the same, and so is their sound's shift.
func MoveChoicesToCopysFile(ctx context.Context, queries *sqlcgen.Queries, fromFileID, toFileID int64) error {
	err := queries.MoveFilePreferencesToFile(ctx, sqlcgen.MoveFilePreferencesToFileParams{
		ToFile: toFileID, FromFile: fromFileID,
	})
	if err == nil {
		err = queries.DeleteFilePreferencesOfFile(ctx, fromFileID)
	}
	if err == nil {
		err = queries.MoveFileSoundOffsetToFile(ctx, sqlcgen.MoveFileSoundOffsetToFileParams{
			ToFile: toFileID, FromFile: fromFileID,
		})
	}
	if err == nil {
		err = queries.DeleteFileSoundOffset(ctx, fromFileID)
	}
	if err != nil {
		return fmt.Errorf("move the choices made in file %d to file %d: %w", fromFileID, toFileID, err)
	}
	return nil
}
