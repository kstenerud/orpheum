// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"net/http/pprof"
	"os"
	"slices"
	"strconv"
	"strings"
	"sync"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/assembly"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/core/identity"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/ownrelay"
	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/core/portmap"
	"github.com/kstenerud/orpheum/internal/core/providers/trakt"
	"github.com/kstenerud/orpheum/internal/core/reachability"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/core/webclient"
	"github.com/kstenerud/orpheum/internal/deployment"
	"github.com/kstenerud/orpheum/internal/platform/build"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/host"
	"github.com/kstenerud/orpheum/internal/platform/localtime"
	"github.com/kstenerud/orpheum/internal/platform/pacing"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// composeFileOf is the compose file Updates and backups is told of: the version that started the server,
// the newest and what each brings, and on a compose route the newest file with the household's own
// values filled in (D462 §4): the media folders its config names, runsAs, the uid:gid the server
// runs as, zone, its time zone, and the ports it was started on.
func composeFileOf(server ServerConfig, runsAs, zone string) (api.ComposeFile, error) {
	file := api.ComposeFile{
		Running: server.ComposeVersion, Newest: deployment.ComposeFileVersion,
		Changes: deployment.ComposeFileChanges(),
	}
	route := deployment.InstallRoute(server.InstallRoute)
	if !route.IsCompose() {
		return file, nil
	}
	yours := deployment.Yours{
		Media: server.ComposeMedia, User: runsAs, TimeZone: zone,
		HTTPPort: portOf(server.Listen), ThisMachinePort: server.thisMachinePort(),
	}
	filled, err := deployment.FilledComposeFile(route, yours)
	if err != nil {
		return file, fmt.Errorf("fill in the newest compose file: %w", err)
	}
	file.Filled = string(filled)
	return file, nil
}

// eventReady and eventCouldNotStart are slogx.EventKey's values for serve's two lines a test most
// commonly waits for: that it finished starting, and that it could not.
const (
	eventReady         = "ready"
	eventCouldNotStart = "couldNotStart"
)

// serve runs the core on listener until ctx ends. The API answers /health before the database is
// even open, and says "migrating" while it migrates. A migration that fails leaves the server up
// and degraded, naming the step, the error and the snapshot, rather than exiting into a restart
// loop (migrations.md, When a step fails). Once the database is ready it runs the background jobs
// (fetch, artwork, prepare, subtitle and read-through) and their loops, and serves the node channel,
// which each node, a service of its own, dials.
func serve(
	ctx context.Context, config Config, configReport ConfigReport, listener net.Listener, outside wiring,
	logger *slog.Logger,
) error {
	stopped := keepRunRecord(ctx, config.Instance, kindCore, logger)
	defer stopped()
	return serveRun(ctx, config, configReport, listener, outside, logger)
}

// serveRun is serve's run, between saying how the last run ended and marking this one stopped.
func serveRun(
	ctx context.Context, config Config, configReport ConfigReport, listener net.Listener, outside wiring,
	logger *slog.Logger,
) (err error) {
	server, homeRule := newAPIServer(config, logger)
	clientFiles, hasClient := webClientFiles()
	if clientErr := serveClient(server, clientFiles, hasClient); clientErr != nil {
		return clientErr
	}
	// Requests over WebRTC data channels reach the same handler as those over TCP (D273 §8).
	rtc := webRTCOf(ctx, server, config, homeRule, logger)
	defer func() { err = errors.Join(err, rtc.Close()) }()
	httpServer := guard.HTTPServer(logger, "http", withFrontDoorErrorLog(&http.Server{
		Handler:           server.LANHandler(lanHostNames(config)),
		ReadHeaderTimeout: config.readHeaderTimeout(), ConnContext: pacing.ConnContext,
	}, logger), api.AnswerPanicked)
	var serving guard.Group
	serving.Go(ctx, logger, "httpServe", func() {
		if serveErr := httpServer.Serve(listener); !errors.Is(serveErr, http.ErrServerClosed) {
			logger.ErrorContext(ctx, "the HTTP server stopped", slogx.EventKey, "httpServerStopped", "err", serveErr)
		}
	})
	// The front doors, HTTP and once started HTTPS, close first when ctx ends, on every path: a
	// request still in flight is finished while the databases, the jobs and the nodes it may use
	// are all still there, and none arrives after them. Deferred, they would close last, after
	// the databases, and a request then answered "internal error" (2026-10-06).
	stopHTTPS := func() error { return nil }
	stopFrontDoors := onlyOnce(func() error {
		shutdownContext, cancel := context.WithTimeout(context.WithoutCancel(ctx), config.shutdownGrace())
		defer cancel()
		shutdownErr := errors.Join(stopHTTPS(), httpServer.Shutdown(shutdownContext))
		serving.Wait()
		return shutdownErr
	})
	defer func() { err = errors.Join(err, stopFrontDoors()) }()
	degraded := func(what string, cause error) error {
		return errors.Join(stayDegraded(ctx, server, what, cause, logger), stopFrontDoors())
	}
	logger.InfoContext(ctx, "listening", slogx.EventKey, "serverListening", "address", listener.Addr().String())

	opened, err := openAndWire(ctx, config, configReport, server, outside, logger)
	if err != nil {
		return degraded("the server could not start", err)
	}
	// The stops of what this run started, last first, once: at its end, or at a halt for a restore.
	var started stopsInOrder
	defer func() { err = errors.Join(err, started.stopAll()) }()
	started.add(opened.release)
	startedHTTPS, err := listenAndServeHTTPS(ctx, config, opened, httpServer.Handler, logger)
	if err != nil {
		return degraded("HTTPS could not start", err)
	}
	stopHTTPS = startedHTTPS
	startedRelay, err := startRelay(ctx, config, opened, logger)
	if err != nil {
		return degraded("the voice relay could not start", err)
	}
	started.add(startedRelay)
	startedBackgroundJobs, err := startBackgroundLoops(ctx, opened, logger)
	if err != nil {
		return degraded("the background jobs could not start", err)
	}
	started.add(func() error { startedBackgroundJobs(); return nil })
	startedNodes, err := runNodeChannel(ctx, config, opened, logger)
	if err != nil {
		return degraded("the node channel could not start", err)
	}
	started.add(startedNodes)
	logger.InfoContext(ctx, "ready",
		append([]any{slogx.EventKey, eventReady}, processStarted(config, outside.logLevel)...)...)
	return awaitTheEnd(ctx, server, opened, logger, started.stopAll, stopFrontDoors)
}

