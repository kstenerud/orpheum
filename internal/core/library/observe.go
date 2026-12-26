// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"path"
	"regexp"
	"slices"

	"github.com/kstenerud/orpheum/internal/core/decide"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// ingestObserved matches a file the node read against what the core knows, by D179's table:
//
//	same path, same hash      → the same file
//	same path, other hash     → a different file at that path; the old row is tombstoned (D173)
//	new path, a hash this scan has already seen elsewhere → a duplicate
//	new path, a hash seen before under this root but not yet in this scan → held until the
//	                            scan completes: a move if that file stays unseen, else a duplicate
//	new path, a hash only in another root → a duplicate: that root was not looked at
//	new path, a hash nobody has → a new file
//
// A file moved from one root to another is therefore recorded as a new file, and the old row is
// tombstoned when its root's next scan completes: its history does not follow it.
func (batch *ingestBatch) ingestObserved(ctx context.Context, scan *scanState, observed *nodeproto.Observed) error {
	seenFile, err := observationOf(scan.root, observed)
	if err != nil {
		return err
	}
	if _, hasPicture := decide.MainVideo(observed.Probe); !hasPicture {
		return batch.fileNoPicture(ctx, scan, seenFile)
	}
	existing, err := store.OrNotFound(batch.queries.GetLiveFileByReportedPathRaw(ctx,
		sqlcgen.GetLiveFileByReportedPathRawParams{
			NodeID: batch.nodeID, ReportedPathRaw: seenFile.reportedBytes,
		}))
	switch {
	case err == nil && existing.PayloadHash == nil:
		// Stored unread by its listing (D304 §1): what its read finds says whose row it becomes.
		return batch.placeRead(ctx, scan, seenFile, existing.ID)
	case err == nil && bytes.Equal(existing.PayloadHash, seenFile.hash):
		return batch.updateObservedFile(ctx, scan, existing.ID, seenFile)
	case err == nil:
		// A different file at the path: the old row's history stays with it (D173).
		tombstone := sqlcgen.TombstoneFileParams{RemovedAtMs: &batch.nowMs, ID: existing.ID}
		tombstoneErr := batch.queries.TombstoneFile(ctx, tombstone)
		if tombstoneErr != nil {
			return fmt.Errorf("tombstone the file replaced at %s: %w", seenFile.path, tombstoneErr)
		}
		return batch.reviveOrInsert(ctx, scan, seenFile, 0)
	case !errors.Is(err, store.ErrNotFound):
		return err
	}
	return batch.placeRead(ctx, scan, seenFile, 0)
}

// fileNoPicture files a file read whose probe found no picture, only sound or covers, as skipped
// for having none (ReasonNoPicture): a problem the admin is shown on Files that failed, not a video
// (media-kinds-and-sets.md §11.2). It is no film or episode, so nothing is identified, searched or
// made of it, and a film made of it before leaves the shelf, its filings dropped (recordFiling). Its
// place is filed skipped, so it is read again at each scan, and the scan that finds a picture there
// makes a video of it as of any new file. A different file at the path than the one stored
// there is a replacement whose old row keeps its history (D173). Every kind of library today, movie,
// series and other, is a library of videos, so the rule holds in all of them; there is no library of
// sound yet, where such a file would be its own kind.
func (batch *ingestBatch) fileNoPicture(ctx context.Context, scan *scanState, seenFile observation) error {
	existing, err := store.OrNotFound(batch.queries.GetLiveFileByReportedPathRaw(ctx,
		sqlcgen.GetLiveFileByReportedPathRawParams{
			NodeID: batch.nodeID, ReportedPathRaw: seenFile.reportedBytes,
		}))
	switch {
	case err == nil && existing.PayloadHash != nil && !bytes.Equal(existing.PayloadHash, seenFile.hash):
		tombstone := sqlcgen.TombstoneFileParams{RemovedAtMs: &batch.nowMs, ID: existing.ID}
		if tombstoneErr := batch.queries.TombstoneFile(ctx, tombstone); tombstoneErr != nil {
			return fmt.Errorf("tombstone the file replaced at %s: %w", seenFile.path, tombstoneErr)
		}
	case err != nil && !errors.Is(err, store.ErrNotFound):
		return err
	}
	return batch.recordFiling(ctx, scan, seenFile.observed.Path, FilingSkipped, ReasonNoPicture, nil)
}

