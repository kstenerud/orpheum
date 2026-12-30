// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"cmp"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/node/agent"
	"github.com/kstenerud/orpheum/internal/node/artwork"
	"github.com/kstenerud/orpheum/internal/node/byteserver"
	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/diskwatch"
	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/fingerprint"
	"github.com/kstenerud/orpheum/internal/node/folderid"
	"github.com/kstenerud/orpheum/internal/node/hardware"
	"github.com/kstenerud/orpheum/internal/node/namedfile"
	"github.com/kstenerud/orpheum/internal/node/probe"
	"github.com/kstenerud/orpheum/internal/node/readthrough"
	"github.com/kstenerud/orpheum/internal/node/scan"
	"github.com/kstenerud/orpheum/internal/node/subtitle"
	"github.com/kstenerud/orpheum/internal/node/systemvideo"
	"github.com/kstenerud/orpheum/internal/node/trickplay"
	"github.com/kstenerud/orpheum/internal/node/watch"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/host"
	"github.com/kstenerud/orpheum/internal/platform/randbytes"
	"github.com/kstenerud/orpheum/internal/platform/readonly"
	"github.com/kstenerud/orpheum/internal/platform/selfuse"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/platform/unixsocket"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// coreSocketName is the core's socket's name in its instance's run directory (cut-a §2, D242 §7).
const coreSocketName = "core.sock"

// nodeSocketName is the node's byte socket's name in its instance's run directory, from which the
// core reads media bytes (cut-a §4, D193 §1); the node's hello says where it is (D242 §7).
const nodeSocketName = "node.sock"

// eventNodeStarting is slogx.EventKey's value for the node's start line, which says what runs
// (processStarted).
const eventNodeStarting = "nodeStarting"

// commandNode runs a media node: the child `run` starts, or a node on its own.
func commandNode(ctx context.Context, call invocation) int {
	config, configReport, err := call.loadConfigFromFlags("node", kindNode, nil)
	if err != nil {
		return call.fail(err)
	}
	opened, err := call.leveledLogger(config)
	if err != nil {
		return call.fail(err)
	}
	logger := opened.logger
	defer opened.closeLog() //nolint:errcheck // nothing is logged after it
	for _, note := range configReport.Notes() {
		logger.WarnContext(ctx, "the config file needs attention; doctor lists it too",
			slogx.EventKey, "configNeedsAttention", "note", note)
	}
	if err = runNode(ctx, config, opened); err != nil {
		logger.ErrorContext(ctx, "the node stopped", slogx.EventKey, "nodeStopped", "err", err)
		return exitFailure
	}
	return exitSuccess
}

// runNode opens the media roots, builds the scanner and runs the node's loop until ctx ends, writing
// log: its byte socket answers with the lines it kept (D524 §3), and its level follows the core's
// (D525 §1).
func runNode(ctx context.Context, config Config, log processLog) error {
	return runNodeWith(ctx, config, log, nodeSeams{})
}

// nodeSeams are where a test reaches into the node; the zero value is the node as it runs.
type nodeSeams struct {
	// wrapScanner wraps the scanner: the M2 acceptance test records a real scan through it and
	// replays one against a media root no process may read (plan-deviations P9).
	wrapScanner func(agent.Scanner) agent.Scanner
	// mechanismStates stands in for confine.MechanismStates, so a test can see what a machine without a mechanism does.
	mechanismStates func() []confine.State
	// isUnconfined runs the tools as they are, not through the shim: a test's fake FFmpeg is a
	// shell script that records each run in its own directory, which no confined run may do.
	isUnconfined bool
	// readStallWindow, when set, stands in for the node's read window, minutes long, so a test can see
	// a reading that stops moving answered as stalled.
	readStallWindow time.Duration
	// statusEvery, when set, is how often the node posts its status whatever the core says: a node
	// started beside its core says its first hello before the core's socket is up, and says it again a
	// tick later, 1 s and not 10 in a test (the test audit, 2026-10-08).
	statusEvery time.Duration
	// gpus, when set, stands in for hardware.GPUs, so a test can see a machine with several cards.
	gpus func() []nodeproto.GPU
	// encoderClock, when set, stands in for the clock two or more working GPU candidates are measured
	// by (D663 §4): on a fake FFmpeg every candidate is as fast, and a clock that stands still ties
	// them, so the order decides, where the system's would choose by the runs' jitter.
	encoderClock clock.Clock
}

