// SPDX-License-Identifier: AGPL-3.0-or-later

package trickplay

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"sync"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/decide"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// The trickplay version's pictures (trickplay.md section 1): one every 10 s, 320 px wide, in sheets
// of 10 × 10, WebP at quality 60, which phase F0 measured.
const (
	IntervalMs   = 10_000
	PictureWidth = 320
	SheetColumns = 10
	SheetRows    = 10
	WebPQuality  = 60
)

// versionsPerTrickplay is how a stored version folds the trickplay version and the recipe's into one
// number: the trickplay version times it, plus the recipe's.
const versionsPerTrickplay = 1000

// StoredVersionOf is the version a file's pictures are wanted at and kept at, by its probe's facts:
// the trickplay version the constants above are (raises.Trickplay) and the node's way of making them
// (raises.TrickplayRecipe, which nodeproto.TrickplayRecipe is the newest of), each the newest raise in
// wanted that concerns the file, so a raise of either makes again the pictures of the files it
// concerns and no other's, asking nothing of a migration (trickplay.md section 1, D649 §1). Pictures
// ended at it or later are current. A change to a constant above is a raise in raises.json.
func StoredVersionOf(wanted raises.Set, facts raises.Facts) int64 {
	return int64(wanted.Wanted(raises.Trickplay, facts))*versionsPerTrickplay +
		int64(wanted.Wanted(raises.TrickplayRecipe, facts))
}

// isOfSameSizes is whether pictures kept at version are of the sizes and sheets the constants above
// say for pictures wanted at wanted: the same trickplay version, whatever the recipe's.
func isOfSameSizes(version, wanted int64) bool {
	return version/versionsPerTrickplay == wanted/versionsPerTrickplay
}

// maxSheetIndex bounds a sheet's index: a sheet is 16 min 40 s of film, so ten thousand of them are
// more than a hundred days of it.
const maxSheetIndex = 10_000

// Nodes is what a trickplay run asks of the node channel: nodes.Service.
type Nodes interface {
	library.NodeConnections
	// ParkUnlessConnected parks a job on a node that is not connected, until its hello.
	ParkUnlessConnected(ctx context.Context, nodeID int64) error
}

// Queue is the job queue: jobs.Queue.
type Queue interface {
	EnqueueBatch(ctx context.Context, batch []jobs.Request) (int, error)
}

// Sheets are where the sheets' images are kept, content-addressed in the cache directory:
// instancedir.Directories.
type Sheets interface {
	WriteTrickplaySheet(sha256Hex string, contents []byte) error
	ReadTrickplaySheet(sha256Hex string) ([]byte, error)
	RemoveTrickplaySheet(sha256Hex string) error
	ListTrickplaySheets() ([]string, error)
}

// Indexes are the index files kept beside the sheets, one per video's bytes and version (D649 §5):
// instancedir.Directories.
type Indexes interface {
	WriteTrickplayIndex(name instancedir.TrickplayIndexName, contents []byte) error
	ReadTrickplayIndex(name instancedir.TrickplayIndexName) ([]byte, error)
	RemoveTrickplayIndex(name instancedir.TrickplayIndexName) error
	ListTrickplayIndexes() ([]instancedir.TrickplayIndexName, error)
}

// Store is the cache directory's trickplay folder: the sheets' images and their index files.
type Store interface {
	Sheets
	Indexes
}

// Parts are what the trickplay service is built from.
type Parts struct {
	Database *store.Database
	Cache    *store.Cache
	// Settings are the server's settings, which say who is part-way through a file, for the order
	// pictures owed are made in (library.FilesByUse).
	Settings library.IntSettings
	Sheets   Store
	// Raises are the raises a file's pictures are wanted by (StoredVersionOf); the zero Set is
	// raises.json's, the server's.
	Raises raises.Set
	Queue  Queue
	Nodes  Nodes
	// Exchanges are how a run is given to its node and its answers taken; the service records its
	// results and keeps its sheets with them.
	Exchanges *nodes.Exchanges
	Clock     clock.Clock
	// Version is the server's version, kept with each failure (D583 §2).
	Version string
	Logger  *slog.Logger
}