// placeRead places a video read at a path no read file holds: a move of a file this scan has not
// seen, a duplicate of a live one, a tombstone's payload come back, or a new file. A row its
// listing stored unread there, unreadID, becomes the file's when it is new or a duplicate, and is
// retired, its title merged into the stored file's, when the read finds a file stored before.
func (batch *ingestBatch) placeRead(ctx context.Context, scan *scanState, seenFile observation, unreadID int64) error {
	elsewhere, err := batch.queries.ListLiveFilesByPayloadHash(ctx, sqlcgen.ListLiveFilesByPayloadHashParams{
		NodeID: batch.nodeID, PayloadHash: seenFile.hash,
	})
	if err != nil {
		return fmt.Errorf("look for %s's payload elsewhere: %w", seenFile.path, err)
	}
	// Only a file this scan covers, where it could read, can be judged absent by it. One in another
	// root, outside the folder a scan of a folder lists, or in a place the listing could not read,
	// was simply not looked at, so a match there is a duplicate, never a move (D272 §9, D40).
	unseenIndex := slices.IndexFunc(elsewhere, func(row sqlcgen.ListLiveFilesByPayloadHashRow) bool {
		return row.LastSeenAtMs < scan.startedAt && scan.mayJudgeAbsent(row.ReportedPathRaw)
	})
	if unseenIndex >= 0 && len(elsewhere) == 1 {
		move := pendingMove{seenFile: seenFile, fromFileID: elsewhere[unseenIndex].ID, unreadID: unreadID}
		scan.pendingMoves = append(scan.pendingMoves, move)
		return nil
	}
	if len(elsewhere) > 0 {
		return batch.insertOrFill(ctx, scan, seenFile, unreadID) // a duplicate of a live file
	}
	return batch.reviveOrInsert(ctx, scan, seenFile, unreadID)
}

// insertOrFill stores a file read: in the row its listing stored unread, or else a new one.
func (batch *ingestBatch) insertOrFill(
	ctx context.Context, scan *scanState, seenFile observation, unreadID int64,
) error {
	if unreadID == 0 {
		return batch.insertFile(ctx, scan, seenFile)
	}
	batch.noteNewFile(scan)
	return batch.updateObservedFile(ctx, scan, unreadID, seenFile)
}

// reviveOrInsert brings back the latest tombstone on the node with this payload, with its
// history, wherever the payload now is — a film deleted by mistake and copied back, a disk that
// returned after its files were removed — or else adds a new file, or fills its unread row (D208
// §4, D41).
func (batch *ingestBatch) reviveOrInsert(
	ctx context.Context, scan *scanState, seenFile observation, unreadID int64,
) error {
	tombstone, err := store.OrNotFound(batch.queries.GetLatestTombstoneByPayloadHash(ctx,
		sqlcgen.GetLatestTombstoneByPayloadHashParams{
			NodeID: batch.nodeID, PayloadHash: seenFile.hash,
		}))
	if errors.Is(err, store.ErrNotFound) {
		return batch.insertOrFill(ctx, scan, seenFile, unreadID)
	}
	if err != nil {
		return err
	}
	if err := batch.retireUnread(ctx, unreadID, tombstone); err != nil {
		return err
	}
	// At its new path first, while still a tombstone: brought back at its old path, which another
	// file may hold now, it broke the one live file per path, and the scan failed whole.
	if err := batch.updateObservedFile(ctx, scan, tombstone, seenFile); err != nil {
		return err
	}
	if err := batch.queries.ReviveFile(ctx, tombstone); err != nil {
		return fmt.Errorf("revive file %d at %s: %w", tombstone, seenFile.path, err)
	}
	batch.noteNewFile(scan)
	return nil
}

// retireUnread retires the row a listing stored unread for a file its read found stored before,
// moved or come back as fileID: the row is tombstoned, and what the pass filed it in is the stored
// file's (retireFilingsInto; D304 §5). None, 0, retires nothing.
func (batch *ingestBatch) retireUnread(ctx context.Context, unreadID, fileID int64) error {
	if unreadID == 0 {
		return nil
	}
	tombstone := sqlcgen.TombstoneFileParams{RemovedAtMs: &batch.nowMs, ID: unreadID}
	if err := batch.queries.TombstoneFile(ctx, tombstone); err != nil {
		return fmt.Errorf("retire the unread file %d: %w", unreadID, err)
	}
	return retireFilingsInto(ctx, batch.queries, batch.ingester.retireVersion, unreadID, fileID, batch.nowMs)
}

// storedNumber is a device's or an inode's number as the file table keeps it: none for 0, which the
// node sends where the platform gives none, or for one past what SQLite's integer holds.
func storedNumber(number uint64) *int64 {
	if number == 0 || number > math.MaxInt64 {
		return nil
	}
	stored := int64(number)
	return &stored
}

