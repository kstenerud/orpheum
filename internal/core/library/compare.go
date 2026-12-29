// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"encoding/json"
	"fmt"
	"path"
	"slices"
	"strings"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/platform/videofile"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// ScanRules are the library's rules for what a scan reads (D40, D240 §3): which files are videos
// and which text subtitles, by their extensions, lower case and without the dot. The rest are the
// fixed rules a scan has always kept: the root's .trash, samples, AppleDouble files.
type ScanRules struct {
	VideoExtensions    map[string]bool
	SubtitleExtensions map[string]bool
}

// TakenListing is what a listing leaves to do: the files the core needs read, how many files it
// found, and its end, which completes the scan once they are read. NewCount, ChangedCount and
// ReadAgainCount split ToExamine by why each is read: not stored, stored and not as listed, or stored
// as listed and asked read again; LibraryIDs are the libraries the scanned root holds folders of
// (proposals-2026-12-02 E5).
type TakenListing struct {
	ToExamine                              []nodeproto.ExamineFile
	ListedCount                            int
	NewCount, ChangedCount, ReadAgainCount int
	LibraryIDs                             []int64
	Complete                               nodeproto.ScanComplete
}

// TakeListing begins the scan of a node's root with its listing and compares what it lists with
// what is stored (D240 §3): the library's rules file what they skip; an image beside the media is
// recorded as it is listed (D215); a video, NFO or subtitle whose size and modified time are as
// stored, and which was read whole, was seen and needs nothing; the rest are returned, to be read.
// Mounts and errors are taken as a scan's are. A listing that was stopped ends as a scan the node
// stopped: unreadable, removing nothing (D39).
func (ingester *Ingester) TakeListing(
	ctx context.Context, nodeID int64, root, scope string, records []nodeproto.ScanRecord, rules ScanRules,
) (TakenListing, error) {
	return ingester.TakeListingReadingAgain(ctx, ListingScan{NodeID: nodeID, Root: root, Scope: scope}, records,
		rules)
}

// ListingScan is the scan a listing is of: its node's root, what it lists of it, and what it reads
// again.
type ListingScan struct {
	NodeID      int64
	Root, Scope string
	ReadAgain   ReadAgain
	// Discard is what of ReadAgain has everything made of it thrown out, whatever differs (D535 §6).
	Discard ReadAgain
}

// TakeListingReadingAgain is TakeListing for a scan that reads again what its ReadAgain names, a
// video, NFO or subtitle stored as listed among them, so its probe is compared with the one kept, and,
// when it names any, every NFO and subtitle file the listing holds (D392 §2, §4).
func (ingester *Ingester) TakeListingReadingAgain(
	ctx context.Context, scan ListingScan, records []nodeproto.ScanRecord, rules ScanRules,
) (TakenListing, error) {
	taken := TakenListing{Complete: nodeproto.ScanComplete{RootPath: scan.Root, IsStoppedByErrors: true}}
	err := ingester.write(ctx, scanKey{nodeID: scan.NodeID, root: scan.Root}, func(batch *ingestBatch) error {
		listing := &listingComparison{
			batch: batch, rules: rules, taken: &taken, scope: cleanScope(scan.Scope), listedPaths: map[string]bool{},
			readAgain: scan.ReadAgain.cleaned(), discard: scan.Discard.cleaned(),
			unreadVideos: map[string]unreadVideo{},
		}
		for index, record := range records {
			if err := listing.take(ctx, cleanRecord(record)); err != nil {
				return fmt.Errorf("listing record %d (%s): %w", index, record.Type, err)
			}
		}
		if err := listing.concludeInodeMoves(ctx); err != nil {
			return err
		}
		listing.leaveUnsettled()
		if scan := batch.scanInProgress(); scan != nil {
			taken.LibraryIDs = slices.Clone(scan.libraryIDs)
		}
		return listing.markSeen(ctx)
	})
	return taken, err
}

