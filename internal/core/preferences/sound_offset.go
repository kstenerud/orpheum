// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"context"
	"fmt"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// A file's sound offset (D537) moves its sound from its picture, in milliseconds, later when positive
// and earlier when negative, as a device's sound offset does; a player plays the file with the two
// added. It is an admin's, for every person, kept in file_sound_offset (D754 §3, amending D537 §3:
// a person's own offset is gone, and the rows of its old axis, sound_offset_ms, are read by nothing).
// It is the file's, not its video's, and a rescan keeps it: a person entered it (D535 §6).

// SoundOffsetLimitMs is how far a file's sound offset moves its sound at most, either way: as far as
// a device's does.
const SoundOffsetLimitMs = 2000

// FileSoundOffset is a file's sound offset as a playback of it starts with (D537, D754 §3).
type FileSoundOffset struct {
	// EveryonesMs is every person's, an admin's; 0 for a file in step.
	EveryonesMs int64
}

// fileSoundOffset reads a file's sound offset through queries.
func fileSoundOffset(ctx context.Context, queries *sqlcgen.Queries, fileID int64) (FileSoundOffset, error) {
	everyones, err := queries.GetFileSoundOffset(ctx, fileID)
	if err != nil {
		return FileSoundOffset{}, fmt.Errorf("read the sound offset of file %d: %w", fileID, err)
	}
	return FileSoundOffset{EveryonesMs: everyones}, nil
}

// KeepEveryonesSoundOffset keeps a file's sound offset for every person, through queries, the
// transaction that found the file: an admin's (D537, D754 §3). 0 puts the file back in step.
func (service *Service) KeepEveryonesSoundOffset(
	ctx context.Context, queries *sqlcgen.Queries, fileID, offsetMs int64,
) error {
	var err error
	if offsetMs == 0 {
		err = queries.DeleteFileSoundOffset(ctx, fileID)
	} else {
		err = queries.SetFileSoundOffset(ctx, sqlcgen.SetFileSoundOffsetParams{
			FileID: fileID, OffsetMs: offsetMs, SetAtMs: service.clock.Now().UnixMilli(),
		})
	}
	if err != nil {
		return fmt.Errorf("keep every person's sound offset of file %d: %w", fileID, err)
	}
	return nil
}