// awaitTheEnd waits for the run's end, halting the server on the way when a restore asks it to, and
// then stops serving.
func awaitTheEnd(
	ctx context.Context, server *api.Server, opened openedServices, logger *slog.Logger,
	stopStarted, stopFrontDoors func() error,
) (err error) {
	select {
	case <-ctx.Done():
	case <-opened.restoreHalted:
		err = haltForRestoreAsked(ctx, server, opened.core.API.Playback, logger, stopStarted)
		<-ctx.Done()
	}
	logger.InfoContext(ctx, "stopping", slogx.EventKey, "serverStopping", "why", whyStopped(ctx))
	return errors.Join(err, stopServing(ctx, stopFrontDoors, opened.core.API.Playback))
}

// stopsInOrder are the stops of what a run started, which stopAll runs last first, and only once.
type stopsInOrder struct {
	stops []func() error
	once  sync.Once
}

func (inOrder *stopsInOrder) add(stop func() error) { inOrder.stops = append(inOrder.stops, stop) }

func (inOrder *stopsInOrder) stopAll() error {
	var stopErrs []error
	inOrder.once.Do(func() {
		for _, stop := range slices.Backward(inOrder.stops) {
			stopErrs = append(stopErrs, stop())
		}
	})
	return errors.Join(stopErrs...)
}

// haltForRestoreAsked halts a server a restore was asked of where nothing starts it again by itself
// (file-picker.md §9.3, web-restore.md §4.4): every request but /health is answered with the words that
// it waits to be started again, the playbacks are ended, the nodes, the background jobs and the relay
// stopped, and the databases closed and the instance's lock released, so the next start finishes the
// restore. The front doors stay open until the server is stopped.
func haltForRestoreAsked(
	ctx context.Context, server *api.Server, playbacks *playback.Service, logger *slog.Logger,
	stops ...func() error,
) error {
	server.HaltForRestore()
	logger.InfoContext(ctx, "a restore was asked, and nothing starts the server again by itself: it waits to be "+
		"started again to finish it", slogx.EventKey, "haltedForRestore")
	playbacks.EndAtStop(context.WithoutCancel(ctx))
	var stopErrs []error
	for _, stop := range stops {
		stopErrs = append(stopErrs, stop())
	}
	return errors.Join(stopErrs...)
}

// exitForRestore is how the server ends its run once a restore is asked over the web, judged by how it
// was installed (file-picker.md §9.3): a compose file's route and the install script's, whose compose
// file it writes, run it with restart: unless-stopped, so it stops as on SIGTERM and is started again;
// any other, a bare `orpheum core`, has nothing to start it again, so it halts, closing halted, and
// waits for a person to.
func exitForRestore(route string, halted chan struct{}) (restartsBySelf bool, exit func()) {
	if installed := deployment.InstallRoute(route); installed.IsCompose() || installed == deployment.ByInstallScript {
		return true, restartBySignal
	}
	var once sync.Once
	return false, func() { once.Do(func() { close(halted) }) }
}

// stopServing closes the front doors, and then ends each playback live, its ended line saying the
// core stopped, once no request can start another.
func stopServing(ctx context.Context, stopFrontDoors func() error, playbacks *playback.Service) error {
	err := stopFrontDoors()
	playbacks.EndAtStop(context.WithoutCancel(ctx))
	return err
}

// onlyOnce is stop, run by the first call alone; a later call does nothing and returns nil, so a
// stop called on its path and again deferred reports its error once.
func onlyOnce(stop func() error) func() error {
	stopped := false
	return func() error {
		if stopped {
			return nil
		}
		stopped = true
		return stop()
	}
}