// Service has each live video's scrub-bar pictures made once per payload hash and version, and keeps
// them in cache.db and the cache directory (trickplay.md section 4).
type Service struct {
	database  *store.Database
	cache     *store.Cache
	settings  library.IntSettings
	sheets    Store
	raises    raises.Set
	queue     Queue
	nodes     Nodes
	exchanges *nodes.Exchanges
	clock     clock.Clock
	version   string
	logger    *slog.Logger
	// files is held from a sheet's image written to its row kept, and while images are removed, so a
	// removal never takes an image whose row is on its way. It is taken before indexes.
	files sync.Mutex
	// indexes is held while an index file is written from its rows or removed, so an index read from
	// older rows never replaces one read from newer.
	indexes sync.Mutex
}

// NewService returns the trickplay service, recording the nodes' runs and keeping their sheets with
// exchanges.
func NewService(parts Parts) *Service {
	service := &Service{
		database: parts.Database, cache: parts.Cache, settings: parts.Settings, sheets: parts.Sheets,
		raises: parts.Raises, queue: parts.Queue, nodes: parts.Nodes, exchanges: parts.Exchanges, clock: parts.Clock,
		version: parts.Version, logger: parts.Logger,
	}
	if service.logger == nil {
		service.logger = slog.New(slog.DiscardHandler)
	}
	parts.Exchanges.Record(nodeproto.CommandMakeTrickplay, service.record)
	parts.Exchanges.TakeSheetsBy(service.takeSheet)
	return service
}

// HandleTrickplay runs one trickplay job (jobs.KindTrickplay): the node that holds the file makes the
// pictures of its main picture, posting each sheet as it is made, from the first sheet not already
// kept. A file with no picture but covers has none made; bytes whose pictures are made, or whose
// making FFmpeg failed, are not asked again.
func (service *Service) HandleTrickplay(ctx context.Context, job jobs.Job) error {
	queries := service.database.Read()
	file, err := library.PlayableFile(ctx, queries, job.FileID)
	if errors.Is(err, library.ErrNoFile) {
		return jobs.MarkPermanent(err)
	}
	if err != nil {
		return err
	}
	probe, err := library.ProbeOf(file.ProbeJSON)
	if err != nil {
		return jobs.MarkPermanent(err)
	}
	picture, hasPicture := decide.MainVideo(probe)
	if !hasPicture || len(file.PayloadHash) == 0 {
		return nil
	}
	version, err := service.versionOf(probe)
	if err != nil {
		return jobs.MarkPermanent(err)
	}
	isEnded, sheetsMade, err := service.made(ctx, file.PayloadHash, version)
	if err != nil || isEnded {
		return err
	}
	command := nodeproto.MakeTrickplay{
		VideoStreamIndex: picture.StreamIndex, IsPictureInterlaced: picture.Video.IsInterlaced(),
		IntervalMs: IntervalMs, PictureWidth: PictureWidth,
		SheetColumns: SheetColumns, SheetRows: SheetRows, WebPQuality: WebPQuality, SheetsMade: sheetsMade,
		SheetCount: sheetCount(probe.Format.DurationMs),
	}
	located, err := library.PlaceToRead(ctx, queries, service.nodes, nil, auth.EveryLibrary(), file)
	if err != nil {
		return jobs.MarkPermanent(err)
	}
	if parked := library.ParkIfUnavailable(ctx, queries, service.nodes, job, located); parked != nil {
		return parked
	}
	if command.Video, err = library.BytesFileOf(ctx, queries, located); err != nil {
		return jobs.MarkPermanent(err)
	}
	if err := service.nodes.ParkUnlessConnected(ctx, located.NodeID); err != nil {
		return err
	}
	return service.exchanges.Assign(ctx, located.NodeID, job, nodeproto.Command{
		Work: nodeproto.Work{Type: nodeproto.CommandMakeTrickplay, MakeTrickplay: &command},
	})
}

// versionOf is the version the pictures of a file of probe are wanted at (StoredVersionOf).
func (service *Service) versionOf(probe nodeproto.Probe) (int64, error) {
	facts, err := raises.FactsOf(probe)
	if err != nil {
		return 0, fmt.Errorf("the facts of a probe: %w", err)
	}
	return StoredVersionOf(service.raises, facts), nil
}

