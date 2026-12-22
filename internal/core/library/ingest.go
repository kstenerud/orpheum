// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log/slog"
	"path"
	"slices"
	"sync"

	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// notIdentifiedYet is the reason on a file the node has read and identification has not seen.
const notIdentifiedYet = "not identified yet"

// Ingester stores what nodes report (D163, D173, D179): a row for every path a scan enumerated,
// with its filing and reason; a file's identity matched by its payload hash; and tombstones only
// from a scan that completed, outside anything that scan could not read.
type Ingester struct {
	database *store.Database
	clock    clock.Clock
	settings IngestSettings
	logger   *slog.Logger

	mutex        sync.Mutex
	scans        map[scanKey]*scanState // by node and root: guarded by mutex
	onScanEnded  func(ctx context.Context, libraryID int64)
	onPathsFound func(ctx context.Context, nodeID int64, paths []string)
	onNewFiles   func(ctx context.Context, libraryID int64)
	// retireVersion retires the versions a row found to be another file leaves (SetVersionRetirer).
	retireVersion VersionRetirer
	// absences are the places a read found its file not at, which a complete scan of them forgets.
	absences *Absences
	// droppers throw out what a file's probe read again no longer supports (SetDerivedDroppers).
	droppers DerivedDroppers
	// arrivals are the videos never read that a listing found may still be being written, until one
	// finds each settled (isSettled). Guarded by mutex.
	arrivals map[arrivalKey]arrival
	// cache is where a batch that places a file in a library forgets it as no library's (UseCache).
	cache *store.Cache
}

// Absences are the places a read found its file not at, until a complete scan of them.
func (ingester *Ingester) Absences() *Absences { return ingester.absences }

// SetVersionRetirer sets what retires the version and title a row leaves when it is found to be
// another file (identify's RetireVersionInto); with none set, only the row's filings go.
func (ingester *Ingester) SetVersionRetirer(retire VersionRetirer) {
	ingester.retireVersion = retire
}

// SetOnNewFiles sets what runs once a batch that stored a new file is committed, while its scan
// may still be going, once for each library it stored one in: a file read again unchanged is not
// new. It asks for that library's identification pass, so a film found early in a long scan can be
// played before the scan ends (the owner, 2026-10-01). It must return at once; the node's records
// wait behind it.
func (ingester *Ingester) SetOnNewFiles(onNewFiles func(ctx context.Context, libraryID int64)) {
	ingester.onNewFiles = onNewFiles
}

// SetOnPathsFound sets what runs once a complete scan is committed, with the node and the paths
// it found there: its root and each disk mounted inside it. Work parked on one that was missing
// resumes (D231 §6).
func (ingester *Ingester) SetOnPathsFound(onPathsFound func(ctx context.Context, nodeID int64, paths []string)) {
	ingester.onPathsFound = onPathsFound
}

// SetOnScanEnded sets what runs once a scan's end is committed, with the scanned library's id:
// identification, which reads what the scan stored.
func (ingester *Ingester) SetOnScanEnded(onScanEnded func(ctx context.Context, libraryID int64)) {
	ingester.onScanEnded = onScanEnded
}

// scanKey names a scan in progress: its node, and the root it scans.
type scanKey struct {
	nodeID int64
	root   string
}

// scanState is one scan in progress: which root, the libraries whose folders it holds, when it began,
// the moves it has not been able to conclude yet, and the regions it could not read.
type scanState struct {
	root string
	// scope is what the scan lists, relative to root: wholeRoot, or "" for a scan whose records came
	// whole (IngestScan), or a folder a watcher saw change (D272 §9).
	scope string
	facts rootFacts
	// libraryIDs are the live libraries with a live folder at or under the root, whose files the scan
	// finds and hands on to identification (D363 §4); none when no library's folder is at the root,
	// whose records are not stored.
	libraryIDs         []int64
	startedAt          int64
	pendingMoves       []pendingMove
	mounts             map[string]uint64 // mount boundaries this scan crossed, by path, with their device
	unreadPaths        []string          // paths, as the node reported them, under which nothing may be removed
	isEverythingUnread bool              // the root itself could not be read, or the scan stopped
	// isReadingAgain is whether it reads files again changed on disk or not (ReadAgain), a full
	// rescan's; and its totals of the probes it read again: compared with one kept, found to differ,
	// and the derived things thrown out (D392 §5).
	isReadingAgain bool
	corrections    correctionTotals
	// discarding are the stored files, by id, read again to have everything made of them thrown out,
	// whatever differs (D535 §6).
	discarding map[int64]bool
	// leftForLaterCount is how many videos never read its listing left to a follow-up, as they may
	// still be being written (D669 §1).
	leftForLaterCount int
	// readFailedCount is how many files the core knows failed while read, each kept as it was filed
	// and read again by the follow-up (D669 §2).
	readFailedCount int
	// changedPlaceCount is how many directories its listing said changed while listed, under which
	// nothing is removed and which the follow-up lists again (D669 §3).
	changedPlaceCount int
}