// stayDegraded keeps the server up, saying at /api/v1/health why it could not start, until ctx ends.
func stayDegraded(ctx context.Context, server *api.Server, what string, err error, logger *slog.Logger) error {
	server.SetStatus(api.StatusDegraded, what, err.Error())
	logger.ErrorContext(ctx, "the server could not start; it stays up to report why at /api/v1/health",
		slogx.EventKey, eventCouldNotStart, "what", what, "err", err)
	<-ctx.Done()
	return err
}

// wiring is what serve is given from outside: where TMDB answers and serves its images
// (tmdb.BaseURL and tmdb.ImageBaseURL, or a test's fake).
type wiring struct {
	tmdbBaseURL       string
	tmdbImagesBaseURL string
	// openSubtitlesBaseURL is where OpenSubtitles answers (opensubtitles.BaseURL, or a test's fake).
	openSubtitlesBaseURL string
	// traktBaseURL is where Trakt answers (trakt.BaseURL, or a test's fake).
	traktBaseURL string
	// traktSignInBaseURL is where Trakt's OAuth routes answer (trakt.SignInBaseURL, or the fake).
	traktSignInBaseURL string
	// cloudflareBaseURL is the DNS provider's API (cloudflare.BaseURL, or a fake).
	cloudflareBaseURL string
	// waitsForDNS is whether a challenge's record is given certificateDnsWaitSeconds to reach the
	// name's servers before the CA looks (D243 §6): a test's fake DNS needs none.
	waitsForDNS bool
	// machineZone is the machine's own time zone, the server's until the admin chooses one
	// (D246 §7); a test's is UTC.
	machineZone localtime.Zone
	// logLevel is the level the log is written at, which the logLevel setting changes while the core
	// runs (D347); nil, a test's, is left as it is.
	logLevel *slog.LevelVar
	// recent is the process's recent log, which a problem report holds (D524 §3); nil, a test's,
	// keeps none.
	recent *slogx.Recent
	// setupCodeShown is where the setup code is also written while no admin exists, for a person who
	// looks in the data folder, and the port it tells them to open: a compose file's start names its
	// deployment's file and its published HTTP port (D449 §3); no file writes none.
	setupCodeShown setupCodeShown
	// interfaces are the machine's network interfaces, which the setup links are made from (D527
	// §1.2); nil, a release's, reads the system's.
	interfaces func() []home.Interface
}

// setupCodeShown is the file a compose file's start shows the setup code in while no admin exists
// (D449 §3), and the port a browser at home opens the core on, the one the compose file publishes,
// which the file names: the core shares the machine's network (D454 §5), so it is --http-port.
type setupCodeShown struct {
	file     string
	httpPort int
}

// openedServices is what openAndWire opened and serve must close, and what serve runs: the core's
// services as internal/core/assembly assembles them (D351), and what the config alone makes beside
// them.
type openedServices struct {
	lock        *instancedir.Lock
	directories *instancedir.Directories
	database    *store.Database
	cache       *store.Cache
	settings    *settings.Service
	secrets     *secrets.Store
	// addressAtHome is the server's address at home, learned, set or configured (D452 §3, §4).
	addressAtHome *home.AddressAtHome
	// core is the core's services, assembled.
	core *assembly.Services
	// queue is the one job queue, which the certificates' renewals are queued on.
	queue *jobs.Queue
	// outboundClient is the one client every call to another host goes through.
	outboundClient *http.Client
	// together is Watch Together's sessions, whose memberships the voice relay admits, and whose links
	// and devices' locators a discovery finds the core by.
	together *together.Hub
	// auth keeps what a discovery finds the core by: its links and its devices' locators.
	auth *auth.Service
	// reachability checks the public path, and answers its echo for the admin's checks and for the
	// discovery's outside probe, whose nonces the heartbeat sends.
	reachability *reachability.Checker
	// certificates obtains and renews the HTTPS certificates: the server's public name's (D243 §6)
	// and its discovery's (D273).
	certificates *servedCertificates
	// ownRelay is the household's own relay, which an admin pairs on the Network page (D604).
	ownRelay *ownrelay.Service
	// discovery keeps the core enrolled with its discovery, when an admin connected one (D273).
	discovery *discovery.Service
	// portMapping keeps the core's HTTPS port open at the home router while the discovery publishes
	// it (D273 §7).
	portMapping *portmap.Service
	// keySalt is the core's key salt, made at its first start, which salts each person's version-2 key
	// and goes to the discovery in each heartbeat (D527 §2.2).
	keySalt []byte
	// restoreHalted is closed once a restore was asked where nothing starts the server again by
	// itself, which serveRun halts it for (exitForRestore).
	restoreHalted chan struct{}
}

// with is opened holding the core's services, and those of them that what the config makes uses.
func (opened openedServices) with(core *assembly.Services) openedServices {
	opened.core, opened.queue, opened.outboundClient = core, core.Queue, core.OutboundClient
	opened.secrets, opened.auth, opened.together = core.API.Secrets, core.API.Auth, core.API.Together
	return opened
}