// listingComparison is a listing being compared with what is stored.
type listingComparison struct {
	batch *ingestBatch
	rules ScanRules
	taken *TakenListing
	// scope is what the listing covers, relative to the root (D272 §9).
	scope string
	// stored are the root's library's live files on the node, by the bytes they were reported by,
	// once the scan has begun.
	stored map[string]sqlcgen.ListFilesToCompareRow
	// skippedDirectories are the directories a rule skipped, relative to the root: nothing below
	// them is the library's.
	skippedDirectories []string
	// seen are the stored files found as listed, not yet marked seen: marked together, before any
	// record that might read when a file was seen, and at the listing's end (markSeen).
	seen []int64
	// listedPaths are the paths the listing named, by their reported bytes, so a stored file listed
	// where it was is never taken for one moved.
	listedPaths map[string]bool
	// newVideos are the videos listed at a path nothing is stored at, with a device and an inode:
	// each is a stored file moved (concludeInodeMoves) or else read.
	newVideos []listedVideo
	// readAgain is what the listing has read again though stored as listed (D392 §2).
	readAgain ReadAgain
	// discard is what of it has everything made of it thrown out, whatever differs (D535 §6).
	discard ReadAgain
	// unreadVideos are the videos listed that were never read, by the path listed, each to be read
	// only once settled (leaveUnsettled), unless the scan reads it again by name (D669 §1).
	unreadVideos map[string]unreadVideo
}

// unreadVideo is a video a listing found that was never read: as listed, and its stored row's id,
// 0 when nothing is stored at its path.
type unreadVideo struct {
	listed   *nodeproto.Listed
	storedID int64
}

// listedVideo is a video a listing found at a path nothing is stored at.
type listedVideo struct {
	listed  *nodeproto.Listed
	located reportedPath
	scan    *scanState
}

// markSeen marks the stored files found as listed seen now, in one statement (D303, DL7).
func (listing *listingComparison) markSeen(ctx context.Context) error {
	if len(listing.seen) == 0 {
		return nil
	}
	ids, err := json.Marshal(listing.seen)
	if err != nil {
		return fmt.Errorf("list the files seen: %w", err)
	}
	err = listing.batch.queries.SetFilesSeen(ctx, sqlcgen.SetFilesSeenParams{
		SeenAtMs: listing.batch.nowMs, IdsJSON: string(ids),
	})
	if err != nil {
		return fmt.Errorf("mark %d files seen: %w", len(listing.seen), err)
	}
	listing.seen = listing.seen[:0]
	return nil
}

// take compares one record of the listing.
func (listing *listingComparison) take(ctx context.Context, record nodeproto.ScanRecord) error {
	batch := listing.batch
	switch record.Type {
	case nodeproto.RecordScanBegin:
		if err := batch.ingestRecord(ctx, record); err != nil {
			return err
		}
		if scan := batch.ingester.scans[batch.key]; scan != nil {
			scan.scope, scan.isReadingAgain = listing.scope, len(listing.readAgain) > 0
		}
		return listing.readStored(ctx)
	case nodeproto.RecordListed:
		if scan := batch.scanInProgress(); scan != nil {
			return listing.takeListed(ctx, scan, record.Listed)
		}
		return nil
	case nodeproto.RecordScanComplete:
		listing.taken.Complete = *record.ScanComplete
		return nil
	case nodeproto.RecordError:
		if scan := batch.scanInProgress(); scan != nil && listing.isStoredFileAt(scan, record.Error.Path) {
			// The listing could not look at a file it knows: no evidence it changed, so it stays as it
			// was, filed as it was, and only its region is unread (D40).
			scan.markUnread(record.Error)
			return nil
		}
	case nodeproto.RecordObserved, nodeproto.RecordSidecar, nodeproto.RecordSkip,
		nodeproto.RecordMount, nodeproto.RecordChunksChecked, nodeproto.RecordChangedWhileListed:
	}
	if err := listing.markSeen(ctx); err != nil {
		return err
	}
	return batch.ingestRecord(ctx, record)
}