// correctionTotals are a scan's probes read again and compared with those kept, those that differed,
// and the derived things they threw out; and the files of its videos' stores of chunks its node
// checked against their records, and those it dropped, missing, damaged or unrecorded (D392 §4).
type correctionTotals struct {
	comparedCount, correctedCount, droppedCount int
	chunksCheckedCount, chunksDroppedCount      int
}

// noteProbeReadAgain counts a probe compared with the one kept, and whether it differed.
func (scan *scanState) noteProbeReadAgain(correction probeCorrection) {
	if scan == nil {
		return
	}
	scan.corrections.comparedCount++
	if len(correction.changes) > 0 {
		scan.corrections.correctedCount++
		scan.corrections.droppedCount += len(correction.dropped)
	}
}

// rootFacts are the root's filesystem facts as its scan began (D42, D208).
type rootFacts struct {
	FilesystemDevice uint64
	IsMountPoint     bool
}

// pendingMove is a new path whose payload hash matches a file this scan has not seen yet. It
// is a move if that file is still unseen when the scan completes, and a duplicate if not (D179).
type pendingMove struct {
	seenFile   observation
	fromFileID int64
	// unreadID is the row its listing stored unread at the new path, or 0 (placeRead).
	unreadID int64
}

// IngestSettings is what the ingest reads from the settings.
type IngestSettings interface {
	Int(ctx context.Context, key settings.Key) (int64, error)
}

// NewIngester returns the ingest.
func NewIngester(
	database *store.Database, clockSource clock.Clock, settingsService IngestSettings, logger *slog.Logger,
) *Ingester {
	return &Ingester{
		database: database, clock: clockSource, settings: settingsService, logger: logger,
		scans: map[scanKey]*scanState{}, absences: NewAbsences(logger), arrivals: map[arrivalKey]arrival{},
	}
}

// IngestScan stores records of the scan of a node's root in one transaction: scanBegin starts it,
// and scanComplete ends it, applying its removals (D39).
func (ingester *Ingester) IngestScan(
	ctx context.Context, nodeID int64, root string, records []nodeproto.ScanRecord,
) error {
	return ingester.write(ctx, scanKey{nodeID: nodeID, root: root}, func(batch *ingestBatch) error {
		return batch.ingestRecords(ctx, records)
	})
}

// IngestGivenUp stores the errors of the files of a batch the core gave up, as IngestScan stores a
// node's records: each file is filed errored and not read again by itself, since a file that brings
// its node down would bring it down again (D535 §8, D669 §2).
func (ingester *Ingester) IngestGivenUp(
	ctx context.Context, nodeID int64, root string, records []nodeproto.ScanRecord,
) error {
	return ingester.write(ctx, scanKey{nodeID: nodeID, root: root}, func(batch *ingestBatch) error {
		batch.isGivenUp = true
		return batch.ingestRecords(ctx, records)
	})
}

// ScanEnded is what a scan's end did: its outcome (complete, unreadable or withheld), how many files
// it removed, and the libraries its root holds folders of (proposals-2026-12-02 E5); and how many
// videos its listing left for later, which a follow-up reads (D669 §1).
type ScanEnded struct {
	Outcome           string
	RemovedCount      int
	LibraryIDs        []int64
	LeftForLaterCount int
	// ReadFailedCount is how many files the core knows failed while read, which a follow-up reads
	// again (D669 §2).
	ReadFailedCount int
	// ChangedPlaceCount is how many directories changed while listed, under which the scan removed
	// nothing and which a follow-up lists again (D669 §3).
	ChangedPlaceCount int
}

// EndScan ends the scan of a node's root with complete, as IngestScan does with a scanComplete
// record, and says what its end did.
func (ingester *Ingester) EndScan(
	ctx context.Context, nodeID int64, root string, complete nodeproto.ScanComplete,
) (ScanEnded, error) {
	var ended ScanEnded
	err := ingester.write(ctx, scanKey{nodeID: nodeID, root: root}, func(batch *ingestBatch) error {
		batch.ended = &ended
		return batch.ingestRecord(ctx, nodeproto.ScanRecord{
			Type: nodeproto.RecordScanComplete, ScanComplete: &complete,
		})
	})
	return ended, err
}