func (opened openedServices) release() error {
	opened.addressAtHome.Wait() // a lookup's answer is kept in the database
	return errors.Join(opened.cache.Close(), opened.database.Close(), opened.lock.Release())
}

// openAndWire opens the instance's directories and the database, migrates, has the core's services
// assembled over them, and hands the API its dependencies.
func openAndWire(
	ctx context.Context, config Config, configReport ConfigReport, server *api.Server, outside wiring,
	logger *slog.Logger,
) (opened openedServices, err error) {
	directories, err := instancedir.Open(config.Instance.paths())
	if err != nil {
		return opened, err
	}
	server.SetRestoreStatus(restoreStatusOf(directories, clock.System{}))
	opened.lock, err = directories.LockInstance()
	if err != nil {
		return opened, err
	}
	defer func() {
		if err != nil {
			err = errors.Join(err, opened.lock.Release())
		}
	}()
	database, err := openAndMigrateOrStartOver(ctx, config, directories, clock.System{}, server.SetStatus, logger)
	if err != nil {
		return opened, err
	}
	opened.database, opened.directories, opened.restoreHalted = database, directories, make(chan struct{})
	// A check's copy is kept for the restore it may be asked for, by this run alone (file-picker.md §9.2).
	if checksErr := directories.RemoveChecks(); checksErr != nil {
		return opened, errors.Join(checksErr, database.Close())
	}
	opened.cache, err = openCache(ctx, config, directories, logger)
	if err != nil {
		return opened, errors.Join(err, database.Close())
	}
	opened, dependencies, err := wireCore(ctx, config, server, outside, opened, logger)
	if err == nil {
		dependencies.ConfigFileKeys, err = configFileKeys(config, configReport)
	}
	if err != nil {
		return opened, errors.Join(err, opened.cache.Close(), database.Close())
	}
	readyToServe(ctx, server, dependencies, logger)
	return opened, nil
}

// tellTheUpdatePage hands the Update page how the server was installed, as its config says: the
// route, the image and its pinned tag, and the install script's folder, which its command names.
func tellTheUpdatePage(dependencies *api.Dependencies, server ServerConfig) {
	installation := &dependencies.Installation
	installation.PublishedImage, installation.Route = publishedImage, server.InstallRoute
	installation.ImageTag, installation.Directory = server.ImageTag, server.InstallDirectory
}

// databaseUsableBy is whether database, as it stands after migrating, is usable by a release of a
// schema, which the Update page says of going back to a release (D852 §3); nil, unknown, when its
// state cannot be read.
func databaseUsableBy(ctx context.Context, database *store.Database, logger *slog.Logger) func(schema int) bool {
	state, err := database.State(ctx)
	if err != nil {
		logger.WarnContext(ctx, "serve: the Update page cannot say whether an older release can use the database",
			slogx.EventKey, "updateSchemaStateUnreadable", "err", err)
		return nil
	}
	return state.UsableBy
}

// loadKeyAndSalt loads the secret key and the key salt, each made at the first start: the one seals
// the secrets (D194 §4), the other salts each person's version-2 key (D527 §2.2).
func loadKeyAndSalt(ctx context.Context, opened openedServices, logger *slog.Logger) (secrets.Key, []byte, error) {
	secretKey, err := loadOrCreateSecretKey(ctx, sealedKeyFile(opened.directories, opened.database), logger)
	if err != nil {
		return secretKey, nil, err
	}
	keySalt, err := identity.LoadOrMakeKeySalt(opened.directories, rand.Reader)
	return secretKey, keySalt, err
}

