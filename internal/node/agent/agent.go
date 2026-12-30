// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"maps"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/diskwatch"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/folderid"
	"github.com/kstenerud/orpheum/internal/node/namedfile"
	"github.com/kstenerud/orpheum/internal/node/prepared"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/diskspace"
	"github.com/kstenerud/orpheum/internal/platform/selfuse"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/platform/unixsocket"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// nodeHeader names the node on every request after its hello; the core's nodes.NodeIDHeader.
const nodeHeader = "Orpheum-Node-ID"

// coreURL is the base of every request. The host is a placeholder: the dialer ignores it and
// connects to the core's socket.
const coreURL = "http://orpheum-core"

// Scanner lists under a media root and examines files there; scan.Scanner is the real one.
type Scanner interface {
	List(ctx context.Context, root *confine.MediaRoot, command nodeproto.List, between func() error) (
		[]nodeproto.ScanRecord, error)
	Examine(ctx context.Context, root *confine.MediaRoot, files []nodeproto.ExamineFile, between func() error) (
		[]nodeproto.ScanRecord, error)
}

// Artworker re-encodes an image; artwork.Deriver is the real one (D212).
type Artworker interface {
	Derive(ctx context.Context, command nodeproto.Artwork) nodeproto.ArtworkResult
}

// StillTaker takes a frame still from a video, for the Artworker to re-encode; artwork.Deriver is the
// real one (D362).
type StillTaker interface {
	Still(ctx context.Context, film execx.Film, streamIndex int, isInterlaced bool, at time.Duration) ([]byte, error)
}

// SpeedTrials are the node's start-up speed trials: speedtrial.Trials.
type SpeedTrials interface {
	// Start runs them once, in the background, on the node's lifetime.
	Start(ctx context.Context)
	// ChunksRunStarts says a run of chunks started, which stops a trial going; ends says it ended.
	ChunksRunStarts() (ends func())
	// Results are every trial once all have ended; nil before.
	Results() []nodeproto.SpeedTrial
}

// Workers are what the agent runs commands with.
type Workers struct {
	// Credentials are how the node proves itself to the core (D894 §1); nil carries none, which a core
	// refuses.
	Credentials *Credentials
	Scanner     Scanner
	Artworker   Artworker
	// StillTaker is nil on a node that does not take frame stills, which refuses them.
	StillTaker StillTaker
	// Subtitler is nil on a node that does not extract subtitles.
	Subtitler Subtitler
	// ThroughReader is nil on a node that does not read videos through.
	ThroughReader ThroughReader
	// SoundFingerprinter is nil on a node that does not fingerprint sound, which refuses to find a
	// season's repeats.
	SoundFingerprinter SoundFingerprinter
	// Trickplayer is nil on a node that does not make trickplay pictures, which refuses them.
	Trickplayer Trickplayer
	// FieldSampler samples a picture for fields at one place (D676); nil on a node that does not,
	// which answers each ask with why.
	FieldSampler FieldSampler
	// ProbeReader reads a video's probe again outside a scan (D868 §2); nil on a node that does not,
	// which answers each ask with why.
	ProbeReader ProbeReader
	// SystemVideoMaker makes the server's own videos into the node's system folder (D435 §4); nil on
	// a node that has no system folder, which answers each ask with why.
	SystemVideoMaker SystemVideoMaker
	// ChunkMaker is nil on a node that does not make chunks.
	ChunkMaker ChunkMaker
	// PreparedShelf keeps the prepared directory within its budget; nil on a node that has none.
	PreparedShelf PreparedShelf
	// PreparedDirectory is where chunks are made, whose disk the status reports; empty on a node
	// that has none.
	PreparedDirectory string
	// EndedWorkKept is how long the node remembers an attempt whose result the core acknowledged,
	// so the same command sent again is not run again: node.ended_work_kept_hours.
	EndedWorkKept time.Duration
	// HeldResults are the results too large to post, which the byte socket serves; New makes them
	// when nil.
	HeldResults *HeldResults
	// FindDevices finds what the roots and prepared directory are on, for each hello (D240 §5):
	// hardware.Devices over them. Nil finds none.
	FindDevices func() ([]nodeproto.Device, error)
	// Stuck is the work the node gave up on that has not ended, for its status (D233 §10):
	// StuckOf the runner's. Nil has none.
	Stuck func() []nodeproto.Stuck
	// Watcher watches the library folders the core names in the hello's reply and each poll's answer;
	// what it saw change in them a session posts, and each folder's watch the status says (D272 §9);
	// nil watches nothing.
	Watcher Watcher
	// Folders are the core's ids of the node's folders, which the agent takes from the hello's reply
	// and each poll's answer and its lines at INFO and above name a folder by (proposals-2026-12-02
	// E1); shared with the watcher and the byte server. Nil names every folder 0.
	Folders *folderid.Index
	// ReadStallWindow is how long a listing's or an examining's own reading may go without moving
	// before the node answers it as stalled on its disk (D233 §10): ReadStallWindowFor the probe's
	// timeout. Zero is defaultReadStallWindow.
	ReadStallWindow time.Duration
	// OpenStallWindow is how long opening a file to read may take before the node answers the work
	// as stalled on its disk (D233 §10). Zero is defaultOpenStallWindow.
	OpenStallWindow time.Duration
	// Disks is the gate the node's readings of its roots go through, which its byte socket shares, so
	// one stuck root holds one stuck reading of the node's (diskwatch); nil is a gate of its own.
	Disks *diskwatch.Gate
	// Hashes are the payload hashes the node remembers, which its byte socket shares, so a film
	// opened unchanged by each run of chunks, read-through and extraction is hashed once; nil is the
	// agent's own.
	Hashes *namedfile.Hashes
	// Films makes each run's film from the file the node opened (openFilm); nil reads every film by
	// its path.
	Films Films
	// SetStatusEvery sets how often the tick Run is given comes, when the core says (a time.Ticker's
	// Reset); nil keeps the tick as it is.
	SetStatusEvery func(every time.Duration)
	// ReadSelfUse reads what the node, with the FFmpeg runs it started, uses of its machine, for its
	// status: selfuse.Read. Nil says nothing of it.
	ReadSelfUse func() (selfuse.Sample, error)
	// SpeedTrials are the node's start-up speed trials (internal/node/speedtrial), started after the
	// first hello, out of each run of chunks' way, whose results the status carries; nil on a node
	// that makes no chunks.
	SpeedTrials SpeedTrials
	// SetLogLevel writes the node's log at the level the core names (nodeproto.Tuning.LogLevel, D525
	// §1), called when the core says one other than the last; nil keeps the level as it is.
	SetLogLevel func(ctx context.Context, name string)
}

