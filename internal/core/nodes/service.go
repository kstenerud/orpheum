// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
)

// NodeIDHeader carries the node's id, from the hello reply, on every request after the hello.
const NodeIDHeader = "Orpheum-Node-ID"

// Settings is what the service reads from the settings.
type Settings interface {
	Int(ctx context.Context, key settings.Key) (int64, error)
	Duration(ctx context.Context, key settings.Key) (time.Duration, error)
	Bool(ctx context.Context, key settings.Key) (bool, error)
	String(ctx context.Context, key settings.Key) (string, error)
}

// ScanRequester asks for a scan of a node's root: library.Scans (D240).
type ScanRequester interface {
	// RequestOnHello asks for the scan a node's hello brings of a root a library covers: before other
	// work when the root is unavailable, as the scan that brings it back (D240 §1, D328).
	RequestOnHello(ctx context.Context, nodeID int64, root string) error
	// RequestOnReturn asks for the scan of a library folder whose disk answers again, as RequestOnHello
	// would, but joining no listing already with the node, which may have gone to it while the disk
	// did not answer.
	RequestOnReturn(ctx context.Context, nodeID int64, root string) error
	// MarkRootNotNamed makes a library root its node's hello no longer names unavailable from now
	// (D241 §2).
	MarkRootNotNamed(ctx context.Context, nodeID int64, root string) error
	// MarkRootNamed is a library root its node's hello names a root holding: one it did not name until
	// now is asked for the scan that brings it back (D241 §2).
	MarkRootNamed(ctx context.Context, nodeID int64, root string) error
	// MarkStalled makes the deepest place the scans know under a root that holds waitingOn, whose
	// disk is not answering, unavailable from now, and asks for the scan that brings it back (D233
	// §10, D328 §5).
	MarkStalled(ctx context.Context, nodeID int64, root, waitingOn string) (place string, since time.Time, err error)
	// BringBackRoot makes an unavailable root whose disk answers again available at once, when the disk
	// is the one its last complete scan read, and says whether it did (D233 §10).
	BringBackRoot(ctx context.Context, nodeID int64, root string, device uint64, isMountPoint bool) (bool, error)
}

// ChangeTaker says which library folders a node's watcher watches, and takes its word that something
// changed under one: library.ScanSchedule, which scans the folder when its library is watched (D272
// §9).
type ChangeTaker interface {
	// WatchedFolders are the folders the node watches, which its hello's reply and each poll's answer
	// name (nodeproto.HelloReply.WatchFolders).
	WatchedFolders(ctx context.Context, nodeID int64) ([]string, error)
	TakeChange(ctx context.Context, nodeID int64, root, folder string) error
}

// ResultSink receives a node's word on a job, to hand to the job that asked: Exchanges. It is the
// one way a node's results reach the core; an artwork result, the artwork store's one way in
// (D212 §8).
type ResultSink interface {
	// Deliver records a result and hands it to the job waiting for it; an error leaves it
	// unacknowledged.
	Deliver(ctx context.Context, nodeID int64, result nodeproto.Result) error
	// Reject fails the attempt a result answers that the core refused for what it is (why, an
	// ErrMalformedResult), so its job does not wait on a result that would be refused at every send;
	// an error leaves the result unacknowledged.
	Reject(ctx context.Context, nodeID int64, result nodeproto.Result, why error) error
	// DeliverProgress hands a node's word on where an attempt is to the job waiting for it.
	DeliverProgress(ctx context.Context, nodeID int64, progress nodeproto.Progress)
	// Interrupt tells the jobs given to a node under another start than startID, the one its hello
	// names, that it started again, losing what it held (D238 §3).
	Interrupt(ctx context.Context, nodeID int64, startID string)
	// Reconcile reconciles the jobs given to a node with the attempts its status says it holds, but for
	// those whose command, onTheirWay, it has not taken yet (D234 §6).
	Reconcile(ctx context.Context, nodeID int64, held []nodeproto.HeldAttempt, onTheirWay map[string]bool)
}

// Destinations are the job queue's parked destinations (jobs.Queue): a node's hello brings back
// the work parked on it, and its status showing room the runs parked on its prepared
// directory (D231 §5, §11).
type Destinations interface {
	Unpark(ctx context.Context, destination jobs.Destination)
}

// Service is the core's side of the node channel (cut-a §4, D207): it enrols nodes, queues their
// commands, receives their reports and knows when each last spoke and whether it is connected.
type Service struct {
	database     *store.Database
	clock        clock.Clock
	settings     Settings
	destinations Destinations
	logger       *slog.Logger
	pollHold     time.Duration

	resultSink ResultSink
	// trickplaySheets take the trickplay runs' sheets (SetTrickplaySheets); nil refuses them.
	trickplaySheets TrickplaySheets
	heldResults     HeldResultReader
	scans           ScanRequester
	// changes takes the nodes' watchers' notices; nil drops them.
	changes ChangeTaker
	// storeTiers says how strongly each chunk store is kept (D309 §8); nil sends none.
	storeTiers StoreTiers
	// ffmpegFailures forget, and ffmpegFailuresForgotten is told once they have, the failures FFmpeg
	// made of a node's files when it says hello with another FFmpeg build (D535 §9).
	ffmpegFailures          FFmpegFailures
	ffmpegFailuresForgotten func()

	mutex                sync.Mutex
	nodesHeardSinceStart map[int64]*connectedNode
	// protocolByNodeID is the protocol version each node that needs updating last said hello in:
	// another than this core's, so it was refused (D233 §9). Guarded by mutex.
	protocolByNodeID map[int64]int
	// lockedByNodeID is each node that started locked and has not said hello since (D450 §1). Guarded by
	// mutex.
	lockedByNodeID map[int64]lockedNode

	// enrolment is who may speak on the channel: the nodes' secrets and pairing codes (D894 §1).
	enrolment *enrolment
}