// wireCore seeds the settings, loads the secret key, has the core's services assembled (D351), makes
// sure a server with no users has a setup code, and makes what the config alone makes beside them:
// the debug endpoints, the certificates, the discovery, port mapping, the reachability check and the
// relay's credentials. It returns the API's dependencies, whole but for the config file's keys.
func wireCore(
	ctx context.Context, config Config, server *api.Server, outside wiring, opened openedServices,
	logger *slog.Logger,
) (openedServices, api.Dependencies, error) {
	var err error
	if opened.settings, err = seededSettings(ctx, opened.database, outside.machineZone, logger); err != nil {
		return opened, api.Dependencies{}, err
	}
	if opened.addressAtHome, err = keepAddressAtHome(ctx, config, server, opened, logger); err != nil {
		return opened, api.Dependencies{}, err
	}
	var secretKey secrets.Key
	if secretKey, opened.keySalt, err = loadKeyAndSalt(ctx, opened, logger); err != nil {
		return opened, api.Dependencies{}, err
	}
	if diagnosticsErr := mountDiagnostics(
		ctx, server.Mux(), config, outside.logLevel, opened.settings, logger,
	); diagnosticsErr != nil {
		return opened, api.Dependencies{}, diagnosticsErr
	}
	startID, err := newStartID(rand.Reader)
	if err != nil {
		return opened, api.Dependencies{}, err
	}
	var backupCopies *instancedir.BackupCopies
	if config.Server.BackupCopies != "" {
		if backupCopies, err = instancedir.OpenBackupCopies(config.Server.BackupCopies); err != nil {
			return opened, api.Dependencies{}, err
		}
	}
	core, err := assembly.Build(ctx, assembly.Parts{
		StartID:  startID,
		Database: opened.database, Cache: opened.cache, Directories: opened.directories, Settings: opened.settings,
		SecretKey: secretKey, KeySalt: opened.keySalt,
		SetupCodes: setupCodesOf(opened.directories, config, outside), BackupCopies: backupCopies,
		Clock: config.servicesClock(), Random: rand.Reader, Logger: logger, Recent: outside.recent,
		Build:       thisBuild(),
		TMDBBaseURL: outside.tmdbBaseURL, TMDBImagesBaseURL: outside.tmdbImagesBaseURL,
		OpenSubtitlesBaseURL: outside.openSubtitlesBaseURL, TraktBaseURL: outside.traktBaseURL,
		TraktSignInBaseURL: outside.traktSignInBaseURL,
	})
	if err != nil {
		return opened, api.Dependencies{}, err
	}
	opened = opened.with(core)
	codes := setupCodesOf(opened.directories, config, outside).knowing(opened.addressAtHome)
	if setupErr := ensureSetupCode(ctx, core.API.Auth, codes, logger); setupErr != nil {
		return opened, api.Dependencies{}, setupErr
	}
	if opened, err = openReachedFromOutside(ctx, config, opened, outside, server.RTC(), logger); err != nil {
		return opened, api.Dependencies{}, err
	}
	core.Certificates = opened.certificates
	core.AskOwnServices(opened.ownRelay, opened.discovery)
	dependencies := core.API
	dependencies.Discovery, dependencies.PortMapping = opened.discovery, opened.portMapping
	dependencies.OwnRelay = opened.ownRelay
	// What the discovery's release record says of this version, for the admins (security-updates.md).
	dependencies.Releases, dependencies.Installation.Version = opened.discovery, thisBuild().Version
	tellTheUpdatePage(&dependencies, config.Server)
	dependencies.Installation.IsDatabaseUsableBy = databaseUsableBy(ctx, opened.database, logger)
	runsAs := strconv.Itoa(os.Getuid()) + ":" + strconv.Itoa(os.Getgid())
	zone := outside.machineZone.Name()
	if dependencies.Installation.ComposeFile, err = composeFileOf(config.Server, runsAs, zone); err != nil {
		// The Update page then hands over no file; everything else of it stands.
		logger.WarnContext(ctx, "serve: the Update page has no compose file to hand over",
			slogx.EventKey, "updateComposeFileMissing", "err", err)
	}
	if systemErr := addNetworkAndSystem(&dependencies, config, opened, logger); systemErr != nil {
		return opened, api.Dependencies{}, systemErr
	}
	return opened, dependencies, nil
}

// addNetworkAndSystem gives dependencies what the config and the opened services alone make: the
// network settings and the restart, where the config can change them, the reachability check, the
// relay's credentials, and This machine's facts.
func addNetworkAndSystem(
	dependencies *api.Dependencies, config Config, opened openedServices, logger *slog.Logger,
) error {
	network, err := newNetworkSettings(config, opened.directories.PersistentDirectory(), portBinds)
	if err != nil {
		return err
	}
	if network != nil {
		dependencies.Network, dependencies.Restart = network, restartBySignal
	}
	dependencies.RestoreRestartsBySelf, dependencies.ExitForRestore = exitForRestore(config.Server.InstallRoute,
		opened.restoreHalted)
	dependencies.Reachability, dependencies.Relay = opened.reachability, newICEIssuer(config, opened, logger)
	dependencies.System = api.System{
		Build: thisBuild(), StartedAt: clock.System{}.Now(),
		PersistentDirectory: opened.directories.PersistentDirectory(),
		CacheDirectory:      opened.directories.CacheDirectory(), PersistentDatabase: opened.database,
		CacheDatabase: opened.cache, PublicName: config.HTTPS.Domain,
		Certificate: certificateExpiry(opened.certificates), MultipathTCPSetting: host.MultipathTCPSetting,
	}
	return nil
}

// readyToServe hands the API server its dependencies, which it answers with from now on, and keeps
// its WebRTC server's share of connections per network as its setting says.
func readyToServe(ctx context.Context, server *api.Server, dependencies api.Dependencies, logger *slog.Logger) {
	server.Ready(dependencies)
	if rtc := server.RTC(); rtc != nil {
		keepWebRTCShareCurrent(ctx, rtc, dependencies.Settings, logger)
	}
}

// connectionShare is what takes a network's share of WebRTC connections: the WebRTC server.
type connectionShare interface {
	SetConnectionsPerNetwork(limit int)
}

