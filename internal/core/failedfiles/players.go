// SPDX-License-Identifier: AGPL-3.0-or-later

package failedfiles

import (
	"context"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// The codes of a player's failure that can be a file's fault (D590 §1), as the player names them
// (web/packages/player's PlaybackFailure).
const (
	// CodeCannotMake is a chunk the server could not make: the file's fault, always.
	CodeCannotMake = "cannotMake"
	// CodeDecode is a player that could not decode: the file's fault once a second device has
	// failed so on the file, and the device's until then.
	CodeDecode = "decode"
)

// PlayerFailure is a player's fatal failure as a signed-in page, or a cast receiver's guest
// session, reported it: never a stranger's (D590 §3).
type PlayerFailure struct {
	FileID int64
	// DeviceID is the device the reporting session was signed in on (0 for a session from before
	// devices): a decode failure is the file's fault only once a second device reports one.
	DeviceID int64
	// Code is the player's code of the failure.
	Code string
	// Words are what failed, as the player said it, for the admin's eyes.
	Words string
}

// isFilesFault is whether a player's failure of code may be its file's fault (D590 §1), and whether
// it waits for a second device before it is: network, aborted and tooBusy never are; unsupported
// and hlsUnsupported are the device's; diskFull is the server's; unknown waits for its detail.
func isFilesFault(code string) (isFault, waitsForASecondDevice bool) {
	switch code {
	case CodeCannotMake:
		return true, false
	case CodeDecode:
		return true, true
	default:
		return false, false
	}
}

// PlayerFailed keeps a player's failure that may be its file's fault, to be listed under it as its
// play (D590 §1): a chunk the server could not make at once, a failure to decode once a second
// device has failed so on the file. Any other failure, and one of a file that is not there, keeps
// nothing. It says whether it kept the failure.
func (lister *Lister) PlayerFailed(ctx context.Context, failure PlayerFailure) (bool, error) {
	isFault, waits := isFilesFault(failure.Code)
	if !isFault || failure.FileID <= 0 {
		return false, nil
	}
	var soleDevice *int64
	if waits {
		soleDevice = &failure.DeviceID
	}
	err := lister.parts.Database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return queries.RecordPlayerFailure(ctx, sqlcgen.RecordPlayerFailureParams{
			FileID: failure.FileID, Code: failure.Code, Failure: failure.Code + ": " + failure.Words,
			FailedOnVersion: lister.parts.Version, FailedAtMs: lister.parts.Clock.Now().UnixMilli(),
			SoleDeviceID: soleDevice,
		})
	})
	if err != nil {
		return false, fmt.Errorf("keep the player's failure of file %d: %w", failure.FileID, err)
	}
	return true, nil
}

// played are the players' failures that are their file's fault, one row a file however many codes
// it failed with: their newest words and version, their first and last time, and how many there
// were.
func (lister *Lister) played(ctx context.Context) ([]Row, error) {
	failures, err := lister.parts.Database.Read().ListPlayerFailures(ctx)
	if err != nil {
		return nil, fmt.Errorf("list the players' failures: %w", err)
	}
	var rows []Row
	for _, failure := range failures { // ordered by file and last time
		firstAt, lastAt := time.UnixMilli(failure.FirstFailedAtMs), time.UnixMilli(failure.LastFailedAtMs)
		if last := len(rows) - 1; last >= 0 && rows[last].FileID == failure.FileID {
			row := &rows[last]
			row.Error, row.Version, row.LastAt = failure.Failure, failure.FailedOnVersion, lastAt
			if firstAt.Before(row.FirstAt) {
				row.FirstAt = firstAt
			}
			row.Count += failure.FailureCount
			continue
		}
		rows = append(rows, Row{
			FileID: failure.FileID, What: WhatPlay, Error: failure.Failure, Version: failure.FailedOnVersion,
			FirstAt: firstAt, LastAt: lastAt, Count: failure.FailureCount,
		})
	}
	return rows, nil
}

// withPlayed is rows with the players' failures that are their file's fault. One whose file the
// server already lists a play of (its chunks' run failing, D583 §2) is that play's failure told
// from the player's side: it is counted in the server's row, which keeps FFmpeg's words, and not
// listed again.
func withPlayed(rows, played []Row) []Row {
	served := map[int64]int{}
	for at, row := range rows {
		if row.What == WhatPlay {
			served[row.FileID] = at
		}
	}
	for _, player := range played {
		at, isServed := served[player.FileID]
		if !isServed {
			rows = append(rows, player)
			continue
		}
		row := &rows[at]
		row.Count += player.Count
		if player.FirstAt.Before(row.FirstAt) {
			row.FirstAt = player.FirstAt
		}
		if player.LastAt.After(row.LastAt) {
			row.LastAt = player.LastAt
		}
	}
	return rows
}

// DiscardPlayerFailuresOfFiles throws out, in a discarding rescan's write, the players' failures of
// the files named, a JSON array of ids, and says how many (D535 §10): what a player failed at is
// learned again (identify.MadeDiscarders).
func DiscardPlayerFailuresOfFiles(ctx context.Context, queries *sqlcgen.Queries, fileIDsJSON string) (int64, error) {
	discarded, err := queries.DiscardPlayerFailuresOfFiles(ctx, fileIDsJSON)
	if err != nil {
		return 0, fmt.Errorf("throw out the players' failures: %w", err)
	}
	return discarded, nil
}