// checkConfinement is what the machine can confine FFmpeg with (D112): each mechanism missing is
// logged with its remedy. It is locked, waiting for an admin's leave before it reads media or runs
// FFmpeg (D450 §1), when the config requires every mechanism and one is missing, or when it takes
// what is available and a mechanism the kernel has cannot be put in force: a kernel that lacks one is
// old hardware, which runs without it (D454 §3).
func checkConfinement(
	ctx context.Context, config Config, logger *slog.Logger, seams nodeSeams,
) (confinement []confine.State, isLocked bool) {
	probeConfinement := confine.MechanismStates
	if seams.mechanismStates != nil {
		probeConfinement = seams.mechanismStates
	}
	confinement = probeConfinement()
	if confine.IsConfined(confinement) {
		return confinement, false
	}
	isFailed := false
	for _, state := range confinement {
		if state.IsInForce {
			continue
		}
		if state.IsMissingFromKernel() {
			logger.InfoContext(ctx, "FFmpeg runs without a confinement mechanism this machine's kernel lacks",
				slogx.EventKey, "ffmpegConfinementMissingInKernel",
				"mechanism", state.Mechanism, "reason", state.Reason, "remedy", state.Remedy)
			continue
		}
		isFailed = true
		logger.WarnContext(ctx, "FFmpeg runs without a confinement mechanism",
			slogx.EventKey, "ffmpegConfinementMissing", "mechanism", state.Mechanism,
			"reason", state.Reason, "remedy", state.Remedy)
	}
	switch config.Node.ConfinementPolicy {
	case policyRequire:
		return confinement, true
	case policyAvailable:
		return confinement, isFailed
	default:
		return confinement, false
	}
}

// waitWhileLocked holds a node whose confinement is incomplete as its policy forbids, reporting what it
// lacks each tick until an admin lets it run unconfined; false when it is stopped first (D450 §1).
func waitWhileLocked(
	ctx context.Context, config Config, credentials *agent.Credentials, confinement []confine.State,
	tick <-chan time.Time, logger *slog.Logger,
) bool {
	logger.ErrorContext(ctx, "node.confinement_policy forbids running without a mechanism that is not in "+
		"force: this node reads no media and runs no FFmpeg until an admin lets it run without it on "+
		"This machine; fix what is missing to run confined (D112, D450 §1, D454 §3)",
		slogx.EventKey, "nodeLocked", "policy", config.Node.ConfinementPolicy)
	report := nodeproto.LockedReport{
		Name: config.Node.Name, Build: thisBuild(), Confinement: confinementReport(confinement),
	}
	return agent.WaitForLeave(ctx, config.Node.CoreSocket, credentials, report, tick, logger)
}

// openCredentials opens what the node proves itself to its core by (D894 §1): the secret its
// persistent directory keeps, and the pairing code it trades for one until it has it, node.pairing_code
// or else the core's local code beside the core's socket. The returned func closes the directory.
func openCredentials(config Config) (*agent.Credentials, func(), error) {
	stateDir, err := os.OpenRoot(config.Instance.PersistentDir) //nolint:forbidigo // the node's state, no media root
	if err != nil {
		return nil, nil, fmt.Errorf("open the node's persistent directory for its secret: %w", err)
	}
	credentials, err := agent.OpenCredentials(stateDir, config.Node.PairingCode, config.Node.CoreSocket)
	if err != nil {
		_ = stateDir.Close() //nolint:errcheck // the read's error is the one to report
		return nil, nil, err
	}
	return credentials, func() { _ = stateDir.Close() }, nil //nolint:errcheck // nothing was written unsynced
}

// shimPathFor is the shim every FFmpeg run is started through: this binary, re-executed to confine it
// (cut-a §7), or none for a test's unconfined runs.
func shimPathFor(seams nodeSeams) (string, error) {
	if seams.isUnconfined {
		return "", nil
	}
	shimPath, err := os.Executable()
	if err != nil {
		return "", fmt.Errorf("find orpheum's own path for the shim: %w", err)
	}
	return shimPath, nil
}

// runNodeWith is runNode with a test's seams. The node chooses its encoder once a start, by the card
// an admin named (D599 §2): when the core names another, the node starts again, in this process,
// choosing by it, as a restart would, and the work it held is the core's to send again (D238 §3). It
// says what runs as it starts, and why it stops as it ends.
func runNodeWith(ctx context.Context, config Config, log processLog, seams nodeSeams) error {
	log.logger.InfoContext(ctx, "the node is starting",
		append([]any{slogx.EventKey, eventNodeStarting}, processStarted(config, log.level)...)...)
	stopped := keepRunRecord(ctx, config.Instance, kindNode, log.logger)
	defer stopped()
	namedCard := ""
	for {
		err := runNodeStart(ctx, config, log, seams, namedCard)
		var named agent.CardNamedError
		if !errors.As(err, &named) {
			if err == nil && ctx.Err() != nil {
				log.logger.InfoContext(ctx, "the node is stopping", slogx.EventKey, "nodeStopping", "why",
					whyStopped(ctx))
			}
			return err
		}
		log.logger.InfoContext(ctx, "the core named another card for VAAPI; the node starts again to choose by it",
			slogx.EventKey, "cardNamed", "namedCard", named.Card, "lastNamedCard", namedCard)
		namedCard = named.Card
	}
}