// defaultOpenStallWindow is how long the node waits for a file it is to read to open: a disk asleep
// spins up within it, and a disk whose network share's host is gone never answers, where a person
// waiting to play was left with a spinning player until the core's half hour without movement
// (staging, 2026-10-21, the production NAS's NFS share down).
const defaultOpenStallWindow = 30 * time.Second

// defaultReadStallWindow is the least time a reading in the node's own process may go without
// moving: a listing lists each entry and an examining reads a hash in chunks, so minutes without
// either is a disk not answering, not a slow one.
const defaultReadStallWindow = 5 * time.Minute

// ReadStallWindowFor is the read window of a node whose ffprobe may take up to probeTimeout on one
// file, during which an examining does not move: defaultReadStallWindow past it.
func ReadStallWindowFor(probeTimeout time.Duration) time.Duration {
	return defaultReadStallWindow + probeTimeout
}

// Watcher is the node's watcher of the library folders inside its roots: watch.Watcher.
type Watcher interface {
	// Watch has it watch these folders and no others, returning at once
	// (nodeproto.HelloReply.WatchFolders).
	Watch(folders []string)
	Changes() <-chan nodeproto.Changed
	States() []nodeproto.RootWatch
}

// PreparedShelf keeps the prepared directory within its budget: prepared.Shelf (D217 §5). It evicts
// the makings that never finished (D238 §2).
type PreparedShelf interface {
	Evict(ctx context.Context) (prepared.Usage, error)
	// Usage is what the directory holds, measured again while its disk has no room.
	Usage(ctx context.Context) (prepared.Usage, bool)
	EvictUnfinished() (evicted []string, err error)
	// SetStoreTiers keeps how strongly the core's players want each chunk store kept (D309 §8).
	SetStoreTiers(tiers map[string]nodeproto.KeepTier)
	// CheckStoresOf checks every file of a film's file's stores of chunks against its record, dropping
	// what is missing, damaged or unrecorded, for a full rescan (D392 §4).
	CheckStoresOf(ctx context.Context, fileID int64) nodeproto.ChunksChecked
}