// observation is an observed record resolved to the file table's terms.
type observation struct {
	path          string
	reportedBytes []byte
	hash          []byte
	probeJSON     string
	observed      *nodeproto.Observed
	// openSubtitlesHash is the file's OpenSubtitles moviehash, or nil when the node gave none a
	// provider would accept (D224 §3).
	openSubtitlesHash *string
}

// openSubtitlesShape is the only moviehash kept: 16 lowercase hex digits, as OpenSubtitles writes it.
var openSubtitlesShape = regexp.MustCompile(`^[0-9a-f]{16}$`)

// cleanOpenSubtitlesHash is the moviehash a node reported, cleaned where it enters: anything else is
// none, so nothing a node says reaches the provider's query unchecked.
func cleanOpenSubtitlesHash(reported string) *string {
	if !openSubtitlesShape.MatchString(reported) {
		return nil
	}
	return &reported
}

func observationOf(root string, observed *nodeproto.Observed) (observation, error) {
	reported := resolveReportedPath(root, observed.Path)
	hash, err := decodePayloadHash(observed.Identity)
	if err != nil {
		return observation{}, err
	}
	probe, err := json.Marshal(observed.Probe)
	if err != nil {
		return observation{}, fmt.Errorf("encode the probe of %s: %w", reported.text, err)
	}
	return observation{
		path: reported.text, reportedBytes: reported.reportedBytes, hash: hash, probeJSON: string(probe),
		observed:          observed,
		openSubtitlesHash: cleanOpenSubtitlesHash(observed.OpensubtitlesHash),
	}, nil
}

// insertFile adds a new file row, unidentified until identification sees it, and its streams.
func (batch *ingestBatch) insertFile(ctx context.Context, scan *scanState, seenFile observation) error {
	observed, reason := seenFile.observed, notIdentifiedYet
	id, err := batch.queries.InsertFile(ctx, sqlcgen.InsertFileParams{
		SizeBytes: &observed.SizeBytes, PayloadHash: seenFile.hash,
		PayloadBytes: &observed.Identity.PayloadBytes, OpensubtitlesHash: seenFile.openSubtitlesHash,
	})
	if err == nil {
		err = batch.queries.InsertPlace(ctx, sqlcgen.InsertPlaceParams{
			FileID: id, NodeID: batch.nodeID, Path: seenFile.path, ReportedPathRaw: seenFile.reportedBytes,
			ModifiedAtMs: &observed.ModifiedAtMs, ReadOutcome: FilingRead, FilingReason: &reason, SeenAtMs: batch.nowMs,
			FilesystemDevice: storedNumber(observed.FilesystemDevice), Inode: storedNumber(observed.Inode),
		})
	}
	if err != nil {
		return fmt.Errorf("insert %s: %w", seenFile.path, err)
	}
	batch.noteNewFile(scan)
	if err := batch.keepProbe(ctx, scan, id, seenFile, false); err != nil {
		return err
	}
	return batch.syncStreams(ctx, id, observed.Probe)
}

// updateObservedFile records a place observed again, perhaps at a new path (a move), and the file it
// holds as read there, and re-derives the file's streams from the new probe. A copy's place holds the
// file it is a copy of, which the read refreshes (D426 §4).
func (batch *ingestBatch) updateObservedFile(
	ctx context.Context, scan *scanState, placeID int64, seenFile observation,
) error {
	observed, reason := seenFile.observed, notIdentifiedYet
	keptHash, err := batch.queries.GetPayloadHashAtPlace(ctx, placeID)
	if err != nil {
		return fmt.Errorf("read the payload kept at %s: %w", seenFile.path, err)
	}
	err = batch.queries.UpdateObservedPlace(ctx, sqlcgen.UpdateObservedPlaceParams{
		Path: seenFile.path, ReportedPathRaw: seenFile.reportedBytes, ModifiedAtMs: &observed.ModifiedAtMs,
		UnidentifiedReason: &reason,
		FilesystemDevice:   storedNumber(observed.FilesystemDevice), Inode: storedNumber(observed.Inode),
		SeenAtMs: batch.nowMs, ID: placeID,
	})
	var id int64
	if err == nil {
		id, err = batch.queries.UpdateObservedFile(ctx, sqlcgen.UpdateObservedFileParams{
			SizeBytes: &observed.SizeBytes, PayloadHash: seenFile.hash, PayloadBytes: &observed.Identity.PayloadBytes,
			OpensubtitlesHash: seenFile.openSubtitlesHash, PlaceID: placeID,
		})
	}
	if err != nil {
		return fmt.Errorf("update %s: %w", seenFile.path, err)
	}
	if err := batch.keepProbe(ctx, scan, id, seenFile, bytes.Equal(keptHash, seenFile.hash)); err != nil {
		return err
	}
	return batch.syncStreams(ctx, id, observed.Probe)
}