// openAndMigrateOrStartOver is openAndMigrate, and with database.when_unmigratable = "start_over"
// a persistent.db that cannot be brought forward (below the baseline, newer than this binary can
// use, or a step that differs from the one applied) is set aside in the backups directory, named
// by now, and an empty one is made in its place (D249 §4). Each step is reported through
// setStatus, when it is not nil (reportMigration).
func openAndMigrateOrStartOver(
	ctx context.Context, config Config, directories *instancedir.Directories, now clock.Clock,
	setStatus func(api.Status, string, ...string), logger *slog.Logger,
) (*store.Database, error) {
	config.slowWrites, config.slowWriteClock = loggingSlowWrites(ctx, logger), now
	config.slowCheckpoints = loggingSlowCheckpoints(ctx, logger)
	config.readerWrites = loggingReaderWrites(ctx, logger, now)
	var beforeStep func(step, total int)
	if setStatus != nil {
		beforeStep = reportMigration(setStatus, logger)
	}
	database, err := openAndMigrate(ctx, config, directories, beforeStep)
	if err == nil || config.Database.WhenUnmigratable != whenStartOver || !isUnmigratable(err) {
		return database, err
	}
	asideName := instancedir.SetAsideName(now.Now())
	aside, moveErr := directories.SetPersistentDatabaseAside(asideName)
	if moveErr != nil {
		return nil, errors.Join(err, moveErr)
	}
	logger.WarnContext(ctx, "the database could not be brought forward; it is set aside and the server starts "+
		"with an empty one, as database.when_unmigratable says (D249 §4)", slogx.EventKey, "databaseSetAside",
		"setAsidePath", aside, "reason", err.Error())
	return openAndMigrate(ctx, config, directories, beforeStep)
}

// isUnmigratable is whether err is a database this binary's steps cannot bring forward, as opposed
// to a step that failed or a disk that could not be read.
func isUnmigratable(err error) bool {
	var newer *store.NewerDatabaseError
	return errors.Is(err, store.ErrBeforeBaseline) || errors.Is(err, store.ErrStepChanged) || errors.As(err, &newer)
}

// openAndMigrate opens persistent.db and migrates it, calling beforeStep, when it is not nil, before
// each step starts. The migrate command and the dev seed open the database this way; serving does
// through openAndMigrateOrStartOver.
func openAndMigrate(
	ctx context.Context, config Config, directories *instancedir.Directories, beforeStep func(step, total int),
) (*store.Database, error) {
	database, err := store.Open(ctx, directories.PersistentDatabasePath(), config.openOptions())
	if err != nil {
		return nil, err
	}
	err = database.Migrate(ctx, config.migrateOptions(directories, beforeStep))
	if err != nil {
		return nil, errors.Join(err, database.Close())
	}
	return database, nil
}

// openCache opens cache.db, whose parts a release may discard and build again (D646), and logs those
// it discarded; a file from before parts, other than the last version kept whole, it deletes and
// builds again: losing it loses nothing (schema.md, cache.db).
func openCache(
	ctx context.Context, config Config, directories *instancedir.Directories, logger *slog.Logger,
) (*store.Cache, error) {
	config.slowWrites = loggingSlowWrites(ctx, logger)
	config.readerWrites = loggingReaderWrites(ctx, logger, clock.System{})
	config.slowCheckpoints = loggingSlowCheckpoints(ctx, logger)
	cache, err := store.OpenCache(ctx, directories.CacheDatabasePath(), config.openOptions())
	if errors.Is(err, store.ErrCacheOutdated) {
		logger.InfoContext(ctx, "discarding cache.db: it was built by another version",
			slogx.EventKey, "cacheDatabaseDiscarded", "reason", err.Error())
		if discardErr := directories.DiscardCacheDatabase(); discardErr != nil {
			return nil, discardErr
		}
		cache, err = store.OpenCache(ctx, directories.CacheDatabasePath(), config.openOptions())
	}
	if err != nil {
		return nil, err
	}
	if discarded := cache.PartsDiscardedAtOpen(); len(discarded) > 0 {
		logger.InfoContext(ctx, "discarded parts of cache.db this version changed; the rest is kept",
			slogx.EventKey, "cachePartsDiscarded", "parts", discarded)
	}
	return cache, nil
}

// reportMigration returns the runner's BeforeStep: /health says "migrating: step 3 of 7" before
// each step starts (migrations.md, While migrating: never look dead).
func reportMigration(setStatus func(api.Status, string, ...string), logger *slog.Logger) func(step, total int) {
	return func(step, total int) {
		detail := fmt.Sprintf("step %d of %d", step, total)
		setStatus(api.StatusMigrating, detail)
		logger.Info("migrating", slogx.EventKey, "databaseMigrating", "step", step, "stepCount", total)
	}
}