// VersionWantedOf is the version a file's pictures are wanted at, by its kept probe: what a run of it
// keeps its sheets and its end at. A file with no probe kept is store.ErrNotFound.
func (service *Service) VersionWantedOf(ctx context.Context, fileID int64) (int64, error) {
	probeJSON, err := store.OrNotFound(service.database.Read().GetFileProbeJSON(ctx, fileID))
	if err != nil {
		return 0, fmt.Errorf("read file %d's probe: %w", fileID, err)
	}
	probe, err := library.DecodeProbe(probeJSON)
	if err != nil {
		return 0, fmt.Errorf("file %d's probe: %w", fileID, err)
	}
	return service.versionOf(probe)
}

// made is whether the bytes' pictures are made or failed at version or later, and the sheets of them
// kept at version.
func (service *Service) made(ctx context.Context, payloadHash []byte, version int64) (bool, []int, error) {
	queries := service.cache.Read()
	ended, err := queries.GetTrickplayEndedNewest(ctx, payloadHash)
	if err != nil {
		return false, nil, fmt.Errorf("read the trickplay of %s: %w", hex.EncodeToString(payloadHash), err)
	}
	if ended >= version {
		return true, nil, nil
	}
	sheets, err := queries.ListTrickplaySheets(ctx, cachegen.ListTrickplaySheetsParams{
		PayloadHash: payloadHash, Version: version,
	})
	if err != nil {
		return false, nil, fmt.Errorf("read the trickplay sheets of %s: %w", hex.EncodeToString(payloadHash), err)
	}
	var made []int
	for _, sheet := range sheets {
		made = append(made, int(sheet.SheetIndex))
	}
	return false, made, nil
}

// takeSheet keeps one sheet a node posted for a run the core holds: its image by its SHA-256 in the
// cache directory, then its row, at the version the file's pictures are wanted at, then the index of
// that version (D649 §5). A sheet posted again, as a node does whose answer was lost, changes
// nothing; one that is no image at all, of pictures of no height, or past any film's length, is
// refused for what it is.
func (service *Service) takeSheet(ctx context.Context, attempt nodes.Attempt, sheet nodeproto.TrickplaySheet) error {
	command := attempt.Work.MakeTrickplay
	payloadHash, err := hex.DecodeString(command.Video.PayloadHash)
	if err != nil || len(payloadHash) == 0 {
		return fmt.Errorf("%w: a payload hash %q", nodes.ErrMalformedResult, command.Video.PayloadHash)
	}
	if len(sheet.WebP) == 0 || sheet.Index < 0 || sheet.Index >= maxSheetIndex || sheet.PictureHeight <= 0 {
		return fmt.Errorf("%w: sheet %d of %d bytes, its pictures %d px high", nodes.ErrMalformedResult, sheet.Index,
			len(sheet.WebP), sheet.PictureHeight)
	}
	version, err := service.VersionWantedOf(ctx, command.Video.FileID)
	if err != nil {
		return fmt.Errorf("%w: sheet %d of job %d: %w", nodes.ErrMalformedResult, sheet.Index, sheet.JobID, err)
	}
	sum := sha256.Sum256(sheet.WebP)
	sha256Hex := hex.EncodeToString(sum[:])
	// The image first: a row never names an image not there.
	service.files.Lock()
	defer service.files.Unlock()
	if writeErr := service.sheets.WriteTrickplaySheet(sha256Hex, sheet.WebP); writeErr != nil {
		return fmt.Errorf("keep trickplay sheet %d of job %d: %w", sheet.Index, sheet.JobID, writeErr)
	}
	err = service.cache.Write(ctx, func(queries *cachegen.Queries) error {
		return queries.UpsertTrickplaySheet(ctx, cachegen.UpsertTrickplaySheetParams{
			PayloadHash: payloadHash, Version: version, SheetIndex: int64(sheet.Index),
			SheetSha256Hex: sha256Hex, SizeBytes: int64(len(sheet.WebP)),
			PictureHeight: int64(sheet.PictureHeight), MadeAt: service.clock.Now().UnixMilli(),
		})
	})
	if err != nil {
		return fmt.Errorf("keep trickplay sheet %d of job %d: %w", sheet.Index, sheet.JobID, err)
	}
	service.writeIndex(ctx, payloadHash, version)
	return nil
}