// keepProbe keeps a file's probe beside its row, with its duration, written only when either
// changed (D303, M8), and the segments its chapters name (syncChapterSegments). A probe read again
// is first compared with the one kept, and what its changed facts touch is thrown out (D392 §3,
// correctProbe); the scan counts it. An unchanged file's (isSamePayload) picture is never lowered from
// interlaced to progressive (keepFieldsFound, D676 §5).
func (batch *ingestBatch) keepProbe(
	ctx context.Context, scan *scanState, id int64, seenFile observation, isSamePayload bool,
) error {
	kept, err := store.OrNotFound(batch.queries.GetFileProbeJSON(ctx, id))
	switch {
	case err == nil:
		isCarried := false
		if isSamePayload {
			var carryErr error
			if isCarried, carryErr = keepFieldsFound(kept, &seenFile.observed.Probe); carryErr != nil {
				return carryErr
			}
		}
		if isCarried {
			probeJSON, marshalErr := json.Marshal(seenFile.observed.Probe)
			if marshalErr != nil {
				return fmt.Errorf("write the probe of %s: %w", seenFile.path, marshalErr)
			}
			seenFile.probeJSON = string(probeJSON)
		}
		isDiscarding := scan != nil && scan.discarding[id]
		correction, correctErr := batch.correctProbe(ctx, DerivedOf{FileID: id, PayloadHash: seenFile.hash}, kept,
			seenFile.observed.Probe, isDiscarding)
		if correctErr != nil {
			return correctErr
		}
		scan.noteProbeReadAgain(correction)
		if len(correction.changes) > 0 {
			batch.corrections = append(batch.corrections, correction)
		}
	case !errors.Is(err, store.ErrNotFound):
		return fmt.Errorf("read the kept probe of %s: %w", seenFile.path, err)
	}
	err = batch.queries.UpsertFileProbe(ctx, sqlcgen.UpsertFileProbeParams{
		FileID: id, ProbeJSON: seenFile.probeJSON, DurationMs: seenFile.observed.Probe.Format.DurationMs,
	})
	if err != nil {
		return fmt.Errorf("keep the probe of %s: %w", seenFile.path, err)
	}
	if err := batch.keepProbeOutput(ctx, id, seenFile.observed.ProbeOutput); err != nil {
		return err
	}
	return batch.syncChapterSegments(ctx, id, seenFile.observed.Probe)
}

// keepProbeOutput keeps what ffprobe wrote of a file beside the probe read from it (D868 §2), or, where
// the node sent none, drops what was kept, which may not be what the probe was read from.
func (batch *ingestBatch) keepProbeOutput(ctx context.Context, fileID int64, output []byte) error {
	if len(output) == 0 {
		if err := batch.queries.DeleteFileProbeOutput(ctx, fileID); err != nil {
			return fmt.Errorf("drop file %d's probe's output: %w", fileID, err)
		}
		return nil
	}
	err := batch.queries.UpsertFileProbeOutput(ctx, sqlcgen.UpsertFileProbeOutputParams{FileID: fileID, Output: output})
	if err != nil {
		return fmt.Errorf("keep file %d's probe's output: %w", fileID, err)
	}
	return nil
}