// closeRoots closes the node's media roots as a start ends.
func closeRoots(ctx context.Context, roots []*confine.MediaRoot, logger *slog.Logger) {
	for _, root := range roots {
		if closeErr := root.Close(); closeErr != nil {
			logger.WarnContext(ctx, "could not close a media root", slogx.EventKey, "mediaRootCloseFailed", "err",
				closeErr)
		}
	}
}

// runNodeStart is one start of the node, choosing its encoder by namedCard, until ctx ends or the
// core names another card (agent.CardNamedError). Its work runs on a context of its own, which its end
// ends.
func runNodeStart(ctx context.Context, config Config, log processLog, seams nodeSeams, namedCard string) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	logger := log.logger
	ticker, setStatusEvery := statusTicker(seams)
	defer ticker.Stop()
	credentials, closeCredentials, err := openCredentials(config)
	if err != nil {
		return err
	}
	defer closeCredentials()
	confinement, isLocked := checkConfinement(ctx, config, logger, seams)
	if isLocked && !waitWhileLocked(ctx, config, credentials, confinement, ticker.C, logger) {
		return nil
	}
	opened := openNodeRoots(ctx, config, logger)
	defer closeRoots(ctx, opened.roots, logger)
	shimPath, err := shimPathFor(seams)
	if err != nil {
		return err
	}
	runner, err := execx.NewConfinedRunner(config.Node.FFmpegDir, shimPath)
	if err != nil {
		return err
	}
	settings := seams.encoderSettings(config.Instance, namedCard)
	detected := detectCapabilities(ctx, runner, confinement, seams.foundGPUs(), settings, logger)
	hello, err := describeNode(ctx, config, runner, detected, isLocked, opened.unopened)
	if err != nil {
		return err
	}
	scanner := newScanner(config, opened.roots, runner, hello, opened.disks)
	directory, shutDirectory := openPreparedOrServeAsIs(ctx, config, runner, detected.encoderChoice.Chosen, hello,
		logger)
	defer shutDirectory()
	heldResults, hashes := agent.NewHeldResults(), namedfile.NewHashes()
	// One index of the core's folder ids: the agent takes them, and its lines, the watcher's and the
	// byte socket's name a folder by them (proposals-2026-12-02 E1).
	folders := folderid.New()
	// An image's probe and each of its encodes are one FFmpeg run over one untrusted input each,
	// bounded as a file's probe is.
	deriver := artwork.NewDeriver(runner, time.Duration(config.Node.ProbeTimeoutSeconds)*time.Second)
	stopBytes, byteSocketPath, err := serveBytes(ctx, config, opened, directory, byteSocketShares{
		heldResults: heldResults, hashes: hashes, recent: log.recent, folders: folders,
	}, logger)
	if err != nil {
		return err
	}
	defer stopBytes()
	hello.ByteSocketPath = byteSocketPath
	slowest := hello.Capacity.SlowestReadBytesPerSecond
	workers := agent.Workers{
		Credentials: credentials, Scanner: seams.scannerOf(scanner), Artworker: deriver, StillTaker: deriver,
		Subtitler: subtitle.NewExtractor(runner, slowest), ThroughReader: readthrough.NewReader(runner, slowest),
		SoundFingerprinter: fingerprint.NewFingerprinter(runner), Trickplayer: trickplay.NewMaker(runner, slowest),
		HeldResults: heldResults, Hashes: hashes, Stuck: stuckOf(runner), SetStatusEvery: setStatusEvery,
		Disks: opened.disks, Films: runner, ReadSelfUse: selfuse.Read,
		SystemVideoMaker: systemVideoMaker(runner, opened.systemFolder), SetLogLevel: nodeLogLevelSetter(log),
		Folders: folders,
	}
	withProbingAndPacing(&workers, config, runner, seams)
	withPreparedDirectory(&workers, directory)
	workers.FindDevices = devicesOf(ctx, opened.roots, workers.PreparedDirectory, opened.disks)
	watcher, stopWatching := startWatching(ctx, config, opened.roots, workers.FindDevices, folders, logger)
	defer stopWatching()
	workers.Watcher = watcher
	return runAgent(ctx, &choiceRetaker{
		config: config, runner: runner, hello: hello, detected: detected, directory: directory, logger: logger,
	}, opened.roots, workers, settings, ticker.C)
}