// isStoredFileAt is whether a file the scan read before, neither skipped nor errored, is stored at
// reported.
func (listing *listingComparison) isStoredFileAt(scan *scanState, reported nodeproto.Path) bool {
	stored, isStored := listing.stored[string(resolveReportedPath(scan.root, reported).reportedBytes)]
	return isStored && stored.Filing != FilingSkipped && stored.Filing != FilingErrored
}

// readStored reads the places under the scan's root on the node, whichever libraries cover them.
func (listing *listingComparison) readStored(ctx context.Context) error {
	scan, batch := listing.batch.scanInProgress(), listing.batch
	if scan == nil {
		return nil
	}
	after, before := PathRange(scan.root)
	rows, err := batch.queries.ListFilesToCompare(ctx, sqlcgen.ListFilesToCompareParams{
		NodeID: batch.nodeID, After: after, Before: before,
	})
	if err != nil {
		return fmt.Errorf("list the files under %s: %w", scan.root, err)
	}
	listing.stored = make(map[string]sqlcgen.ListFilesToCompareRow, len(rows))
	for _, row := range rows {
		listing.stored[string(row.ReportedPathRaw)] = row
	}
	return nil
}

// takeListed files one listed entry by the library's rules, and says whether it needs reading.
func (listing *listingComparison) takeListed(ctx context.Context, scan *scanState, listed *nodeproto.Listed) error {
	relative := string(listed.Path.Bytes())
	for _, skipped := range listing.skippedDirectories {
		// Below the skipped directory, not at it, so not pathtree.IsAtOrUnder: the directory itself is
		// filed as skipped, below, with the rule that skipped it.
		if strings.HasPrefix(relative, skipped+"/") {
			return nil
		}
	}
	if listed.IsDirectory {
		rule, isSkipped := directoryRule(relative)
		if !isSkipped {
			return nil
		}
		listing.skippedDirectories = append(listing.skippedDirectories, relative)
		return listing.batch.recordFiling(ctx, scan, listed.Path, FilingSkipped, string(rule), nil)
	}
	listing.taken.ListedCount++
	kind, rule := listing.rules.kindOf(path.Base(relative))
	switch {
	case rule != "":
		return listing.batch.recordFiling(ctx, scan, listed.Path, FilingSkipped, string(rule), nil)
	case kind == "":
		return listing.batch.recordSidecar(ctx, scan, &nodeproto.Sidecar{
			Path: listed.Path, Kind: nodeproto.SidecarImage, SizeBytes: listed.SizeBytes,
			ModifiedAtMs: listed.ModifiedAtMs,
		})
	}
	located := resolveReportedPath(scan.root, listed.Path)
	listing.listedPaths[string(located.reportedBytes)] = true
	stored, isStored := listing.stored[string(located.reportedBytes)]
	if isStored && isStoredAsListed(stored, kind, listed) && !listing.readsAgain(kind, relative) {
		listing.seen = append(listing.seen, stored.ID)
		return nil
	}
	if kind == nodeproto.ExamineVideo {
		listing.noteVideoToRead(scan, listed, located, stored, isStored)
	}
	listing.countToExamine(isStored && isStoredAsListed(stored, kind, listed), isStored)
	examine := nodeproto.ExamineFile{Path: listed.Path, Kind: kind}
	if isStored && kind == nodeproto.ExamineVideo {
		examine.ChecksChunksOf = listing.readStoredAgain(scan, stored.ID, relative)
	}
	listing.taken.ToExamine = append(listing.taken.ToExamine, examine)
	return nil
}