// seededSettings is the server's settings, the machine's time zone its own until an admin chooses one
// (D246 §7), with any setting that has no row yet written before anything reads one (D201).
func seededSettings(
	ctx context.Context, database *store.Database, machineZone localtime.Zone, logger *slog.Logger,
) (*settings.Service, error) {
	settingsService := settings.NewService(database, clock.System{}, logger)
	settingsService.UseMachineZone(machineZone)
	logger.InfoContext(ctx, "the machine's time zone, the server's until one is chosen",
		slogx.EventKey, "timeZoneFromMachine", "timeZone", machineZone.Name())
	seedReport, err := settingsService.Seed(ctx)
	if err != nil {
		return nil, err
	}
	if len(seedReport.Inserted) > 0 {
		logger.InfoContext(ctx, "wrote the starting value of settings that had none",
			slogx.EventKey, "settingsSeeded",
			"keys", seedReport.Inserted)
	}
	if len(seedReport.Updated) > 0 {
		logger.InfoContext(ctx, "this release changed the starting value of settings nobody had set; they follow it",
			slogx.EventKey, "settingsStartsFollowed",
			"keys", seedReport.Updated)
	}
	for _, raised := range seedReport.Raised {
		logger.WarnContext(ctx, "an argon2id cost was set below the floor this release allows, so it was "+
			"raised to the floor",
			slogx.EventKey, "settingRaisedToFloor",
			"key", raised.Key, "was", raised.Was, "now", raised.Now)
	}
	logUnusedSettings(ctx, seedReport.Unused, logger)
	return settingsService, nil
}

// logUnusedSettings logs each setting row this release does not read, left for a person to delete
// (D202). A key a release retired, which says when and why, is expected and logged as information; a
// key no release used, most likely a typo, is a warning (the production NAS warned of seven retired keys at every
// start, 2026-11-01).
func logUnusedSettings(ctx context.Context, unused []settings.UnusedSetting, logger *slog.Logger) {
	for _, setting := range unused {
		if setting.Retired != nil {
			logger.InfoContext(ctx, "a setting row a release retired; left alone, and doctor lists it",
				slogx.EventKey, "settingRowRetired",
				"key", setting.String(), "retiredIn", setting.Retired.Release, "reason", setting.Retired.Reason)
			continue
		}
		logger.WarnContext(ctx, "a setting row no release reads; left alone, and doctor lists it",
			slogx.EventKey, "settingRowUnknown",
			"key", setting.String())
	}
}

// ensureSetupCode makes sure a server with no users has a setup code, which it logs at every start
// until the first admin is made, with the links that open the setup page with it filled in (D527
// §1.2), saying where it goes: the log is all a NAS's panel shows of a server installed from a compose
// file (D447), with no terminal to run `orpheum setup-code` at. It also writes the code to the data
// folder's file, when there is one, where a person browsing it looks (D449 §3).
func ensureSetupCode(
	ctx context.Context, authService *auth.Service, codes runSetupCodes, logger *slog.Logger,
) error {
	code, err := authService.EnsureSetupCode(ctx, codes)
	if err != nil {
		return err
	}
	if code == "" {
		return nil
	}
	if showErr := codes.show(code); showErr != nil {
		return showErr
	}
	if links := codes.reach.links(code); len(links) > 0 {
		logger.WarnContext(ctx, "no one can sign in yet: open one of these links in a browser at home to make the "+
			"first admin; it fills the one-time setup code in (printAgain prints both again)",
			slogx.EventKey, "setupLinksShown",
			"open", strings.Join(links, " "), "setupCode", code, "printAgain", codes.command)
		logFinishSetup(ctx, logger, links)
		logIfNoLinkOpens(ctx, logger, codes.reach, code)
		return nil
	}
	logger.WarnContext(ctx, "no one can sign in yet: open Orpheum in a browser at home, at open, and make the "+
		"first admin there with this one-time setup code; printAgain prints it again",
		slogx.EventKey, "setupCodeShown",
		"open", codes.addressInWords(), "setupCode", code, "printAgain", codes.command)
	return nil
}

// sealedKeyFile is secret.key with every table that keeps values sealed under it, which a rotation
// re-seals and the settling of one stopped part way reads.
func sealedKeyFile(directories *instancedir.Directories, database *store.Database) secrets.KeyFile {
	return secrets.KeyFile{
		Files: directories, Database: database,
		Tables: []secrets.BoundTable{auth.SealedLinks{}, trakt.SealedTokens{}},
	}
}

// loadOrCreateSecretKey reads secret.key, after settling a rotation stopped part way, or writes a
// new one on first start. A key replaced or lost leaves every sealed secret "needs re-entering" and
// nothing else lost (D194 §4).
func loadOrCreateSecretKey(ctx context.Context, keyFile secrets.KeyFile, logger *slog.Logger) (secrets.Key, error) {
	key, isFound, err := keyFile.Load(ctx)
	if err != nil || isFound {
		return key, err
	}
	key, err = secrets.GenerateKey(rand.Reader)
	if err != nil {
		return secrets.Key{}, err
	}
	err = keyFile.Files.WritePersistentFile(secrets.KeyFileName, key.EncodeKeyFile())
	if err != nil {
		return secrets.Key{}, err
	}
	logger.InfoContext(ctx, "wrote a new secret.key; back it up with `orpheum backup --include-key` to move machines",
		slogx.EventKey, "secretKeyWritten")
	return key, nil
}