// withProbingAndPacing gives workers the prober, bounded by node.probe_timeout_seconds, and how long
// ended work is kept and a read may stall.
func withProbingAndPacing(workers *agent.Workers, config Config, runner *execx.Runner, seams nodeSeams) {
	prober := probe.NewProber(runner, time.Duration(config.Node.ProbeTimeoutSeconds)*time.Second)
	workers.FieldSampler, workers.ProbeReader = prober, prober
	workers.EndedWorkKept, workers.ReadStallWindow = workPacing(config)
	workers.ReadStallWindow = cmp.Or(seams.readStallWindow, workers.ReadStallWindow)
}

// openPreparedOrServeAsIs opens the node's prepared directory, within its budget, and the func that
// shuts it. A node that cannot use its prepared directory still scans and serves files as they are; it
// says why it makes no chunks, and each run it is asked for is refused with that reason.
func openPreparedOrServeAsIs(
	ctx context.Context, config Config, runner *execx.Runner, encoder encode.Encoding, hello nodeproto.Hello,
	logger *slog.Logger,
) (preparedDirectory, func()) {
	directory, err := openPreparedDirectory(config, runner, encoder, hello, logger)
	if err != nil {
		logger.ErrorContext(ctx, "this node cannot make chunks; it serves files as they are",
			slogx.EventKey, "chunkMakingUnavailable", "err", err)
		return directory, func() {}
	}
	if _, evictErr := directory.shelf.Evict(ctx); evictErr != nil {
		logger.WarnContext(ctx, "could not bring the prepared directory within its budget",
			slogx.EventKey, "preparedBudgetEvictFailed", "err", evictErr)
	}
	return directory, directory.shut
}

// runAgent runs the node's agent with workers over roots until ctx ends, trying meanwhile, where its
// start found one, a trial its card refused an encode session again, its answer taken by retaker (D668).
func runAgent(
	ctx context.Context, retaker *choiceRetaker, roots []*confine.MediaRoot, workers agent.Workers,
	settings encoderSettings, ticks <-chan time.Time,
) error {
	retaker.node = agent.New(retaker.config.Node.CoreSocket, retaker.hello, roots, workers, clock.System{},
		retaker.logger)
	stopTrying := startTryingRefusedAgain(ctx, retaker, settings)
	defer stopTrying()
	return retaker.node.Run(ctx, ticks)
}

// scannerOf is the node's scanner: scanner, wrapped where the seams wrap it.
func (seams nodeSeams) scannerOf(scanner agent.Scanner) agent.Scanner {
	if seams.wrapScanner != nil {
		return seams.wrapScanner(scanner)
	}
	return scanner
}

// statusTicker is the tick the node posts its status on, with what sets its cadence when the core
// says one: the starting cadence until then, or the seam's whatever the core says.
func statusTicker(seams nodeSeams) (*time.Ticker, func(time.Duration)) {
	if seams.statusEvery > 0 {
		return time.NewTicker(seams.statusEvery), nil
	}
	ticker := time.NewTicker(nodeproto.StartingStatusEverySeconds * time.Second)
	return ticker, ticker.Reset
}

// withPreparedDirectory has workers make chunks in directory, when it opened.
func withPreparedDirectory(workers *agent.Workers, directory preparedDirectory) {
	if directory.root == nil {
		return
	}
	workers.ChunkMaker, workers.PreparedShelf = directory.chunkMaker, directory.shelf
	workers.PreparedDirectory = directory.root.Path()
	if directory.speedTrials != nil {
		workers.SpeedTrials = directory.speedTrials
	}
}

// startWatching starts the watcher of the library folders inside the node's roots that the core names
// (D272 §9, D359), and returns it with what stops it and waits for it to end.
func startWatching(
	ctx context.Context, config Config, roots []*confine.MediaRoot,
	findDevices func() ([]nodeproto.Device, error), folders *folderid.Index, logger *slog.Logger,
) (*watch.Watcher, func()) {
	watcher := watch.New(roots, watch.Options{
		Quiet:                 time.Duration(config.Node.WatchQuietSeconds) * time.Second,
		IsOnNetworkFilesystem: onNetworkFilesystem(ctx, findDevices, logger),
		Folders:               folders,
	}, clock.System{}, logger)
	var watching guard.Group
	watchCtx, stop := context.WithCancel(ctx)
	watching.Loop(watchCtx, logger, clock.System{}, "folderWatch", watcher.Run)
	return watcher, func() {
		stop()
		watching.Wait()
	}
}