// Agent is the node's loop (D207): it dials the core's socket, says hello, long-polls for
// commands and holds the work they give it, and posts its status every tick. When the poll or a
// status breaks it waits for the next tick and says hello again.
type Agent struct {
	client      *http.Client
	credentials *Credentials
	roots       map[string]*confine.MediaRoot
	workers     Workers
	clock       clock.Clock
	logger      *slog.Logger

	work *workList
	// runsGoing are the runs of chunks and of trickplay going, which tells a run of a quality whether
	// another went beside it (start-quality-by-node-speed.md §3).
	runsGoing runsGoing
	ended     *endedAttempts
	// stuckReads are the readings the node answered as stalled that have not ended.
	stuckReads stuckReads
	// diskGate is the gate every reading of a root goes through, one stuck at most on each (diskwatch).
	diskGate *diskwatch.Gate
	// measureSpace measures a disk's space: diskspace.Measure; a test's may block as a disk that does
	// not answer does.
	measureSpace func(path string) (diskspace.Space, error)
	// answering is which disks the last status found not answering.
	answering diskAnswering
	// openFile opens a file a command names: the workers' Hashes' OpenNamed; a test's may block as a
	// disk that does not answer does.
	openFile func(roots map[string]*confine.MediaRoot, named nodeproto.BytesFile) (*os.File, fs.FileInfo, error)
	// takenCommandSeq is the last command this session took, which the status says.
	takenCommandSeq atomic.Int64
	// storeTiers are the chunk stores' tiers the core last said (D309 §8), which a change is logged
	// against; read and written by the poll alone.
	storeTiers  map[string]nodeproto.KeepTier
	answerRetry answerRetry
	// statusEvery is how often the core last said to post the status, which a change is set against;
	// starts at nodeproto.StartingStatusEverySeconds.
	statusEvery atomic.Int64
	// progressEverySeconds is how often, at most, a running read-through tells the core how far it is, as
	// the core last said (nodeproto.Tuning); starts at nodeproto.StartingProgressEverySeconds.
	progressEverySeconds atomic.Int64
	// logLevel is the log level the core last said (nodeproto.Tuning.LogLevel), which a change is set
	// against; empty until it says one.
	logLevel atomic.Pointer[string]
	// selfUseFailing says once that the node cannot read what it uses, which does not change.
	selfUseFailing sync.Once
	// coreFailing is the lasting failure to keep a session with the core, which Run alone touches:
	// said as it begins, then once a minute, and its length at the next hello.
	coreFailing slogx.Failing

	// helloAgain says the hello changed since the session's was said (TakeHardware): the session ends
	// and the next is begun at once, its runs going on. Holds one signal at most.
	helloAgain chan struct{}

	mutex sync.Mutex
	// hello is the hello the next session says, with the devices found then. Guarded by mutex.
	hello nodeproto.Hello
	// devices are what the roots are on, as the last hello found them. Guarded by mutex.
	devices nodeproto.Devices
}

// errHelloChanged ends a session whose hello no longer says what the node has (TakeHardware).
var errHelloChanged = errors.New("the node's hello changed")

// errSessionTaskPanicked ends a session one of whose tasks panicked: the node says hello again.
var errSessionTaskPanicked = errors.New("a task of the node's session panicked")

// TakeHardware has the node say hello again at once with hardware and capabilities, what it found
// for encoding once the trials its card refused an encode session at the start were tried again
// (D668), so the core and This machine have the answer. The session ends for it, and the next
// begins under the same start (D238 §3): the runs going and those held go on as after any session's
// end (D233 §2).
func (agent *Agent) TakeHardware(hardware nodeproto.Hardware, capabilities []string) {
	agent.mutex.Lock()
	agent.hello.Hardware = hardware
	agent.hello.Capabilities = slices.Clone(capabilities)
	agent.mutex.Unlock()
	select {
	case agent.helloAgain <- struct{}{}:
	default:
	}
}

// New returns an agent that talks to the core at socketPath. The hello is sent as given, with
// the roots' paths and this build's protocol version filled in.
func New(
	socketPath string, hello nodeproto.Hello, roots []*confine.MediaRoot, workers Workers, clockSource clock.Clock,
	logger *slog.Logger,
) *Agent {
	if workers.HeldResults == nil {
		workers.HeldResults = NewHeldResults()
	}
	if workers.Hashes == nil {
		workers.Hashes = namedfile.NewHashes()
	}
	byPath := make(map[string]*confine.MediaRoot, len(roots))
	hello.ProtocolVersion = nodeproto.ProtocolVersion
	if workers.SystemVideoMaker != nil {
		hello.SystemFolder = workers.SystemVideoMaker.Folder()
	}
	hello.RootPaths = make([]string, 0, len(roots))
	for _, root := range roots {
		byPath[root.Path()] = root
		hello.RootPaths = append(hello.RootPaths, root.Path())
	}
	agent := &Agent{
		client: unixsocket.Client(socketPath, 0), credentials: workers.Credentials,
		hello: hello, roots: byPath, helloAgain: make(chan struct{}, 1),
		workers: workers,
		clock:   clockSource, logger: logger, work: newWorkList(hello.Capacity, clockSource),
		ended:       newEndedAttempts(),
		answerRetry: defaultAnswerRetry(),
		openFile:    workers.Hashes.OpenNamed,
		diskGate:    workers.Disks, measureSpace: diskspace.Measure,
	}
	if agent.diskGate == nil {
		agent.diskGate = diskwatch.NewGate(clockSource)
	}
	agent.statusEvery.Store(int64(nodeproto.StartingStatusEverySeconds))
	agent.progressEverySeconds.Store(int64(nodeproto.StartingProgressEverySeconds))
	return agent
}