// AbandonScan forgets the scan of a node's root, which will not complete: nothing it did not see is
// removed.
func (ingester *Ingester) AbandonScan(nodeID int64, root string) {
	ingester.mutex.Lock()
	defer ingester.mutex.Unlock()
	delete(ingester.scans, scanKey{nodeID: nodeID, root: root})
}

// write runs ingest in one transaction for the scan of key, then says what it stored to those who
// asked: new files, paths found, scans ended.
func (ingester *Ingester) write(ctx context.Context, key scanKey, ingest func(batch *ingestBatch) error) error {
	ingester.mutex.Lock()
	defer ingester.mutex.Unlock()
	nowMs := ingester.clock.Now().UnixMilli()
	var endedLibraryIDs, newFilesLibraryIDs []int64
	var foundPaths []string
	var corrections []probeCorrection
	err := ingester.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		batch := &ingestBatch{ingester: ingester, queries: queries, key: key, nodeID: key.nodeID, nowMs: nowMs}
		if err := ingest(batch); err != nil {
			return err
		}
		endedLibraryIDs, foundPaths = batch.endedLibraryIDs, batch.foundPaths
		newFilesLibraryIDs, corrections = batch.newFilesLibraryIDs, batch.corrections
		return nil
	})
	if err != nil {
		return err
	}
	ingester.finishCorrections(ctx, key, corrections)
	nodeID := key.nodeID
	for _, found := range foundPaths {
		ingester.absences.forgetUnder(nodeID, found)
	}
	if len(newFilesLibraryIDs) > 0 {
		ingester.placedInLibraries(ctx)
	}
	if ingester.onNewFiles != nil {
		for _, libraryID := range newFilesLibraryIDs {
			ingester.onNewFiles(ctx, libraryID)
		}
	}
	if ingester.onPathsFound != nil && len(foundPaths) > 0 {
		ingester.onPathsFound(ctx, nodeID, foundPaths)
	}
	if ingester.onScanEnded != nil {
		for _, libraryID := range endedLibraryIDs {
			ingester.onScanEnded(ctx, libraryID)
		}
	}
	return nil
}

// ingestBatch is one transaction's worth of records of one scan.
type ingestBatch struct {
	ingester *Ingester
	queries  *sqlcgen.Queries
	key      scanKey
	nodeID   int64
	nowMs    int64
	// isGivenUp says the batch's records are the core's own, of files in a batch it gave up: their
	// errors file them errored, and none is read again by itself (IngestGivenUp).
	isGivenUp       bool
	endedLibraryIDs []int64 // libraries whose folders a scan that ended in this batch holds
	// foundPaths are the roots, and the disks mounted inside them, that a complete scan in this
	// batch found.
	foundPaths []string
	// newFilesLibraryIDs are the libraries whose folders a scan that added a file in the batch, or
	// brought one back from its tombstone, holds, each once.
	newFilesLibraryIDs []int64
	// corrections are the probes read again in the batch that differed from those kept (keepProbe).
	corrections []probeCorrection
	// ended, when EndScan asked, is told what the scan's end did.
	ended *ScanEnded
}

// ingestRecords stores records in the batch's transaction, in their order.
func (batch *ingestBatch) ingestRecords(ctx context.Context, records []nodeproto.ScanRecord) error {
	for index, record := range records {
		if err := batch.ingestRecord(ctx, cleanRecord(record)); err != nil {
			return fmt.Errorf("record %d (%s): %w", index, record.Type, err)
		}
	}
	return nil
}

// rootID is the core's id of the folder at folder on the batch's node, by the batch's write, which
// lines at INFO and above name it by (nodes.FolderIDIn).
func (batch *ingestBatch) rootID(ctx context.Context, folder string) int64 {
	return nodes.FolderIDIn(ctx, batch.queries, batch.ingester.logger, batch.nodeID, folder)
}

// noteEnded tells EndScan, when it asked, what the scan's end did.
func (batch *ingestBatch) noteEnded(scan *scanState, outcome string, removedCount int) {
	if batch.ended != nil {
		*batch.ended = ScanEnded{
			Outcome: outcome, RemovedCount: removedCount, LibraryIDs: slices.Clone(scan.libraryIDs),
			LeftForLaterCount: scan.leftForLaterCount, ReadFailedCount: scan.readFailedCount,
			ChangedPlaceCount: scan.changedPlaceCount,
		}
	}
}

// noteNewFile records that the batch added a file under a scan's root, or brought one back: each
// library with a folder there may cover it.
func (batch *ingestBatch) noteNewFile(scan *scanState) {
	for _, libraryID := range scan.libraryIDs {
		if !slices.Contains(batch.newFilesLibraryIDs, libraryID) {
			batch.newFilesLibraryIDs = append(batch.newFilesLibraryIDs, libraryID)
		}
	}
}