// onNetworkFilesystem says whether a folder is on a network filesystem, which the watcher does not
// watch (D27): it would hear nothing of what another machine changes there.
func onNetworkFilesystem(
	ctx context.Context, findDevices func() ([]nodeproto.Device, error), logger *slog.Logger,
) func(path string) bool {
	devices, err := findDevices()
	if err != nil {
		logger.WarnContext(ctx, "could not find what the roots are on; each folder is watched as if local",
			slogx.EventKey, "rootMountsUnknown",
			"err", err)
	}
	kinds := map[string]nodeproto.DeviceKind{}
	for _, device := range devices {
		kinds[device.Key] = device.Kind
	}
	return func(path string) bool {
		return kinds[nodeproto.Devices(devices).KeyOf(path)] == nodeproto.DeviceNetwork
	}
}

// stuckOf is what the node's status says of the processes runner left running (D233 §10).
func stuckOf(runner *execx.Runner) func() []nodeproto.Stuck {
	return func() []nodeproto.Stuck { return agent.StuckOf(runner.Stuck()) }
}

// devicesOf finds what the roots and the prepared directory, when there is one, are on (D240 §5).
func devicesOf(
	ctx context.Context, roots []*confine.MediaRoot, preparedDirectory string, disks *diskwatch.Gate,
) func() ([]nodeproto.Device, error) {
	paths := make([]string, 0, len(roots)+1)
	for _, root := range roots {
		paths = append(paths, root.Path())
	}
	if preparedDirectory != "" {
		paths = append(paths, preparedDirectory)
	}
	return func() ([]nodeproto.Device, error) { return hardware.Devices(answering(ctx, paths, disks)) }
}

// answering are the paths whose disks answer a stat within a few seconds, through the gate: one that
// does not is left out of what is found of the devices rather than hold the hello that asks.
func answering(ctx context.Context, paths []string, disks *diskwatch.Gate) []string {
	found := make([]string, 0, len(paths))
	for _, path := range paths {
		operation := diskwatch.Operation{Root: path, Path: path, Window: statStallWindow}
		_, err := diskwatch.Run(ctx, disks, operation,
			func() (os.FileInfo, error) { return os.Stat(path) }, func(os.FileInfo) {})
		if !errors.Is(err, diskwatch.ErrStalled) {
			found = append(found, path)
		}
	}
	return found
}

// fileOpenWindow is how long a file the byte socket serves may take to open, as the agent's opens
// (agent.Workers.OpenStallWindow): a disk asleep spins up within it.
const fileOpenWindow = 30 * time.Second

// statStallWindow is how long a stat of a root or the prepared directory may take: milliseconds, or
// seconds for a disk asleep.
const statStallWindow = 5 * time.Second

// rootOpenWindow is how long a media root may take to open at the node's start: a disk asleep spins
// up within it; one whose share's host is gone is left out, which the core makes unavailable
// (D241 §2), rather than hold the node's start for good.
const rootOpenWindow = 30 * time.Second

// workPacing is how long the node remembers work whose result the core took, and how long its own
// reading may go without moving: node.ended_work_kept_hours, and the read window past
// node.probe_timeout_seconds (agent.ReadStallWindowFor).
func workPacing(config Config) (endedWorkKept, readStallWindow time.Duration) {
	return time.Duration(config.Node.EndedWorkKeptHours) * time.Hour,
		agent.ReadStallWindowFor(time.Duration(config.Node.ProbeTimeoutSeconds) * time.Second)
}

// byteSocketShares are what the byte socket shares with the node's agent besides its roots: the
// results it holds, too large to post, and the payload hashes remembered, so a film is hashed once
// for both.
type byteSocketShares struct {
	heldResults *agent.HeldResults
	hashes      *namedfile.Hashes
	// recent is the node process's recent log, which the socket answers with; nil answers none.
	recent *slogx.Recent
	// folders are the core's ids of the node's folders, which the socket's lines name a folder by.
	folders *folderid.Index
}