// takeTuning takes how the core's settings say the node behaves (nodeproto.Tuning).
func (agent *Agent) takeTuning(ctx context.Context, tuning nodeproto.Tuning) {
	agent.setStatusEvery(ctx, tuning.StatusEverySeconds)
	if tuning.ProgressEverySeconds > 0 {
		agent.progressEverySeconds.Store(int64(tuning.ProgressEverySeconds))
	}
	agent.setLogLevel(ctx, tuning.LogLevel)
}

// setLogLevel writes the log at the level the core names, when it names one other than the last;
// empty, from a core that says none, keeps the last.
func (agent *Agent) setLogLevel(ctx context.Context, name string) {
	if name == "" || agent.workers.SetLogLevel == nil {
		return
	}
	if last := agent.logLevel.Swap(&name); last != nil && *last == name {
		return
	}
	agent.workers.SetLogLevel(ctx, name)
}

// progressEvery is how often, at most, a running read-through tells the core how far it is.
func (agent *Agent) progressEvery() time.Duration {
	return time.Duration(agent.progressEverySeconds.Load()) * time.Second
}

// setStatusEvery posts the status every seconds from now, when the core says a cadence other than the
// last; zero, from a core that says none, keeps the last.
func (agent *Agent) setStatusEvery(ctx context.Context, seconds int) {
	if seconds <= 0 || agent.statusEvery.Swap(int64(seconds)) == int64(seconds) {
		return
	}
	agent.logger.InfoContext(ctx, "posting the status at the core's cadence",
		slogx.EventKey, "statusCadenceSet", "everySeconds", seconds)
	if agent.workers.SetStatusEvery != nil {
		agent.workers.SetStatusEvery(time.Duration(seconds) * time.Second)
	}
}

// CardNamedError ends the node's start: the core names a card for VAAPI other than the one this start
// chose its encoder by, and the node starts again to choose by it (D599 §2).
type CardNamedError struct {
	// Card is the card the core names, empty for Automatic.
	Card string
}

func (named CardNamedError) Error() string {
	return fmt.Sprintf("the core names card %q for VAAPI; the node starts again to choose by it", named.Card)
}

// cardNamedOtherThan is CardNamedError when the core names a card other than chosenBy, the card this
// start chose its encoder by, and nil when it names the same.
func cardNamedOtherThan(named, chosenBy string) error {
	if named == chosenBy {
		return nil
	}
	return CardNamedError{Card: named}
}

// Run keeps a session with the core until ctx ends or the core names another card (CardNamedError),
// which it returns. Each tick sends a status record, and after a failed session the next tick
// starts another. A core gone for a while is said as a lasting failure (slogx.Failing): as it begins,
// at most once a minute while it lasts, and, at the hello that ends it, how long it lasted; every
// tick's failed hello said a line before (the logging audit of 2026-12-01, B6). Once ctx ends it
// returns only after the work it ran has: nothing the node started outlives it.
func (agent *Agent) Run(ctx context.Context, tick <-chan time.Time) error {
	for {
		err := agent.session(ctx, tick)
		if ctx.Err() != nil {
			agent.work.endRuns()
			return nil //nolint:nilerr // a session always fails when the node is told to stop
		}
		if named := (CardNamedError{}); errors.As(err, &named) {
			return named
		}
		if errors.Is(err, errHelloChanged) {
			continue
		}
		if isSaid, attributes := agent.coreFailing.Fail(agent.clock.Now()); isSaid {
			agent.logger.WarnContext(ctx, "lost the core; saying hello again at the next tick",
				append(attributes, "err", err, slogx.EventKey, "coreLost")...)
		}
		select {
		case <-ctx.Done():
			agent.work.endRuns()
			return nil
		case <-tick:
		}
	}
}