func (batch *ingestBatch) ingestRecord(ctx context.Context, record nodeproto.ScanRecord) error {
	switch record.Type {
	case nodeproto.RecordScanBegin:
		return batch.beginScan(ctx, record.ScanBegin)
	case nodeproto.RecordObserved:
		if scan := batch.scanInProgress(); scan != nil {
			return batch.ingestObserved(ctx, scan, record.Observed)
		}
	case nodeproto.RecordSkip:
		if scan := batch.scanInProgress(); scan != nil {
			return batch.recordFiling(ctx, scan, record.Skip.Path, FilingSkipped, string(record.Skip.Rule), nil)
		}
	case nodeproto.RecordError:
		if scan := batch.scanInProgress(); scan != nil {
			return batch.recordError(ctx, scan, record.Error)
		}
	case nodeproto.RecordScanComplete:
		if scan := batch.scanInProgress(); scan != nil {
			return batch.completeScan(ctx, scan, record.ScanComplete)
		}
	case nodeproto.RecordSidecar:
		if scan := batch.scanInProgress(); scan != nil {
			return batch.recordSidecar(ctx, scan, record.Sidecar)
		}
	case nodeproto.RecordMount, nodeproto.RecordChangedWhileListed:
		batch.recordDirectory(record)
	case nodeproto.RecordChunksChecked:
		batch.ingester.noteChunksChecked(ctx, batch.ingester.scans[batch.key], record.ChunksChecked)
	case nodeproto.RecordListed:
		// A listing is compared, not ingested (TakeListing).
	}
	return nil
}

// recordDirectory notes what the batch's scan in progress found of a directory: a mount boundary it
// crossed, with its device; or that it changed while listed (D669 §3).
func (batch *ingestBatch) recordDirectory(record nodeproto.ScanRecord) {
	scan := batch.scanInProgress()
	switch {
	case scan == nil:
	case record.Mount != nil:
		mountPath := resolveReportedPath(scan.root, record.Mount.Path).text
		scan.mounts[mountPath] = record.Mount.FilesystemDevice
	case record.ChangedWhileListed != nil:
		scan.markChangedWhileListed(record.ChangedWhileListed)
	}
}

// scanInProgress is the batch's scan in progress, or nil for a record outside one or under a root no
// library's folder is at.
func (batch *ingestBatch) scanInProgress() *scanState {
	scan := batch.ingester.scans[batch.key]
	if scan == nil || len(scan.libraryIDs) == 0 {
		return nil
	}
	return scan
}

// beginScan starts a scan of a root: a live library's live folder, which every library with a folder
// at or under it shares (D363 §1, §2). A root no library's folder is at is noted once and its records
// are not stored: a place is stored for the libraries that cover it.
func (batch *ingestBatch) beginScan(ctx context.Context, begin *nodeproto.ScanBegin) error {
	if begin.RootPath != batch.key.root {
		return fmt.Errorf("scanBegin names %s, but the scan is of %s", begin.RootPath, batch.key.root)
	}
	libraries, err := batch.queries.ListLibrariesAtOrUnderRoot(ctx, sqlcgen.ListLibrariesAtOrUnderRootParams{
		NodeID: batch.nodeID, RootPath: begin.RootPath,
	})
	if err != nil {
		return fmt.Errorf("list the libraries under %s: %w", begin.RootPath, err)
	}
	var libraryIDs []int64
	isAtRoot := false
	for _, library := range libraries {
		libraryIDs = append(libraryIDs, library.LibraryID)
		isAtRoot = isAtRoot || library.IsAtRoot == 1
	}
	if !isAtRoot {
		batch.ingester.logger.WarnContext(ctx,
			"a node scanned a root no library's folder is at; what it saw is not stored",
			slogx.EventKey, "scanOfUnknownRoot",
			"nodeId", batch.nodeID, "rootId", batch.rootID(ctx, begin.RootPath))
		batch.ingester.scans[batch.key] = &scanState{root: begin.RootPath}
		return nil
	}
	batch.ingester.scans[batch.key] = &scanState{
		root: begin.RootPath, libraryIDs: libraryIDs, startedAt: batch.nowMs,
		facts:  rootFacts{FilesystemDevice: begin.FilesystemDevice, IsMountPoint: begin.IsMountPoint},
		mounts: map[string]uint64{}, discarding: map[int64]bool{},
	}
	return nil
}