// recordFiling records a path the node skipped or could not read: an existing row keeps its identity
// and takes the filing; a new path gets a row with no payload.
func (batch *ingestBatch) recordFiling(
	ctx context.Context, scan *scanState, reported nodeproto.Path, filing, reason string, detail *string,
) error {
	located := resolveReportedPath(scan.root, reported)
	existing, err := store.OrNotFound(batch.queries.GetLiveFileByReportedPathRaw(ctx,
		sqlcgen.GetLiveFileByReportedPathRawParams{
			NodeID: batch.nodeID, ReportedPathRaw: located.reportedBytes,
		}))
	if err == nil {
		err = batch.queries.UpdateFileFilingAndLastSeen(ctx, sqlcgen.UpdateFileFilingAndLastSeenParams{
			ReadOutcome: filing, FilingReason: &reason, ErrorDetailJSON: detail, SeenAtMs: batch.nowMs, ID: existing.ID,
		})
		if err != nil {
			return fmt.Errorf("file %s as %s: %w", located.text, filing, err)
		}
		// No longer a video, it is no kind of library's video either: a filing a pass gave it before
		// would outlive the row's own and say it is listed or unidentified (D163, D363 §6).
		if err = batch.queries.DeleteFilingsOfFile(ctx, existing.ID); err != nil {
			return fmt.Errorf("drop %s's filings as a video: %w", located.text, err)
		}
		return nil
	}
	if !errors.Is(err, store.ErrNotFound) {
		return err
	}
	id, err := batch.queries.InsertFile(ctx, sqlcgen.InsertFileParams{})
	if err == nil {
		err = batch.queries.InsertPlace(ctx, sqlcgen.InsertPlaceParams{
			FileID: id, NodeID: batch.nodeID, Path: located.text, ReportedPathRaw: located.reportedBytes,
			ReadOutcome: filing, FilingReason: &reason, ErrorDetailJSON: detail, SeenAtMs: batch.nowMs,
		})
	}
	if err != nil {
		return fmt.Errorf("insert %s as %s: %w", located.text, filing, err)
	}
	return nil
}

// recordError records what the node could not read, and marks the region no removal may touch
// (markUnread). A file the core knows, read before or stored unread at its listing, keeps its filing
// and its filings, so its title stays on disk, with the failure kept beside them, shown and read again
// (D669 §2): a copy still going made every episode's read fail, and each was filed errored, its
// filings dropped, "not on disk" until a person scanned again (the owner, 2026-12-10). Anything else,
// and a file in a batch given up, is filed errored.
func (batch *ingestBatch) recordError(ctx context.Context, scan *scanState, failure *nodeproto.ScanError) error {
	scan.markUnread(failure)
	if failure.Path.Text == "." {
		return nil // the root itself is not a file
	}
	detail, err := errorDetail(failure)
	if err != nil {
		return err
	}
	if failure.Scope == nodeproto.ScopeEntry && !batch.isGivenUp {
		located := resolveReportedPath(scan.root, failure.Path)
		known, err := store.OrNotFound(batch.queries.GetLiveFileByReportedPathRaw(ctx,
			sqlcgen.GetLiveFileByReportedPathRawParams{NodeID: batch.nodeID, ReportedPathRaw: located.reportedBytes}))
		if err != nil && !errors.Is(err, store.ErrNotFound) {
			return err
		}
		if err == nil && known.ReadOutcome != FilingSkipped && known.ReadOutcome != FilingErrored {
			scan.readFailedCount++
			err = batch.queries.SetPlaceReadFailure(ctx, sqlcgen.SetPlaceReadFailureParams{
				ReadFailure: new(string(failure.Code)), ErrorDetailJSON: detail, SeenAtMs: batch.nowMs, ID: known.ID,
			})
			if err != nil {
				return fmt.Errorf("keep %s's failed read: %w", located.text, err)
			}
			return nil
		}
	}
	return batch.recordFiling(ctx, scan, failure.Path, FilingErrored, string(failure.Code), detail)
}

// markChangedWhileListed marks a directory that changed while its listing read it as a region the
// scan could not read: an entry added, removed or renamed there may have been missed, so nothing
// under it is removed or moved out of it in this scan, and the follow-up lists it again (D669 §3).
func (scan *scanState) markChangedWhileListed(changed *nodeproto.ChangedWhileListed) {
	scan.changedPlaceCount++
	scan.unreadPaths = append(scan.unreadPaths, string(resolveReportedPath(scan.root, changed.Path).reportedBytes))
}

// markUnread marks the region a failure leaves unread, where no removal or move may take a file for
// gone: an entry is unknown, not absent; a subtree hides everything below it; a root or a stopped
// scan hides everything (D40). Entries of one directory whose errors the node collapsed into one
// record name only the first of them, so a record counting more than one hides its whole directory:
// the others are as unknown as the one named.
func (scan *scanState) markUnread(failure *nodeproto.ScanError) {
	switch failure.Scope {
	case nodeproto.ScopeRoot, nodeproto.ScopeRun:
		scan.isEverythingUnread = true
	case nodeproto.ScopeEntry, nodeproto.ScopeSubtree:
		region := resolveReportedPath(scan.root, failure.Path).reportedBytes
		if failure.Scope == nodeproto.ScopeEntry && failure.OccurrenceCount > 1 {
			region = []byte(path.Dir(string(region)))
		}
		scan.unreadPaths = append(scan.unreadPaths, string(region))
	}
}