// serveBytes serves the node's byte socket over the opened roots, every reading through their disk
// gate and the folder search walking every root but the system folder, in its instance's run
// directory, until the returned stop is called, and says where the socket is.
func serveBytes(
	ctx context.Context, config Config, opened nodeRoots, directory preparedDirectory,
	shares byteSocketShares, logger *slog.Logger,
) (stop func(), socketPath string, err error) {
	listener, err := unixsocket.Listen(config.Instance.RunDir, nodeSocketName)
	if err != nil {
		return nil, "", err
	}
	server := byteserver.New(opened.roots).ServingResults(shares.heldResults).
		WatchingOpens(opened.disks, fileOpenWindow).SharingHashes(shares.hashes).LoggingTo(logger, clock.System{}).
		NamingFolders(shares.folders).TellingVolumes(hardware.NewVolumes(hardware.NewMountTable()).At)
	if opened.systemFolder != "" {
		server.WalkingFolders(opened.systemFolder)
	}
	if shares.recent != nil {
		server.ServingRecentLog(shares.recent, clock.System{})
	}
	if directory.shelf != nil {
		server.ServingStores(directory.shelf).OnStoreServed(directory.shelf.MarkServed)
	}
	handler, err := keepSocketKey(ctx, listener.Addr().String(), server.Handler(), logger)
	if err != nil {
		return nil, "", errors.Join(err, listener.Close())
	}
	httpServer := guard.HTTPServer(logger, "byteSocket", guard.PathAsSent, &http.Server{
		Handler: handler, ReadHeaderTimeout: time.Duration(config.Node.ReadHeaderTimeoutSeconds) * time.Second,
	}, nil)
	logger.InfoContext(ctx, "serving the byte socket", slogx.EventKey, "byteSocketServing",
		"socket", listener.Addr().String())
	var serving guard.Group
	serving.Go(ctx, logger, "byteSocketServe", func() {
		if serveErr := httpServer.Serve(listener); !errors.Is(serveErr, http.ErrServerClosed) {
			logger.ErrorContext(ctx, "the byte socket stopped", slogx.EventKey, "byteSocketStopped", "err", serveErr)
		}
	})
	return func() {
		// A player's reads end with the node; the core answers them with node_silent.
		_ = httpServer.Close() //nolint:errcheck // the listener is ours and closing it cannot fail usefully
		serving.Wait()
	}, listener.Addr().String(), nil
}

// nodeRoots are the node's media roots as it opened them at its start (openNodeRoots).
type nodeRoots struct {
	roots []*confine.MediaRoot
	// unopened are the paths of the configured roots that did not open, which its hello names.
	unopened []string
	disks    *diskwatch.Gate
	// systemFolder is the system folder's path, or "" when it could not be made.
	systemFolder string
}

// openNodeRoots opens the configured media roots and the node's system folder, a root of the node's
// own which the core scans as a library's (D435 §4).
func openNodeRoots(ctx context.Context, config Config, logger *slog.Logger) nodeRoots {
	opened := nodeRoots{systemFolder: makeSystemFolder(ctx, config, logger)}
	rootPaths := config.Node.RootPaths
	if opened.systemFolder != "" {
		rootPaths = append(slices.Clip(rootPaths), opened.systemFolder)
	}
	opened.roots, opened.unopened, opened.disks = openRoots(ctx, rootPaths, logger)
	return opened
}

// systemVideoMaker makes the system videos into the system folder, or is nil when there is none.
func systemVideoMaker(runner *execx.Runner, systemFolder string) agent.SystemVideoMaker {
	if systemFolder == "" {
		return nil
	}
	return systemvideo.NewMaker(runner, systemFolder)
}

// makeSystemFolder makes the folder the server's own videos are made into, in the node's persistent
// directory (D435 §4), if it is missing, and says its path; or "" when it cannot, a node that
// then makes no system videos and says why when asked.
func makeSystemFolder(ctx context.Context, config Config, logger *slog.Logger) string {
	// Named with its links resolved, as the node names each root in its hello (confine.OpenMediaRoot).
	path, err := "", os.MkdirAll(config.Instance.systemVideoDir(), 0o750)
	if err == nil {
		path, err = filepath.EvalSymlinks(config.Instance.systemVideoDir())
	}
	if err == nil {
		path, err = filepath.Abs(path)
	}
	if err != nil {
		logger.ErrorContext(ctx, "this node cannot make the server's own videos",
			slogx.EventKey, "systemVideosUnmakeable", "err", err)
		return ""
	}
	return path
}

// openRoots opens each configured media root, and returns them with the gate every reading of them
// in this process goes through, the byte socket's too, so a root whose disk does not answer holds
// one stuck reading of the node's (diskwatch). One that cannot be opened is logged and left out
// rather than stopping the node: a mount missing at boot must not take the others with it. Its path
// is among those returned unopened.
func openRoots(
	ctx context.Context, paths []string, logger *slog.Logger,
) ([]*confine.MediaRoot, []string, *diskwatch.Gate) {
	// Keyed by the disks mounted inside the roots too, so one dead inside a root holds up only what
	// is on it (D328 §1).
	disks := diskwatch.NewGate(clock.System{}).KeyingByMounts(hardware.NewMountTable().MountPointOf)
	roots, unopened := openRootsThrough(ctx, paths, disks, logger)
	return roots, unopened, disks
}