// record keeps how a node's run ended, whether or not its job still waits: made, or FFmpeg's word
// that it cannot, a fact about the bytes kept so they are not asked again (D231 §4, D244 §1). A
// refusal or a stall keeps nothing; the sheets posted before it stay, and the next run resumes after
// them.
func (service *Service) record(ctx context.Context, _ int64, result nodeproto.Result) error {
	answer, command := result.Trickplay, result.Work.MakeTrickplay
	if answer == nil || command == nil {
		return fmt.Errorf("a trickplay's result carries no answer, or names no trickplay: %w", nodes.ErrMalformedResult)
	}
	if answer.Refusal != "" || answer.Stall != nil {
		return nil
	}
	return service.keepEnd(ctx, *command, answer.Failure)
}

// keepEnd keeps a run's end, at the version its file's pictures are wanted at, and the index of that
// version: made, or failed with failure. Once made, every older version of the bytes' pictures is
// thrown out, with each sheet's image no other row names (D649 §3); a failure keeps them, still
// served. A run of a file whose probe is gone keeps nothing.
func (service *Service) keepEnd(ctx context.Context, command nodeproto.MakeTrickplay, failure string) error {
	payloadHash, err := hex.DecodeString(command.Video.PayloadHash)
	if err != nil {
		return fmt.Errorf("%w: a payload hash %q: %w", nodes.ErrMalformedResult, command.Video.PayloadHash, err)
	}
	version, err := service.VersionWantedOf(ctx, command.Video.FileID)
	if errors.Is(err, store.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	row := cachegen.UpsertTrickplayParams{
		PayloadHash: payloadHash, Version: version, VideoStreamIndex: int64(command.VideoStreamIndex),
	}
	now := service.clock.Now().UnixMilli()
	if failure != "" {
		row.Failure, row.FailedAt, row.FailedOnVersion = &failure, &now, &service.version
	} else {
		row.DoneAt = &now
	}
	if err := service.cache.Write(ctx, func(queries *cachegen.Queries) error {
		return queries.UpsertTrickplay(ctx, row)
	}); err != nil {
		return fmt.Errorf("keep how the trickplay of %s ended: %w", command.Video.PayloadHash, err)
	}
	service.writeIndex(ctx, payloadHash, version)
	if failure != "" {
		return nil
	}
	return service.forgetOlderThan(ctx, payloadHash, version)
}

// Assignee is how a trickplay job given to a node is resolved, with runner, its kind's (D234 §7), as
// a read-through's is: a refusal is the node's and tried again, FFmpeg's failure is the file's and
// kept, and two stalls in a row, or two runs that stopped moving, are the file's failure, kept.
func (service *Service) Assignee(runner nodes.Resolver) nodes.Assignee {
	keepFailure := func(ctx context.Context, attempt nodes.Attempt) func(failure string) error {
		return func(failure string) error {
			if attempt.Work.MakeTrickplay == nil {
				return nil
			}
			return service.keepEnd(ctx, *attempt.Work.MakeTrickplay, failure)
		}
	}
	return nodes.Assignee{
		Runner: runner,
		Answer: func(ctx context.Context, job jobs.Job, attempt nodes.Attempt, result nodeproto.Result) error {
			about := fmt.Sprintf("making file %d's trickplay pictures", job.FileID)
			if result.Trickplay == nil {
				return fmt.Errorf("node %d answered %s with something other than a trickplay", attempt.NodeID, about)
			}
			answer := *result.Trickplay
			switch {
			case answer.Refusal != "":
				return nodes.RefusalError(attempt.NodeID, about, answer.Refusal, answer.RefusalCode)
			case answer.Stall != nil:
				return nodes.FFmpegStallOutcome(job, attempt.NodeID, about, *answer.Stall, keepFailure(ctx, attempt))
			case answer.Failure != "":
				return jobs.MarkPermanent(errors.New(answer.Failure))
			}
			return nil
		},
		Unanswered: func(ctx context.Context, job jobs.Job, attempt nodes.Attempt, err error) error {
			return nodes.UnansweredOutcome(job, err, keepFailure(ctx, attempt))
		},
	}
}

// fileIDsPerSweepRead is how many file ids the sweep reads at a time: an internal read size, as the
// read-through's sweep reads (readthrough's fileIDsPerSweepRead). Any value gives the same answer.
const fileIDsPerSweepRead = 1000

// isEndedFunc says whether a payload hash's pictures are made or failed at version or later.
type isEndedFunc func(payloadHash []byte, version int64) (bool, error)

// FilesToMake are the live videos with a picture whose bytes' pictures are neither made nor failed at
// the version wanted of each or later (D649 §1), leaving out a file under a root or disk that is
// unavailable, which is not there to read (D231 §5), in the order of use, the file someone is
// part-way through first (library.FilesByUse, D649 §4).
func (service *Service) FilesToMake(ctx context.Context) ([]int64, error) {
	owed, err := service.owed(ctx)
	if err != nil {
		return nil, err
	}
	ids := make([]int64, 0, len(owed))
	for _, file := range owed {
		ids = append(ids, file.id)
	}
	return service.inOrderOfUse(ctx, ids)
}

// owedFile is a file whose pictures are owed, and the newest version they ended at, 0 for none.
type owedFile struct {
	id     int64
	ended  int64
	wanted int64
}

// owed are the files FilesToMake finds, by id, each with the newest version its pictures ended at.
func (service *Service) owed(ctx context.Context) ([]owedFile, error) {
	ended, err := service.cache.Read().ListTrickplaysEndedNewest(ctx)
	if err != nil {
		return nil, fmt.Errorf("list the trickplays made: %w", err)
	}
	endedAt := make(map[string]int64, len(ended))
	for _, row := range ended {
		endedAt[string(row.PayloadHash)] = row.Version
	}
	isEnded := func(payloadHash []byte, version int64) (bool, error) {
		return endedAt[string(payloadHash)] >= version, nil
	}
	lastFileID, err := service.database.Read().GetMaxFileID(ctx)
	if err != nil {
		return nil, fmt.Errorf("read the last file id: %w", err)
	}
	var files []owedFile
	for after := int64(0); after < lastFileID; after += fileIDsPerSweepRead {
		among, amongErr := service.toMakeAmong(ctx, after, after+fileIDsPerSweepRead, isEnded)
		if amongErr != nil {
			return nil, amongErr
		}
		for _, file := range among {
			files = append(files, owedFile{id: file.id, ended: endedAt[string(file.payloadHash)], wanted: file.version})
		}
	}
	return files, nil
}

// CountOwedByRaise is how many files' pictures are owed because a raise of kind wants them again,
// raises.Trickplay or raises.TrickplayRecipe: those whose pictures ended at an older version of that
// kind's part of the stored version than the one wanted (D649 §6). A file a raise of each owes is
// counted for each; one whose pictures were never made is counted for neither, as no raise owes them.
func (service *Service) CountOwedByRaise(ctx context.Context, kind raises.Kind) (int, error) {
	part := func(version int64) int64 { return version / versionsPerTrickplay }
	if kind == raises.TrickplayRecipe {
		part = func(version int64) int64 { return version % versionsPerTrickplay }
	}
	owed, err := service.owed(ctx)
	if err != nil {
		return 0, err
	}
	count := 0
	for _, file := range owed {
		if file.ended > 0 && part(file.ended) < part(file.wanted) {
			count++
		}
	}
	return count, nil
}

// inOrderOfUse is ids in the order library.FilesByUse gives, any it does not name last, by id.
func (service *Service) inOrderOfUse(ctx context.Context, ids []int64) ([]int64, error) {
	if len(ids) == 0 {
		return ids, nil // nothing owed: the library's use is not read
	}
	byUse, err := library.FilesByUse(ctx, service.database, service.settings)
	if err != nil {
		return nil, err
	}
	rank := make(map[int64]int, len(byUse))
	for position, id := range byUse {
		rank[id] = position
	}
	ordered := slices.Clone(ids)
	slices.SortStableFunc(ordered, func(first, second int64) int {
		firstRank, isFirstRanked := rank[first]
		secondRank, isSecondRanked := rank[second]
		switch {
		case isFirstRanked && isSecondRanked:
			return firstRank - secondRank
		case isFirstRanked:
			return -1
		case isSecondRanked:
			return 1
		}
		return 0
	})
	return ordered, nil
}

// toMake is a file toMakeAmong finds: its id and its bytes' payload hash.
type toMake struct {
	id          int64
	payloadHash []byte
	version     int64
}

// toMakeAmong are the files FilesToMake finds among the ids past after and up to through, by id,
// isEnded saying whether a payload hash's pictures are made or failed at the version wanted of the
// file or later. A file whose kept probe cannot be read is left out, and logged.
func (service *Service) toMakeAmong(ctx context.Context, after, through int64, isEnded isEndedFunc) ([]toMake, error) {
	queries := service.database.Read()
	rows, err := queries.ListVideosForTrickplay(ctx, sqlcgen.ListVideosForTrickplayParams{
		AfterID: after, ThroughID: through,
	})
	if err != nil {
		return nil, fmt.Errorf("list the videos for trickplay: %w", err)
	}
	unavailability := library.NewUnavailability(queries)
	var files []toMake
	for _, row := range rows {
		probe, probeErr := library.DecodeProbe(row.ProbeJSON)
		var version int64
		if probeErr == nil {
			version, probeErr = service.versionOf(probe)
		}
		if probeErr != nil {
			service.logger.WarnContext(ctx, "a file's scrub-bar pictures are not made: its probe cannot be read",
				slogx.EventKey, "trickplayProbeUnread", "fileId", row.ID, "err", probeErr)
			continue
		}
		ended, endedErr := isEnded(row.PayloadHash, version)
		if endedErr != nil {
			return nil, endedErr
		}
		if ended {
			continue
		}
		_, isUnavailable, underErr := unavailability.Under(ctx, row.NodeID, row.ReportedPathRaw)
		if underErr != nil {
			return nil, underErr
		}
		if !isUnavailable {
			files = append(files, toMake{id: row.ID, payloadHash: row.PayloadHash, version: version})
		}
	}
	return files, nil
}

// QueueForPlay queues a trickplay for each of the files played that FilesToMake would find, as the
// sweep queues it, so a film played before the sweep after its scan has a job for the play to raise
// (D582 §1). A file whose job is open already, or whose pictures are made or failed, gets none.
func (service *Service) QueueForPlay(ctx context.Context, fileIDs []int64) error {
	isEnded := func(payloadHash []byte, version int64) (bool, error) {
		ended, _, err := service.made(ctx, payloadHash, version)
		return ended, err
	}
	var requests []jobs.Request
	for _, fileID := range fileIDs {
		files, err := service.toMakeAmong(ctx, fileID-1, fileID, isEnded)
		if err != nil {
			return err
		}
		for _, file := range files {
			requests = append(requests, sweptRequests([]int64{file.id})...)
		}
	}
	if _, err := service.queue.EnqueueBatch(ctx, requests); err != nil {
		return fmt.Errorf("queue the trickplays of the files played: %w", err)
	}
	return nil
}

// sweptRequests are the trickplay jobs of ids as the sweep queues them: at background priority,
// behind every cheaper pass in the queue's order (trickplay.md section 4, D102).
func sweptRequests(ids []int64) []jobs.Request {
	requests := make([]jobs.Request, 0, len(ids))
	for _, id := range ids {
		requests = append(requests, jobs.Request{
			Kind: jobs.KindTrickplay, Target: jobs.Target{FileID: id}, Priority: jobs.PriorityBackground,
			Reason: "makes the scrub bar's pictures of it",
		})
	}
	return requests
}

// QueueTrickplays queues a trickplay for every file FilesToMake finds, in its order of use, which the
// queue runs them in (D649 §4), at background priority, behind every cheaper pass in the queue's order
// (trickplay.md section 4, D102), and returns how many it queued. Interest raises a film's job like
// any other of its jobs (D324).
func (service *Service) QueueTrickplays(ctx context.Context) (int, error) {
	ids, err := service.FilesToMake(ctx)
	if err != nil {
		return 0, err
	}
	queued, err := service.queue.EnqueueBatch(ctx, sweptRequests(ids)) // a batch to each write, not a write each (S4)
	if err != nil {
		return queued, fmt.Errorf("queue the swept trickplays: %w", err)
	}
	return queued, nil
}