// noteVideoToRead notes a video the listing reads: new, as one that may have moved here
// (concludeInodeMoves); never read, as one to read only once settled (leaveUnsettled), unless the scan
// reads it again by name.
func (listing *listingComparison) noteVideoToRead(
	scan *scanState, listed *nodeproto.Listed, located reportedPath, stored sqlcgen.ListFilesToCompareRow,
	isStored bool,
) {
	if !isStored {
		listing.newVideos = append(listing.newVideos, listedVideo{listed: listed, located: located, scan: scan})
	}
	if (!isStored || stored.HasPayloadHash == 0) && !listing.readAgain.covers(string(listed.Path.Bytes())) {
		listing.unreadVideos[listed.Path.Text] = unreadVideo{listed: listed, storedID: stored.ID}
	}
}

// readStoredAgain is the stored video whose stores of chunks its read checks too, when the listing
// reads it again (D392 §4), else 0; one it reads again to discard what was made of it the scan notes
// (D535 §6).
func (listing *listingComparison) readStoredAgain(scan *scanState, fileID int64, relative string) int64 {
	if !listing.readAgain.covers(relative) {
		return 0
	}
	if listing.discard.covers(relative) {
		scan.discarding[fileID] = true
	}
	return fileID
}

// readsAgain is whether a file stored as listed, of kind at relative, is read again all the same: a
// video the scan reads again, or any NFO or subtitle file of a scan that reads anything again (D392
// §2, §4).
func (listing *listingComparison) readsAgain(kind nodeproto.ExamineKind, relative string) bool {
	if len(listing.readAgain) == 0 {
		return false
	}
	return kind != nodeproto.ExamineVideo || listing.readAgain.covers(relative)
}

// storeUnread stores a new video as the listing found it, unread: its path, size, modified time,
// device and inode, with no payload hash yet. The pass files it from its path at once, and it is
// read later; its read fills its row in (D304 §1, §4).
func (listing *listingComparison) storeUnread(ctx context.Context, video listedVideo) error {
	reason := notIdentifiedYet
	id, err := listing.batch.queries.InsertFile(ctx, sqlcgen.InsertFileParams{SizeBytes: &video.listed.SizeBytes})
	if err == nil {
		err = listing.batch.queries.InsertPlace(ctx, sqlcgen.InsertPlaceParams{
			FileID: id, NodeID: listing.batch.nodeID, Path: video.located.text,
			ReportedPathRaw: video.located.reportedBytes, ModifiedAtMs: &video.listed.ModifiedAtMs,
			ReadOutcome: FilingRead, FilingReason: &reason, SeenAtMs: listing.batch.nowMs,
			FilesystemDevice: storedNumber(video.listed.FilesystemDevice), Inode: storedNumber(video.listed.Inode),
		})
	}
	if err != nil {
		return fmt.Errorf("store %s unread: %w", video.located.text, err)
	}
	listing.batch.noteNewFile(video.scan)
	return nil
}

// leaveUnsettled takes out of what the listing reads each video never read that may still be being
// written, and counts it left for later: a series copied in had its episodes read half written, and
// each was filed broken (the owner, 2026-12-10). It stays stored as listed, seen, filed from its path,
// and the follow-up that the scan's end asks for (Scans.followUp) reads it once settled (D669 §1).
// One moved on its disk (concludeInodeMoves) is not read, so it is not among them.
func (listing *listingComparison) leaveUnsettled() {
	scan := listing.batch.scanInProgress()
	if scan == nil || len(listing.unreadVideos) == 0 {
		return
	}
	ingester, nowMs := listing.batch.ingester, listing.batch.nowMs
	ingester.forgetOldArrivals(nowMs)
	listing.taken.ToExamine = slices.DeleteFunc(listing.taken.ToExamine, func(file nodeproto.ExamineFile) bool {
		video, isUnread := listing.unreadVideos[file.Path.Text]
		if file.Kind != nodeproto.ExamineVideo || !isUnread {
			return false
		}
		key := arrivalKey{nodeID: listing.batch.nodeID, root: scan.root, path: string(file.Path.Bytes())}
		if ingester.isSettled(key, video.listed, nowMs) {
			return false
		}
		scan.leftForLaterCount++
		if video.storedID == 0 {
			listing.taken.NewCount--
		} else {
			listing.taken.ChangedCount--
			listing.seen = append(listing.seen, video.storedID) // still there: not for removal
		}
		return true
	})
}