// openRootsThrough opens the media roots at paths through disks, leaving out one that does not open,
// its disk not answering within rootOpenWindow among them, whose path it returns among the unopened,
// in the order of paths: what the hello names, for a person to mount and restart the node for
// (file-picker.md §4).
func openRootsThrough(
	ctx context.Context, paths []string, disks *diskwatch.Gate, logger *slog.Logger,
) ([]*confine.MediaRoot, []string) {
	roots := make([]*confine.MediaRoot, 0, len(paths))
	var unopened []string
	for _, path := range paths {
		opening := diskwatch.Operation{Root: path, Path: path, Window: rootOpenWindow}
		root, err := diskwatch.Run(ctx, disks, opening, func() (*confine.MediaRoot, error) {
			return confine.OpenMediaRoot(path)
		}, func(late *confine.MediaRoot) { _ = late.Close() }) //nolint:errcheck // a root never served
		if err != nil {
			logger.ErrorContext(ctx, "a media root cannot be opened; the node serves the others",
				slogx.EventKey, "mediaRootOpenFailed", "rootPath", path,
				"err", err)
			unopened = append(unopened, path)
			continue
		}
		roots = append(roots, root)
	}
	return roots, unopened
}

// newScanner lists under the roots and examines their files, probing each video with runner, which
// streams it through the disks' gate when it streams films; an error it reports names the user and
// group the hello gives, so it can be read against them.
func newScanner(
	config Config, roots []*confine.MediaRoot, runner *execx.Runner, hello nodeproto.Hello, disks *diskwatch.Gate,
) *scan.Scanner {
	prober := probe.NewProber(runner, time.Duration(config.Node.ProbeTimeoutSeconds)*time.Second)
	return scan.NewScanner(roots, prober, scan.Options{
		UID: hello.UID, GID: hello.GID, Films: runner, Disks: disks, FilmReadWindow: fileOpenWindow,
	})
}

// startIDBytes is a start id's random bytes before hex: eight never repeat between two starts of a
// node or a core in practice.
const startIDBytes = 8

// newStartID names this start of the node or the core, from random. A node's hello says it until the
// node starts again, so the core knows a node that lost the work it held in memory (D238 §3); the
// core keeps its failures of unknown cause under it, so the next start tries them once more
// (D511 §4).
func newStartID(random io.Reader) (string, error) {
	raw, err := randbytes.Read(random, startIDBytes)
	if err != nil {
		return "", fmt.Errorf("name this start: %w", err)
	}
	return hex.EncodeToString(raw), nil
}

// describeNode is the hello: who the node is, which FFmpeg it runs, what it can do, what confinement
// it has, and which of its configured roots did not open (unopenedRootPaths).
func describeNode(
	ctx context.Context, config Config, runner *execx.Runner, detected nodeCapabilities, isUnconfinedByLeave bool,
	unopenedRootPaths []string,
) (nodeproto.Hello, error) {
	// ffprobe -version prints a few kilobytes of build options; a mebibyte bounds a broken binary.
	output, err := runner.Run(ctx, execx.FFprobe, confine.Access{}, []string{"-version"}, 1<<20)
	if err != nil {
		return nodeproto.Hello{}, fmt.Errorf("run the pinned ffprobe: %w", err)
	}
	firstLine, _, _ := strings.Cut(string(output), "\n")
	ffmpegHash, err := fileSha256(filepath.Join(config.Node.FFmpegDir, string(execx.FFmpeg)))
	if err != nil {
		return nodeproto.Hello{}, err
	}
	startID, err := newStartID(rand.Reader)
	if err != nil {
		return nodeproto.Hello{}, err
	}
	return nodeproto.Hello{
		Name:          config.Node.Name,
		StartID:       startID,
		Build:         thisBuild(),
		Host:          host.Describe(),
		FFmpegVersion: firstLine,
		FFmpegSha256:  ffmpegHash,
		Capabilities:  capabilityNames(detected.encoderChoice.Usable()),
		Confinement:   confinementReport(detected.confinement),
		UID:           os.Geteuid(),
		GID:           os.Getegid(),
		Hardware:      hardwareReport(detected),
		Capacity:      capacityOf(config),
		// A locked node that starts has an admin's leave to run unconfined (D450 §1).
		IsUnconfinedByLeave: isUnconfinedByLeave,
		UnopenedRootPaths:   unopenedRootPaths,
	}, nil
}