// session is one hello and everything until something fails. The work it is given runs on ctx,
// the node's own lifetime, not the session's: a session that ends, the core gone or restarting,
// stops no run of chunks, extraction, measurement or re-encode (D233 §2), and each posts its result when
// a core takes it.
func (agent *Agent) session(ctx context.Context, tick <-chan time.Time) error {
	nodeCtx := ctx
	hello := agent.helloNow(ctx)
	reply, err := agent.sayHello(ctx, hello)
	if err != nil {
		return err
	}
	_, failed := agent.coreFailing.Succeed(agent.clock.Now())
	agent.logger.InfoContext(ctx, "said hello to the core",
		append(failed, slogx.EventKey, "helloSaid", "nodeId", reply.NodeID)...)
	chosenBy := hello.Hardware.NamedCard
	if named := cardNamedOtherThan(reply.NamedCard, chosenBy); named != nil {
		return named
	}
	agent.evictUnfinished(ctx)
	agent.work.setReaderLimits(reply.DeviceReaderLimits)
	agent.takeTuning(ctx, reply.Tuning)
	agent.workers.Folders.Take(reply.Folders)
	agent.watchFolders(reply.WatchFolders)
	agent.ended.saidHello()
	if agent.workers.SpeedTrials != nil {
		agent.workers.SpeedTrials.Start(nodeCtx)
	}
	ctx, cancel := context.WithCancelCause(ctx)
	defer cancel(nil)
	// A session's task that panics ends the session, which the node then says hello for again: its
	// tasks share the session's state (the commands held, the changes owed), which a task stopped part
	// way may have left half written, and a new session builds it again.
	var sessionTasks guard.Group
	task := func(name string, work func()) {
		sessionTasks.Go(ctx, agent.logger, name, func() {
			if guard.Run(ctx, agent.logger, name, work) {
				cancel(errSessionTaskPanicked)
			}
		})
	}
	task("nodePollCommands", func() { cancel(agent.pollCommands(ctx, nodeCtx, reply.NodeID, chosenBy)) })
	if agent.workers.Watcher != nil {
		task("nodePostChanges", func() { agent.postChanges(ctx, reply.NodeID) })
	}
	task("nodeSessionTick", func() {
		for {
			select {
			case <-ctx.Done():
				return
			case <-agent.helloAgain:
				cancel(errHelloChanged)
				return
			case <-tick:
				agent.work.stallStillReads(agent.readStallWindow())
				if err := agent.postStatus(ctx, reply.NodeID); err != nil {
					cancel(err)
					return
				}
				agent.sayHeld(ctx, reply.NodeID)
			}
		}
	})
	sessionTasks.Wait()
	return context.Cause(ctx)
}

// readStallWindow is how long the node's own reading may go without moving (Workers.ReadStallWindow).
func (agent *Agent) readStallWindow() time.Duration {
	if agent.workers.ReadStallWindow > 0 {
		return agent.workers.ReadStallWindow
	}
	return defaultReadStallWindow
}

// helloNow is the node's hello with the devices its roots are on, now: a disk may have come or gone
// since the last; and with the hardware TakeHardware last gave.
func (agent *Agent) helloNow(ctx context.Context) nodeproto.Hello {
	select {
	case <-agent.helloAgain: // this hello says the change
	default:
	}
	agent.mutex.Lock()
	hello := agent.hello
	agent.mutex.Unlock()
	if agent.workers.FindDevices != nil {
		devices, err := agent.workers.FindDevices()
		if err != nil {
			// The core counts every root as one reader's device until the next hello says more.
			agent.logger.WarnContext(ctx, "could not find the devices the roots are on",
				slogx.EventKey, "rootDevicesUnfound", "err", err)
		}
		hello.Devices = devices
		agent.mutex.Lock()
		agent.devices = devices
		agent.mutex.Unlock()
	}
	return hello
}

// evictUnfinished evicts the makings in the prepared directory that never finished, and anything
// else in it that is not a store of chunks, as a whole-film prepare left (D238 §2, D344 §1).
func (agent *Agent) evictUnfinished(ctx context.Context) {
	if agent.workers.PreparedShelf == nil {
		return
	}
	evicted, err := agent.workers.PreparedShelf.EvictUnfinished()
	if err != nil {
		agent.logger.WarnContext(ctx, "could not evict the makings that never finished",
			slogx.EventKey, "unfinishedMakingsEvictFailed", "err", err)
	}
	if len(evicted) > 0 {
		agent.logger.InfoContext(ctx, "evicted the makings that never finished",
			slogx.EventKey, "unfinishedMakingsEvicted", "runDirs", evicted)
	}
}