// reportedPath is a reported path as the file table keeps it: absolute on the node, in NFC for
// display, search and D49's cross-node equality, and the reported bytes, always, as the key the
// file is known by (D211).
type reportedPath struct {
	text          string
	reportedBytes []byte
}

// resolveReportedPath turns a reported path into a reportedPath under the scan's root.
func resolveReportedPath(root string, reported nodeproto.Path) reportedPath {
	raw := reported.Text
	if reported.Raw != nil {
		raw = string(reported.Raw)
	}
	absolute := root
	if reported.Text != "." {
		absolute = path.Join(root, raw)
	}
	// NFC for D49's equality, then the path cleaner, so what is related and shown is safe
	// (principles §22); the bytes are kept too, as bytes, to open the file.
	return reportedPath{text: PathText([]byte(absolute)), reportedBytes: []byte(absolute)}
}

// ErrorDetail is an errored file's platform account, as its row keeps it in error_detail_json
// (D163): the platform's words, the owner, group and mode, and how often the node met it.
type ErrorDetail struct {
	nodeproto.PlatformError
	OccurrenceCount int `json:"occurrenceCount"`
}

// DecodeProbe reads a file row's probe_json: the probe its node reported, as the ingest keeps it, or
// as a core before this one kept it, its bit rates then in bits per second, bitRateBps, read once in
// whole kbit/s as a node now writes them, so no library is probed again for a name (D783 §7, D784
// §6). The older reading goes after one release.
func DecodeProbe(text string) (nodeproto.Probe, error) {
	var read struct {
		nodeproto.Probe
		Format  olderProbeFormat   `json:"format"`
		Streams []olderProbeStream `json:"streams"`
	}
	if err := strictjson.Unmarshal([]byte(text), &read); err != nil {
		return nodeproto.Probe{}, fmt.Errorf("decode a file's probe: %w", err)
	}
	probe := read.Probe
	probe.Format = read.Format.ProbeFormat
	probe.Format.BitRateKbps = kbpsOrOlder(probe.Format.BitRateKbps, read.Format.BitRateBps)
	if read.Streams != nil {
		probe.Streams = make([]nodeproto.ProbeStream, 0, len(read.Streams))
	}
	for _, each := range read.Streams {
		stream := each.ProbeStream
		stream.BitRateKbps = kbpsOrOlder(stream.BitRateKbps, each.BitRateBps)
		probe.Streams = append(probe.Streams, stream)
	}
	return probe, nil
}

// olderProbeFormat is a kept probe's container, with its bit rate as a core before this one kept it.
type olderProbeFormat struct {
	nodeproto.ProbeFormat
	BitRateBps *int64 `json:"bitRateBps"`
}

// olderProbeStream is a kept probe's stream, with its bit rate as a core before this one kept it.
type olderProbeStream struct {
	nodeproto.ProbeStream
	BitRateBps *int64 `json:"bitRateBps"`
}

// kbpsOrOlder is a kept probe's bit rate as written, else the older bitRateBps in whole kbit/s,
// rounded to the nearest and never 0 for a rate that is there, as a node rounds it
// (internal/node/probe kbpsOf, D784 §7).
func kbpsOrOlder(writtenKbps int64, olderBps *int64) int64 {
	if writtenKbps == 0 && olderBps != nil && *olderBps > 0 {
		kbps := *olderBps / 1000
		if *olderBps%1000 >= 500 {
			kbps++
		}
		return max(1, kbps)
	}
	return writtenKbps
}

// DecodeErrorDetail reads a file row's error_detail_json.
func DecodeErrorDetail(text string) (ErrorDetail, error) {
	var detail ErrorDetail
	if err := strictjson.Unmarshal([]byte(text), &detail); err != nil {
		return ErrorDetail{}, fmt.Errorf("decode a file's error detail: %w", err)
	}
	return detail, nil
}

// errorDetail is the error record's platform account, as the file row keeps it (D163).
func errorDetail(failure *nodeproto.ScanError) (*string, error) {
	encoded, err := json.Marshal(ErrorDetail{failure.PlatformError, failure.OccurrenceCount})
	if err != nil {
		return nil, fmt.Errorf("encode the error's detail: %w", err)
	}
	text := string(encoded)
	return &text, nil
}

// decodePayloadHash decodes the node's hex hash for the BLOB column.
func decodePayloadHash(identity nodeproto.Identity) ([]byte, error) {
	decoded, err := hex.DecodeString(identity.PayloadHash)
	if err != nil || len(decoded) == 0 {
		return nil, fmt.Errorf("a payload hash that is not hex: %q", identity.PayloadHash)
	}
	return decoded, nil
}