// capacityOf is what the node's config says its machine can do (nodeproto.Capacity).
func capacityOf(config Config) nodeproto.Capacity {
	return nodeproto.Capacity{
		EncodeSlotCount: int(config.Node.EncodeSlotCount), RemuxSlotCount: int(config.Node.RemuxSlotCount),
		SlowestReadBytesPerSecond: config.Node.SlowestReadMiBPerSecond << 20,
	}
}

// streamFilmsIfAble has runner, which makes the films the node's runs read, serve each film to the
// run that reads it (D330) when its FFmpeg has the fdproxy protocol, and otherwise has each read its
// film by its path, as the stock build does, and a node whose FFmpeg cannot be asked. It says which,
// in the log and in what it returns, which the hello carries. The runner logs to logger what
// concerns streamed films as a whole.
func streamFilmsIfAble(ctx context.Context, runner *execx.Runner, logger *slog.Logger) bool {
	hasIt, err := runner.LoggingTo(logger).HasFDProxy(ctx)
	if hasIt {
		runner.StreamFilms()
	}
	switch {
	case err != nil:
		logger.WarnContext(ctx, "could not ask FFmpeg for its protocols; each run reads its film by its path",
			slogx.EventKey, "ffmpegProtocolsUnknown",
			"err", err)
	case hasIt:
		logger.InfoContext(ctx, "FFmpeg reads each film through the node (fdproxy)", slogx.EventKey,
			"ffmpegFdproxyUsed")
	default:
		logger.InfoContext(ctx, "FFmpeg has no fdproxy protocol; each run reads its film by its path",
			slogx.EventKey, "ffmpegFdproxyMissing")
	}
	return hasIt
}

// hardwareReport is the hello's account of hardware encoding: the devices, each trial and the
// encoder chosen (D225 §3), its card and the card named it was chosen by (D599), and its speed on
// the lowest quality (D457); and whether FFmpeg reads films through the node (D330).
func hardwareReport(detected nodeCapabilities) nodeproto.Hardware {
	trials := make([]nodeproto.EncoderTrial, 0, len(detected.encoderChoice.Trials))
	for _, trial := range detected.encoderChoice.Trials {
		trials = append(trials,
			nodeproto.EncoderTrial{Encoder: string(trial.Encoder), Card: trial.Card, Failure: trial.Failure})
	}
	chosen := detected.encoderChoice.Chosen
	return nodeproto.Hardware{
		GPUs: detected.gpus, Trials: trials, ChosenEncoder: string(chosen.Encoder), ChosenCard: chosen.Card,
		NamedCard:          detected.encoderChoice.Named,
		EncodeSpeedPercent: detected.encodeSpeedPercent, ReadsFilmsThroughNode: detected.readsFilmsThroughNode,
	}
}

// capabilityNames are the hello's (cut-a §4): remux and AAC, which every node can do, and the
// encoders it found it can use.
func capabilityNames(encoders []encode.Encoder) []string {
	names := []string{"remux", "aac"}
	for _, encoder := range encoders {
		names = append(names, string(encoder))
	}
	return names
}

func fileSha256(path string) (string, error) {
	file, err := os.Open(path) //nolint:gosec // the configured FFmpeg
	if err != nil {
		return "", fmt.Errorf("hash %s: %w", path, err)
	}
	defer readonly.Close(file)
	digest := sha256.New()
	if _, err := io.Copy(digest, file); err != nil {
		return "", fmt.Errorf("hash %s: %w", path, err)
	}
	return hex.EncodeToString(digest.Sum(nil)), nil
}

// confinementReport is each confinement mechanism's state as a hello reports it (D112).
func confinementReport(states []confine.State) []nodeproto.Confinement {
	report := make([]nodeproto.Confinement, 0, len(states))
	for _, state := range states {
		report = append(report, nodeproto.Confinement{
			Mechanism: state.Mechanism, IsInForce: state.IsInForce, CauseCode: state.CauseCode, Reason: state.Reason,
			Remedy: state.Remedy,
		})
	}
	return report
}

// The node's confinement policies (D273 §5, D450 §1, D454 §3).
const (
	// Under "require" a node that lacks any mechanism is locked until an admin lets it run unconfined.
	policyRequire = "require"
	// Under "available" a node runs without a mechanism its kernel lacks, and is locked when its kernel
	// has a mechanism that cannot be put in force.
	policyAvailable = "available"
	// Under "report" a node runs with whatever mechanisms are in force.
	policyReport = "report"
)

// confinementPolicies are the values node.confinement_policy may take.
func confinementPolicies() []string { return []string{policyRequire, policyAvailable, policyReport} }