// HeldResultReader fetches a result a node holds, too large to post, from its byte socket:
// ByteSocketClient.
type HeldResultReader interface {
	ReadHeldResult(ctx context.Context, nodeID int64, posted nodeproto.Result) (nodeproto.Result, error)
}

// SetHeldResultReader names how a result a node holds is fetched. Set it before the channel serves;
// a held result that arrives with none set is refused.
func (service *Service) SetHeldResultReader(reader HeldResultReader) {
	service.heldResults = reader
}

// SetScans names what a hello asks for its roots' scans of. Set it before the channel serves; with
// none set, a hello asks for no scan.
func (service *Service) SetScans(scans ScanRequester) {
	service.scans = scans
}

// StoreTiers says how strongly each chunk store is kept, by its directory: playback.Service.StoreTiers.
type StoreTiers func(ctx context.Context) (map[string]nodeproto.KeepTier, error)

// SetStoreTiers names what says how strongly each chunk store is kept, sent with every answer to a
// node's poll (D309 §8). Set it before the channel serves; with none set, none is sent, and the
// nodes remove the least lately used first.
func (service *Service) SetStoreTiers(tiers StoreTiers) {
	service.storeTiers = tiers
}

// SetChanges names what takes the nodes' watchers' notices. Set it before the channel serves; with
// none set, a notice is taken and dropped.
func (service *Service) SetChanges(changes ChangeTaker) {
	service.changes = changes
}

// SetResultSink names where the nodes' results go. Set it before the channel serves; a result that
// arrives with none set is refused.
func (service *Service) SetResultSink(sink ResultSink) {
	service.resultSink = sink
}

// ServiceParts are what the service is built from.
type ServiceParts struct {
	Database *store.Database
	Clock    clock.Clock
	Settings Settings
	// Destinations are the job queue's parked destinations, which a hello and a status bring back.
	Destinations Destinations
	Logger       *slog.Logger
	// PollHold is how long a command long-poll waits before it answers with nothing.
	PollHold time.Duration
}

// NewService returns the service.
func NewService(parts ServiceParts) *Service {
	return &Service{
		database: parts.Database, clock: parts.Clock, settings: parts.Settings,
		destinations: parts.Destinations, logger: parts.Logger, pollHold: parts.PollHold,
		nodesHeardSinceStart: map[int64]*connectedNode{}, protocolByNodeID: map[int64]int{},
		lockedByNodeID: map[int64]lockedNode{}, enrolment: newEnrolment(),
	}
}

// Handler serves the node channel's paths: a hello and a locked report to a node that proves itself by
// its secret or a pairing code, and every other path only to a request that carries a known node's
// secret (D894 §1).
func (service *Service) Handler() http.Handler {
	authenticated := http.NewServeMux()
	authenticated.HandleFunc("POST "+nodeproto.PathStatus, service.takeStatus)
	authenticated.HandleFunc("GET "+nodeproto.PathCommands, service.serveCommands)
	authenticated.HandleFunc("POST "+nodeproto.PathResult, service.takeResult)
	authenticated.HandleFunc("POST "+nodeproto.PathProgress, service.takeProgress)
	authenticated.HandleFunc("POST "+nodeproto.PathTrickplaySheet, service.takeTrickplaySheet)
	authenticated.HandleFunc("POST "+nodeproto.PathChanged, service.takeChanged)
	mux := http.NewServeMux()
	mux.HandleFunc("POST "+nodeproto.PathHello, service.hello)
	mux.HandleFunc("POST "+nodeproto.PathLocked, service.takeLocked)
	mux.Handle("/", service.authenticated(authenticated))
	return mux
}

// knownNodeIDOf reads the node's id from a request after its hello, answering 400 or 409 if it is
// missing or unknown.
func (service *Service) knownNodeIDOf(writer http.ResponseWriter, request *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(request.Header.Get(NodeIDHeader), 10, 64)
	if err != nil {
		http.Error(writer, "every request after the hello names its node in "+NodeIDHeader, http.StatusBadRequest)
		return 0, false
	}
	service.mutex.Lock()
	_, known := service.nodesHeardSinceStart[id]
	service.mutex.Unlock()
	if !known {
		answerSayHelloFirst(writer)
		return 0, false
	}
	return id, true
}

// answerSayHelloFirst answers a request from a node the core does not know: it says hello again.
func answerSayHelloFirst(writer http.ResponseWriter) {
	http.Error(writer, "say hello first: the core does not know this node", http.StatusConflict)
}

// forgetNodeLocked forgets a node's channel: its queued commands are dropped, and a long-poll it
// holds open is answered at once, telling it to say hello first. Locked by its caller.
func (service *Service) forgetNodeLocked(nodeID int64) {
	if node, isKnown := service.nodesHeardSinceStart[nodeID]; isKnown {
		close(node.wake)
		delete(service.nodesHeardSinceStart, nodeID)
	}
}

func (service *Service) fail(ctx context.Context, writer http.ResponseWriter, action string, err error) {
	service.logger.ErrorContext(ctx, "the node channel failed",
		slogx.EventKey, "nodeChannelFailed", "action", action, "err", err)
	http.Error(writer, action+" failed", http.StatusInternalServerError)
}

func writeJSON(writer http.ResponseWriter, value any) {
	writer.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(writer).Encode(value); err != nil {
		// The node hung up; it will say hello again.
		return
	}
}