// sayHello says the hello, with the pairing code the node has, and keeps the secret the core's reply
// traded it for (D894 §1).
func (agent *Agent) sayHello(ctx context.Context, hello nodeproto.Hello) (nodeproto.HelloReply, error) {
	hello.PairingCode = agent.credentials.pairingCode()
	return trading(ctx, agent, nodeproto.PathHello, hello, func(reply nodeproto.HelloReply) string {
		return reply.Secret
	})
}

// trading posts a message that carries the node's pairing code, a hello or a locked report, to path,
// and keeps the secret its reply, secretOf, traded the code for (D894 §1).
func trading[Reply any](
	ctx context.Context, agent *Agent, path string, message any, secretOf func(Reply) string,
) (Reply, error) {
	var reply Reply
	encoded, err := json.Marshal(message)
	if err != nil {
		return reply, fmt.Errorf("encode the post to %s: %w", path, err)
	}
	err = agent.exchange(ctx, http.MethodPost, path, 0, bytes.NewReader(encoded), &reply)
	if err == nil {
		agent.keepSecret(ctx, secretOf(reply))
	}
	return reply, err
}

// keepSecret keeps the secret a reply traded the node's pairing code for; one it cannot write to its
// state directory it carries until it starts again, when its next hello trades a code again.
func (agent *Agent) keepSecret(ctx context.Context, secret string) {
	if secret == "" {
		return
	}
	if err := agent.credentials.keep(secret); err != nil {
		agent.logger.ErrorContext(ctx, "could not keep the secret the core enrolled this node with; it is "+
			"carried until the node starts again",
			slogx.EventKey, "nodeSecretUnkept", "err", err)
		return
	}
	agent.logger.InfoContext(ctx, "the core enrolled this node: it keeps its secret",
		slogx.EventKey, "nodeSecretKept")
}

// takeAnswersSettings takes what a poll's answer says of the core's settings and players beside its
// commands: each device's readers (D240 §5), its tuning, and how strongly each chunk
// store is kept (D309 §8), and the library folders it watches. One it does not say leaves the last.
func (agent *Agent) takeAnswersSettings(ctx context.Context, answer nodeproto.Commands) {
	agent.takeTuning(ctx, answer.Tuning)
	agent.workers.Folders.Take(answer.Folders)
	agent.watchFolders(answer.WatchFolders)
	if answer.DeviceReaderLimits != nil {
		agent.work.setReaderLimits(answer.DeviceReaderLimits)
	}
	if answer.StoreTiers == nil || agent.workers.PreparedShelf == nil {
		return
	}
	agent.workers.PreparedShelf.SetStoreTiers(answer.StoreTiers)
	if maps.Equal(answer.StoreTiers, agent.storeTiers) {
		return
	}
	// Which stores the core's players want kept, and how strongly, as it changes: what eviction will
	// take first is in the log before it takes it.
	byTier := map[nodeproto.KeepTier]int{}
	for _, tier := range answer.StoreTiers {
		byTier[tier]++
	}
	agent.logger.InfoContext(ctx, "kept the chunk stores by the core's players",
		slogx.EventKey, "chunkStoresKept",
		"inUse", byTier[nodeproto.KeepInUse],
		"likely", byTier[nodeproto.KeepLikely], "maybe", byTier[nodeproto.KeepMaybe])
	agent.storeTiers = answer.StoreTiers
}

// watchFolders has the watcher watch the library folders the core named, and no others; nil, said by
// none, leaves its last (nodeproto.HelloReply.WatchFolders).
func (agent *Agent) watchFolders(folders []string) {
	if folders == nil || agent.workers.Watcher == nil {
		return
	}
	agent.workers.Watcher.Watch(folders)
}

// rootID is the core's id of the folder at path, which the agent's lines at INFO and above name it by,
// its path said beside it at DEBUG (folderid; go.md §10).
func (agent *Agent) rootID(ctx context.Context, path string) int64 {
	return agent.workers.Folders.Said(ctx, agent.logger, path)
}