// mountDebug serves pprof on the API's mux when the shouldServeDebugPprof setting says so, and only on a
// loopback listener (cut-a §2a, D91). It reads the settings once, at start. Metrics are a setting
// too and not built yet; the log says so.
func mountDebug(
	ctx context.Context, mux *http.ServeMux, config Config, settingsService *settings.Service, logger *slog.Logger,
) error {
	shouldServePprof, err := settingsService.Bool(ctx, settings.ShouldServeDebugPProf)
	if err != nil {
		return err
	}
	shouldServeMetrics, err := settingsService.Bool(ctx, settings.ShouldServeDebugMetrics)
	if err != nil {
		return err
	}
	isLoopbackListen := isLoopback(config.Server.Listen)
	if shouldServePprof && isLoopbackListen {
		mux.HandleFunc("/debug/pprof/", pprof.Index)
		mux.HandleFunc("/debug/pprof/cmdline", pprof.Cmdline)
		mux.HandleFunc("/debug/pprof/profile", pprof.Profile)
		mux.HandleFunc("/debug/pprof/symbol", pprof.Symbol)
		mux.HandleFunc("/debug/pprof/trace", pprof.Trace)
		logger.InfoContext(ctx, "pprof is on", slogx.EventKey, "pprofOn", "path", "/debug/pprof/")
	}
	if (shouldServePprof || shouldServeMetrics) && !isLoopbackListen {
		logger.WarnContext(ctx, "debug endpoints are served only on a loopback listen address; they are off",
			slogx.EventKey, "debugEndpointsOff",
			"listen", config.Server.Listen)
	}
	if shouldServeMetrics && isLoopbackListen {
		logger.WarnContext(ctx,
			"shouldServeDebugMetrics is set, but /metrics is not built yet; nothing is served there",
			slogx.EventKey, "debugMetricsUnbuilt")
	}
	return nil
}

// homeRuleOf is the rule of the house's addresses the config makes, with the networks of the core's
// own interfaces as they are at start; the address at home reaches it from keepAddressAtHome (D452 §1).
func homeRuleOf(config Config) *home.Rule {
	return home.NewRule(config.Server.homeNetworksOf(home.InterfaceNetworks()))
}

// newAPIServer is the API's server, an admin administering from anywhere or, as the server's setting
// shouldAdministerFromAway says, from the addresses the config's home rule holds alone (D297 §6, D452,
// D860), and that rule, which WebRTC judges home by too. It answers whether an asker is compatible with this build,
// and with the web client built into it, from the start (D586 §6).
func newAPIServer(config Config, logger *slog.Logger) (*api.Server, *home.Rule) {
	server := api.NewServer(logger)
	server.ServeCompat(build.This().Version, builtClientSpeaks(webClientFiles()))
	homeRule := homeRuleOf(config)
	server.SetHome(homeRule)
	server.SetThisMachinePort(config.Server.thisMachinePort())
	server.SetAwayPort(config.HTTPS.awayPort())
	return server, homeRule
}

// webClientVariable names a directory holding a built web client that a development build serves in
// place of the one built into it, as the core's own client and as a discovery's loader: the
// cross-release browser test serves a released tag's from it, each side's against this source's other
// (D586 §2). A release reads no environment (environmentLookup), so it serves its own alone.
const webClientVariable = "ORPHEUM_DEV_WEB_CLIENT"

// webClientFiles is the web client this binary serves: the one webClientVariable names, in a
// development build, or else the one built into it; false when it has none.
func webClientFiles() (fs.FS, bool) {
	if directory, isNamed := environmentLookup()(webClientVariable); isNamed && directory != "" {
		return webclient.Built(os.DirFS(directory))
	}
	return webclient.Files()
}

// builtClientSpeaks is what the web client clientFiles speaks that the core states for it: the
// discovery's loader interface its build names. Nil for a binary built without the client,
// hasClient false, or a client naming none.
func builtClientSpeaks(clientFiles fs.FS, hasClient bool) compat.Speaks {
	if !hasClient {
		return nil
	}
	major, isNamed := compat.LoaderMajor(clientFiles)
	if !isNamed {
		return nil
	}
	return compat.Speaks{compat.BoundaryLoader: compat.RangeOf(major, major)}
}

// serveClient serves the built web client, clientFiles, at "/", and has every API answer name its
// script, so a page left open across an update reloads itself (api.ClientScriptHeader), and its
// manifest signed, which a discovery's loader checks before it runs it (D308 §6); a binary built
// without the client, hasClient false, serves the placeholder and names none.
func serveClient(server *api.Server, clientFiles fs.FS, hasClient bool) error {
	if hasClient {
		server.SetClientScript(webclient.ScriptName(clientFiles))
		manifest, err := webclient.ManifestOf(clientFiles, thisBuild().Version)
		if err != nil {
			return err
		}
		server.SetClientManifest(manifest)
		page, err := fs.ReadFile(clientFiles, "index.html")
		if err != nil {
			return fmt.Errorf("read the client's page: %w", err)
		}
		server.SetClientPage(page) // which the start request carries (D723 §1)
	}
	server.Mux().Handle("/", webclient.Handler(clientFiles, api.Prefix))
	return nil
}