// diskPlace is a file's device and inode.
type diskPlace struct{ device, inode int64 }

// movableVideos are the stored videos, read whole, the listing did not name where they are stored,
// by the device and inode they were read at: each may have moved to a path the listing named.
func (listing *listingComparison) movableVideos() map[diskPlace]sqlcgen.ListFilesToCompareRow {
	movable := map[diskPlace]sqlcgen.ListFilesToCompareRow{}
	for reported, stored := range listing.stored {
		if listing.listedPaths[reported] || stored.FilesystemDevice == nil || stored.Inode == nil ||
			!isStoredAsListed(stored, nodeproto.ExamineVideo, &nodeproto.Listed{
				SizeBytes: ptr.ValueOrZero(stored.SizeBytes), ModifiedAtMs: ptr.ValueOrZero(stored.ModifiedAtMs),
			}) {
			continue
		}
		movable[diskPlace{*stored.FilesystemDevice, *stored.Inode}] = stored
	}
	return movable
}

// concludeInodeMoves settles each new video the listing held: a stored video, read whole, on the
// same device and inode with the same size and modified time, that the listing did not name where
// it is stored and that the scan covers, moved there, and its row and history follow it without
// its being read again (D304 §5, D240 §3); any other is stored unread and read. A folder's scan
// never takes a file outside the folder for one moved into it (D272 §9), nor any scan a file where
// its listing could not read (D40).
func (listing *listingComparison) concludeInodeMoves(ctx context.Context) error {
	if len(listing.newVideos) == 0 {
		return nil
	}
	movable := listing.movableVideos()
	moved := map[string]bool{} // by the path listed, those not to read
	for _, video := range listing.newVideos {
		device, inode := storedNumber(video.listed.FilesystemDevice), storedNumber(video.listed.Inode)
		var stored sqlcgen.ListFilesToCompareRow
		found := device != nil && inode != nil
		if found {
			stored, found = movable[diskPlace{*device, *inode}]
		}
		if !found || !isAsListed(stored, video.listed) || !video.scan.mayJudgeAbsent(stored.ReportedPathRaw) {
			if err := listing.storeUnread(ctx, video); err != nil {
				return err
			}
			continue
		}
		delete(movable, diskPlace{*device, *inode})
		moved[video.listed.Path.Text] = true
		err := listing.batch.queries.MoveFileTo(ctx, sqlcgen.MoveFileToParams{
			Path: video.located.text, ReportedPathRaw: video.located.reportedBytes, SeenAtMs: listing.batch.nowMs,
			ID: stored.ID,
		})
		if err != nil {
			return fmt.Errorf("move file %d to %s: %w", stored.ID, video.located.text, err)
		}
		listing.batch.noteNewFile(video.scan) // its pass identifies it again from its new path
	}
	listing.taken.ToExamine = slices.DeleteFunc(listing.taken.ToExamine, func(file nodeproto.ExamineFile) bool {
		return file.Kind == nodeproto.ExamineVideo && moved[file.Path.Text]
	})
	return nil
}

// directoryRule is the rule a directory, relative to the root, is skipped by: the root's .trash,
// where an export keeps the files it replaced (D144), a release's sample/ (D162), a folder a NAS
// keeps for itself, a disc's folder (D306 §5), or a hidden folder below the root (D882 §2).
func directoryRule(relative string) (nodeproto.SkipRule, bool) {
	name := path.Base(relative)
	switch {
	case videofile.IsTrash(relative):
		return nodeproto.SkipTrash, true
	case videofile.IsSampleFolder(name):
		return nodeproto.SkipSample, true
	case videofile.IsSystemFolder(name):
		return nodeproto.SkipSystem, true
	case videofile.IsDiscFolder(name):
		return nodeproto.SkipDiscFolder, true
	case videofile.IsHidden(name):
		return nodeproto.SkipHidden, true
	}
	return "", false
}