// pollCommands long-polls for commands. Work is held by the node; a cancel or a reprioritize is
// carried out as it arrives.
func (agent *Agent) pollCommands(ctx, nodeCtx context.Context, nodeID int64, chosenBy string) error {
	var lastTakenCommandSeq int64
	agent.takenCommandSeq.Store(0)
	// heldGeneration is the configuration the agent took last from an answer in this session, which
	// the core leaves out of an answer while it is unchanged (D891 §2); a session begins holding none.
	heldGeneration := ""
	for {
		var answer nodeproto.Commands
		query := url.Values{nodeproto.QueryAfterCommandSeq: {strconv.FormatInt(lastTakenCommandSeq, 10)}}
		if heldGeneration != "" {
			query.Set(nodeproto.QueryConfigGeneration, heldGeneration)
		}
		path := nodeproto.PathCommands + "?" + query.Encode()
		if err := agent.exchange(ctx, http.MethodGet, path, nodeID, http.NoBody, &answer); err != nil {
			return err
		}
		if answer.ConfigGeneration == "" || answer.ConfigGeneration != heldGeneration {
			if err := cardNamedOtherThan(answer.NamedCard, chosenBy); err != nil {
				return err
			}
			agent.takeAnswersSettings(ctx, answer)
			heldGeneration = answer.ConfigGeneration
		}
		for _, command := range answer.Commands {
			if !agent.takeOrder(ctx, nodeCtx, command) {
				agent.holdCommand(ctx, nodeCtx, nodeID, command)
			}
			lastTakenCommandSeq = command.CommandSeq
			agent.takenCommandSeq.Store(lastTakenCommandSeq)
		}
	}
}

// takeOrder carries out a command that orders the work the node holds, a cancel, a reprioritize or a
// hold-back, whose end comes on nodeCtx, the node's lifetime, and reports whether it was one.
func (agent *Agent) takeOrder(ctx, nodeCtx context.Context, command nodeproto.Command) bool {
	if command.Type == nodeproto.CommandHoldBack {
		if command.HoldBack != nil {
			agent.work.holdBack(nodeCtx, time.Duration(command.HoldBack.ForMs)*time.Millisecond,
				command.HoldBack.BelowPriority)
		}
		return true
	}
	if command.Type == nodeproto.CommandCancel {
		if !agent.work.cancel(command.AttemptToken) {
			// The core may queue a job's work after its cancel, when it bumps the job while recording
			// it assigned: the work, once it comes, is not run (staging, 2026-10-16).
			agent.ended.cancelledUnheld(command.AttemptToken, agent.clock.Now(), agent.workers.EndedWorkKept)
			agent.logger.InfoContext(ctx, "a cancel came for an attempt this node does not hold",
				slogx.EventKey, "cancelForUnheldAttempt", "jobId",
				command.JobID, "attemptToken", command.AttemptToken)
		}
		return true
	}
	if command.Type == nodeproto.CommandReprioritize {
		agent.work.reprioritize(command.AttemptToken, command.Priority, command.IsPlayDriven, command.TakesRoomOf)
		return true
	}
	return false
}

// holdCommand holds a command's work until a slot of its kind is free (workList), on nodeCtx, the
// node's lifetime: a session that ends, the core gone or restarting, stops no work (D233 §2), and
// each posts its result when a core takes it. A command the node cannot read is refused.
func (agent *Agent) holdCommand(ctx, nodeCtx context.Context, nodeID int64, command nodeproto.Command) {
	held := attemptOf(command)
	work, isKnown := agent.workFor(nodeCtx, nodeID, held, command)
	if !isKnown || held.token == "" {
		agent.refuseUnknown(ctx, nodeID, command)
		return
	}
	work.attempt, work.priority, work.isPlayDriven, work.slot = held, command.Priority, command.IsPlayDriven,
		command.Slot()
	work.takesRoomOf = command.TakesRoomOf
	work.crashed = func(why string) {
		agent.logger.ErrorContext(ctx, "the node's own code failed running a job; the job ends and the node goes on",
			slogx.EventKey, "jobCodeFailed",
			"jobId", held.jobID, "attemptToken", held.token, "why", why)
		agent.postResult(nodeCtx, nodeID, "a job that crashed", held.named(nodeproto.Result{Crashed: why}))
	}
	if file, isMedia := command.MediaFile(); isMedia {
		work.device = agent.deviceOf(filepath.Join(file.RootPath, string(file.Path)))
	}
	if agent.ended.wasCancelled(held.token) {
		agent.logger.InfoContext(ctx, "the work of an attempt cancelled before it came is not run",
			slogx.EventKey, "cancelledAttemptNotRun",
			"jobId", held.jobID, "attemptToken", held.token)
		return
	}
	if agent.ended.hasEnded(held.token) {
		agent.logger.InfoContext(ctx, "the core sent again an attempt that ended here; it is not run again",
			slogx.EventKey, "endedAttemptResent",
			"jobId", held.jobID, "attemptToken", held.token)
		return
	}
	isHeld, isWaiting := agent.work.hold(nodeCtx, work)
	if !isHeld {
		agent.logger.InfoContext(ctx, "the core sent again an attempt this node holds",
			slogx.EventKey, "heldAttemptResent", "jobId", held.jobID,
			"attemptToken", held.token)
		return
	}
	if isWaiting {
		waiting := held.progress(nodeproto.ProgressWaiting)
		guard.Go(nodeCtx, agent.logger, "nodeSayWaiting", func() { agent.sayProgress(nodeCtx, nodeID, waiting) })
	}
}

// deviceOf is the key of the device an absolute path is on, as the last hello found them, or ""
// when it is on none of them.
func (agent *Agent) deviceOf(path string) string {
	agent.mutex.Lock()
	defer agent.mutex.Unlock()
	return agent.devices.KeyOf(path)
}

// workFor is the work a command asks for, and false for one this node cannot read: unknown, or
// without its payload. One without an attempt token is refused too, by holdCommand.
func (agent *Agent) workFor(
	nodeCtx context.Context, nodeID int64, held attempt, command nodeproto.Command,
) (heldWork, bool) {
	switch {
	case command.Type == nodeproto.CommandExtractSubtitle && command.ExtractSubtitle != nil:
		return agent.subtitleWork(nodeCtx, nodeID, held, *command.ExtractSubtitle), true
	case command.Type == nodeproto.CommandReadThrough && command.ReadThrough != nil:
		return agent.readThroughWork(nodeCtx, nodeID, held, *command.ReadThrough), true
	case command.Type == nodeproto.CommandMakeChunks && command.MakeChunks != nil:
		return agent.chunksWork(nodeCtx, nodeID, held, *command.MakeChunks), true
	case command.Type == nodeproto.CommandEncodeArtwork && command.EncodeArtwork != nil:
		return agent.artworkWork(nodeCtx, nodeID, held, *command.EncodeArtwork), true
	case command.Type == nodeproto.CommandList && command.List != nil:
		return agent.listWork(nodeCtx, nodeID, held, *command.List), true
	case command.Type == nodeproto.CommandExamine && command.Examine != nil:
		return agent.examineWork(nodeCtx, nodeID, held, *command.Examine), true
	}
	return agent.fileWorkFor(nodeCtx, nodeID, held, command)
}

// fileWorkFor is workFor for the work that reads a file whole or makes one: a whole-file hash, the
// system videos, a season's repeats and a video's trickplay.
func (agent *Agent) fileWorkFor(
	nodeCtx context.Context, nodeID int64, held attempt, command nodeproto.Command,
) (heldWork, bool) {
	if command.Type == nodeproto.CommandReadProbe && command.ReadProbe != nil {
		return agent.readProbeWork(nodeCtx, nodeID, held, *command.ReadProbe), true
	}
	switch {
	case command.Type == nodeproto.CommandHashWhole && command.HashWhole != nil:
		return agent.hashWholeWork(nodeCtx, nodeID, held, *command.HashWhole), true
	case command.Type == nodeproto.CommandMakeSystemVideos && command.MakeSystemVideos != nil:
		return agent.systemVideosWork(nodeCtx, nodeID, held, *command.MakeSystemVideos), true
	case command.Type == nodeproto.CommandFindRepeats && command.FindRepeats != nil:
		return agent.findRepeatsWork(nodeCtx, nodeID, held, *command.FindRepeats), true
	case command.Type == nodeproto.CommandMakeTrickplay && command.MakeTrickplay != nil:
		return agent.trickplayWork(nodeCtx, nodeID, held, *command.MakeTrickplay), true
	case command.Type == nodeproto.CommandSampleFields && command.SampleFields != nil:
		return agent.sampleFieldsWork(nodeCtx, nodeID, held, *command.SampleFields), true
	}
	return heldWork{}, false
}

// refuseUnknown answers a command this node does not know, or whose payload or attempt token is
// missing, from a core of another build: the job it is for is refused, so the core sees the node needs updating rather
// than waiting on silence (D233 §9). A command for no job is logged.
func (agent *Agent) refuseUnknown(ctx context.Context, nodeID int64, command nodeproto.Command) {
	agent.logger.WarnContext(ctx, "refused a command this node does not know",
		slogx.EventKey, "unknownCommandRefused", "commandType", command.Type,
		"jobId", command.JobID)
	if command.JobID == 0 {
		return
	}
	refusal := fmt.Sprintf("this node cannot read the command %q, unknown or without its payload; "+
		"it speaks node protocol %d", command.Type, nodeproto.ProtocolVersion)
	refused := attemptOf(command).named(nodeproto.Result{Refusal: refusal})
	agent.postResult(ctx, nodeID, "a refusal", refused)
}