// kindOf is how a file named name is read: as a video, an NFO or a subtitle; "" and no rule for an
// image beside the media, which is not read until it is needed (D215); or the rule that skips it.
func (rules ScanRules) kindOf(name string) (nodeproto.ExamineKind, nodeproto.SkipRule) {
	if videofile.IsAppleDouble(name) {
		return "", nodeproto.SkipAppleDouble
	}
	if videofile.IsHidden(name) {
		return "", nodeproto.SkipHidden
	}
	extension := videofile.ExtensionOf(name)
	switch {
	case extension == "nfo":
		return nodeproto.ExamineNFO, ""
	case rules.SubtitleExtensions[extension]:
		return nodeproto.ExamineSubtitle, ""
	case isImage(extension):
		return "", ""
	case !rules.VideoExtensions[extension] && extension != videofile.DiscImageExtension:
		return "", nodeproto.SkipExtension
	case videofile.IsSample(name):
		return "", nodeproto.SkipSample
	}
	return nodeproto.ExamineVideo, ""
}

// isStoredAsListed is whether a stored file is the one listed, read whole, as a file of kind: its size and
// modified time as stored, and what reading it gave kept: a video's
// payload hash, an NFO's bytes, a subtitle's hash. A file that was skipped or could not be read is
// read again.
func isStoredAsListed(stored sqlcgen.ListFilesToCompareRow, kind nodeproto.ExamineKind, listed *nodeproto.Listed) bool {
	if !isAsListed(stored, listed) {
		return false
	}
	sidecarKind := ptr.ValueOrZero(stored.SidecarKind)
	switch kind {
	case nodeproto.ExamineVideo:
		return sidecarKind == "" && stored.HasPayloadHash == 1 && stored.Filing != FilingSkipped &&
			stored.Filing != FilingErrored && stored.Filing != FilingAttached
	case nodeproto.ExamineNFO:
		return sidecarKind == string(nodeproto.SidecarNFO) && stored.Filing == FilingAttached && stored.HasNFOBody == 1
	case nodeproto.ExamineSubtitle:
		return sidecarKind == string(nodeproto.SidecarSubtitle) && stored.Filing == FilingAttached &&
			stored.HasPayloadHash == 1
	}
	return false
}

// isAsListed is whether a stored file's size and modified time are the listed ones, its place
// confirmed and its last read not failed: one a repoint moved is read again, whatever its size and
// modified time (D432 §6), and so is one whose read failed (D669 §2).
func isAsListed(stored sqlcgen.ListFilesToCompareRow, listed *nodeproto.Listed) bool {
	return stored.IsUnconfirmed == 0 && stored.HasReadFailure == 0 && stored.SizeBytes != nil &&
		*stored.SizeBytes == listed.SizeBytes &&
		stored.ModifiedAtMs != nil && *stored.ModifiedAtMs == listed.ModifiedAtMs
}

// isImage is an image extension a poster or backdrop beside the media is saved with (D215).
func isImage(extension string) bool {
	switch extension {
	case "jpg", "jpeg", "png", "webp", "tbn":
		return true
	}
	return false
}

// countToExamine counts a file the core is to read by why: not stored, stored as listed and asked
// read again, or stored and changed (proposals-2026-12-02 E5).
func (listing *listingComparison) countToExamine(isAsListed, isStored bool) {
	switch {
	case !isStored:
		listing.taken.NewCount++
	case isAsListed:
		listing.taken.ReadAgainCount++
	default:
		listing.taken.ChangedCount++
	}
}
