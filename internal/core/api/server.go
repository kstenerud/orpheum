// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humago"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/discovery/strangerreport"
	"github.com/kstenerud/orpheum/internal/core/artwork"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/backup"
	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/core/failedfiles"
	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/core/identify"
	"github.com/kstenerud/orpheum/internal/core/interest"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/ownrelay"
	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/core/portmap"
	"github.com/kstenerud/orpheum/internal/core/preferences"
	"github.com/kstenerud/orpheum/internal/core/problemreport"
	"github.com/kstenerud/orpheum/internal/core/providers"
	"github.com/kstenerud/orpheum/internal/core/providers/trakt"
	"github.com/kstenerud/orpheum/internal/core/reachability"
	"github.com/kstenerud/orpheum/internal/core/resourceuse"
	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/subtitles"
	"github.com/kstenerud/orpheum/internal/core/systemvideos"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/core/trickplay"
	"github.com/kstenerud/orpheum/internal/core/turn"
	"github.com/kstenerud/orpheum/internal/core/unexpected"
	"github.com/kstenerud/orpheum/internal/core/waits"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/platform/waiting"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// Prefix is where the API lives (cut-a §5).
const Prefix = "/api/v1"

// documentVersion is the API contract's version in the OpenAPI document. It is not the binary's
// version, so the committed document changes only when the API does (D85).
const documentVersion = "1"

// Status is what /health reports (cut-a §5, Running it).
type Status string

// The statuses. Starting and migrating answer with a success status, so a container manager does
// not kill a server that is only busy (migrations.md, While migrating: never look dead).
const (
	StatusStarting  Status = "starting"
	StatusMigrating Status = "migrating"
	StatusReady     Status = "ready"
	StatusDegraded  Status = "degraded"
)

// Dependencies are what the API needs once the database is open and migrated.
type Dependencies struct {
	Auth       *auth.Service
	Settings   *settings.Service
	Secrets    *secrets.Store
	SetupCodes auth.SetupCodes
	// Chooser is what a person does about identification: choosing a match, and overrides.
	Chooser *identify.Chooser
	// FilingReports are the reports an admin asks for of a work filed wrongly (D306 §3).
	FilingReports *identify.FilingReports
	// Refresher queues a person's refresh of a title or series (D213).
	Refresher *identify.Refresher
	// UnknownFailures are the failures of unknown cause, for the alert, Overview and
	// the export (D509, D511).
	UnknownFailures *unexpected.Recorder
	// FailedFiles gathers the admin's list of files that failed (D583); nil lists none.
	FailedFiles *failedfiles.Lister
	// ProblemReports keep the problem reports people make, for the admin to download (D524).
	ProblemReports *problemreport.Keeper
	// Rescans are an admin's rescans of every library of films or series, of one, or of one film or
	// series (D357).
	Rescans *identify.Rescans
	// Libraries is what an admin does with libraries: create, list, scan, and the scanner view.
	Libraries *library.Admin
	// Browser is what a person browses and searches.
	Browser *library.Browser
	// SystemVideos keeps the server's own videos, found by what they are (D435).
	SystemVideos *systemvideos.Service
	// Artwork serves the images titles show.
	Artwork *artwork.Service
	// Trickplay serves the scrub bar's pictures of each video made so far (trickplay.md section 5).
	Trickplay *trickplay.Service
	// Playback decides how a file plays and says where its bytes are.
	Playback *playback.Service
	// Chunks are a playback's film cut into chunks at each quality, made on request (D247 §10).
	Chunks *chunks.Service
	// Subtitles lists the subtitles a person can fetch for a file (D224).
	Subtitles *subtitles.Service
	// Together holds the Watch Together sessions, in memory (D119).
	Together *together.Hub
	// Live is which of each person's devices are connected now, and the casts between them (D337).
	Live *live.Registry
	// Reachability checks the server's public name and voice relay from outside in (D243 §7).
	Reachability *reachability.Checker
	// Discovery keeps the core enrolled with its discovery, which an admin connects and leaves (D273).
	Discovery *discovery.Service
	// Releases says what the server knows of releases newer than its own, from its discovery
	// (security-updates.md); nil knows of none.
	Releases Releases
	// Installation is this build and how it was installed, which the Update page's steps name.
	Installation Installation
	// Network keeps the house's network settings the Network page sets (D462 §2); nil when the config
	// file alone sets them.
	Network NetworkSettings
	// Restart stops the server so its container's restart policy starts it again, once the request
	// asking is answered; nil when nothing would start it again.
	Restart func()
	// ExitForRestore ends the server's run once a restore is asked over the web and answered
	// (file-picker.md §9.3): a stop its restart policy starts again when RestoreRestartsBySelf, a halt
	// otherwise. Nil does neither, and the order waits for the next start.
	ExitForRestore func()
	// RestoreRestartsBySelf is whether something starts the server again after ExitForRestore; false
	// halts it, answering only /health until a person starts it again.
	RestoreRestartsBySelf bool
	// PortMapping says what the home router opened for the discovery's addresses (D273 §7).
	PortMapping *portmap.Service
	// Relay hands Watch Together's members their voice relay credentials; nil serves none (D243 §8).
	Relay *turn.Issuer
	// OwnRelay is the household's own relay, which the Remote access page pairs (the household relay
	// plan's §5); nil keeps none.
	OwnRelay *ownrelay.Service
	// Backups makes and lists the backups of the server's persistent directory (D242 §5).
	Backups *backup.Service
	// ResourceUse is what the core and each node used of their machines, recorded each minute.
	ResourceUse *resourceuse.Recorder
	// Preferences keeps a person's own choices, which hold in every file (D230).
	Preferences *preferences.Service
	// NodeBytes reads a file's bytes from its node.
	NodeBytes NodeBytes
	// Interest is what each session looks at, which orders the work (D324).
	Interest *interest.Register
	// Waits say how long the work a viewer waits on will take (D324 §6).
	Waits *waits.Estimator
	// Jobs is the one work queue, the one whose runners run the jobs, for the job view, cancel and
	// the destinations that are down.
	Jobs *jobs.Queue
	// Trakt is each person's own link to their Trakt account (D610); nil where it is not wired.
	Trakt *trakt.Links
	// Providers are each outside host's provider service, for This machine (D231 §5).
	Providers []*providers.Service
	// NodeReports is what each connected node said about itself, for the admin to see.
	NodeReports NodeReports
	// NodeWork is what the core saw of the work it gave each node, for This machine.
	NodeWork NodeWork
	// System is what This machine shows of the server itself (D225).
	System System
	// ConfigFileKeys is the config file's keys as the server runs with them, for /config to show.
	ConfigFileKeys []ConfigFileKey
	// Clock is the server's time: how long an answer is kept for a repeat of its Idempotency-Key.
	Clock clock.Clock
	// Strangers takes what pages with no grant report (D590 §3, D591): NewStrangers makes it.
	Strangers *strangerreport.Taker
	// PathScans scan the paths an outside tool says changed (D619): the scan schedule.
	PathScans PathScans
	// ScanCalls holds each address to its limit of requests for scans (D619 §5).
	ScanCalls *auth.CallLimiter
}

// Installation is this build and how it was installed: what the Update page's steps to update name,
// and what the network settings may change.
type Installation struct {
	// Version is this build's, and PublishedImage the repository its releases are published in,
	// which an update's command installs from (D314).
	Version        string
	PublishedImage string
	// Route is how the server was installed, "script" or a compose file's route, as its deployment
	// wrote in its config; empty when unknown (D450 §2).
	Route string
	// Directory is the folder on the server's machine the install script installed it in, as its
	// deployment wrote in its config, which the update's command names; empty when unknown.
	Directory string
	// ComposeFile is the version of the compose file that started the server and the newest, from
	// its config and this build (D461 §3).
	ComposeFile ComposeFile
	// ImageTag is the image tag the compose file runs, a pinned one said on the Update page (D462
	// §10.7); empty when no compose file started it.
	ImageTag string
	// IsDatabaseUsableBy is whether the database, as it stands, is usable by a release that runs schema,
	// so that going back to it needs no restore (D852 §3); nil when unknown, when a restore is said to
	// be needed.
	IsDatabaseUsableBy func(schema int) bool
}

// Server is the API. It answers /health from the moment it exists, and everything else once Ready
// has handed it its dependencies; until then those answer "migrating".
type Server struct {
	// namedClientOrigin is the client origin a test names in place of the discovery's (crossOrigin).
	namedClientOrigin atomic.Pointer[string]
	// namedLoaderOrigin is the loader origin a test names in place of the discovery's (crossOrigin).
	namedLoaderOrigin atomic.Pointer[string]
	// clientManifest is the manifest of the client this binary serves (SetClientManifest).
	clientManifest []byte
	// clientPage is that client's page, index.html, as "/" serves it (SetClientPage).
	clientPage []byte
	// compatStatement and compatWords are what ServeCompat answers compat.Path with, which the start
	// request answers too (D723 §1); nil before ServeCompat.
	compatStatement *compat.Statement
	compatWords     compat.Words
	// compatAskers counts the askers of compat.Path and of the start by version, role and release.
	compatAskers compat.Askers

	humaAPI      huma.API
	mux          *http.ServeMux
	logger       *slog.Logger
	health       health
	dependencies atomic.Pointer[Dependencies]
	// clientScript is the served web client's script, set before the server serves.
	clientScript string
	// home is the rule of where an admin administers from (SetHome; D297 §6, D452); none until named.
	homeRule atomic.Pointer[home.Rule]
	// thisMachinePort is the port only the server's own machine reaches, 0 for none
	// (SetThisMachinePort; D334 §4).
	thisMachinePort atomic.Int32
	// awayPort is the HTTPS port meant for the internet alone, a request on which is away, 0 for none
	// (SetAwayPort; D593 §2).
	awayPort atomic.Int32
	// homePortExposed is whether the discovery's outside probe last came in by the house's HTTPS or
	// plain port, not the away port, so that the router forwards the internet there and no address
	// counts as at home (judgeTheHomePort; D593 §5). In memory alone, false at start.
	homePortExposed atomic.Bool
	// scanAsks is what the outside tools' requests for scans said, for Overview (D619 §6).
	scanAsks scanAsks
	// addressAtHome is the address at home a request teaches, and the ports that teach it
	// (SetAddressAtHome; D452 §3, §4); none until named.
	addressAtHome atomic.Pointer[addressAtHome]
	// rtc answers WebRTC offers; nil takes none (SetRTC).
	rtc *rtcapi.Server
	// answers are the answers kept for repeats of an Idempotency-Key (D244 §4).
	answers idempotentAnswers
	// togetherSilence is how long a Watch Together device may send nothing, in nanoseconds:
	// silenceLimit, which a test shortens.
	togetherSilence atomic.Int64
	// liveSilence is how long a device's live socket may send nothing, in nanoseconds:
	// liveSilenceLimit, which a test shortens.
	liveSilence atomic.Int64
	// togetherRefusals are the Watch Together links refused, checked or joined by, said at debug one
	// line a minute at most across the process (logTogetherRefusal; D780 §3).
	togetherRefusals slogx.Failing
	// deviceNetworks are the networks each device was last seen at (D850 §3).
	deviceNetworks deviceNetworks
	// haltedForRestore is whether the server answers only /health, halted for a restore
	// (HaltForRestore).
	haltedForRestore atomic.Bool
}

// documentConfig is the API's configuration as its document says it: its description and who may
// call each operation (declareCallers). Its schemas are the given ones, built and opened by an
// earlier server, or new ones when there are none.
func documentConfig(schemas huma.Registry) huma.Config {
	config := huma.DefaultConfig("Orpheum", documentVersion)
	if schemas != nil {
		config.Components.Schemas = schemas
	}
	config.DocsPath = "" // the docs page loads scripts from a CDN; the document itself is served
	config.CreateHooks = nil
	config.Info.Description = "The Orpheum media server's client API (cut-a §5). Errors have one shape: " +
		"an object whose error holds a code, a message and, where the code has one, a detail." +
		openDescription
	declareCallers(&config)
	config.Formats = strictJSONFormats()
	return config
}

// strictJSONFormats are the body formats the API reads and writes: JSON, read strictly (D456), so a
// body with a key said twice or naming a field in another case is refused, never half-read. A new
// map: huma's DefaultFormats is shared by every API in the process.
func strictJSONFormats() map[string]huma.Format {
	strict := huma.Format{Marshal: huma.DefaultJSONFormat.Marshal, Unmarshal: strictjson.Unmarshal}
	return map[string]huma.Format{"application/json": strict, "json": strict}
}

// NewServer builds the API and registers every operation. UseErrorShape must have been called.
func NewServer(logger *slog.Logger) *Server {
	var first *Server
	builtSchemas.once.Do(func() {
		first = newServer(logger, nil)
		builtSchemas.registry = first.humaAPI.OpenAPI().Components.Schemas
	})
	if first != nil {
		return first
	}
	return newServer(logger, sharedSchemas{builtSchemas.registry})
}

// builtSchemas is the schemas of the first server's document, which every later server in the
// process shares: each registers the same operations, so each would build the same schemas again,
// most of the cost of building a server. After the first server is built, nothing writes to them.
//
//nolint:gochecknoglobals // built once a process and shared by every later server: a server cannot share it otherwise
var builtSchemas struct {
	once     sync.Once
	registry huma.Registry
}

// sharedSchemas is the first server's schemas as a later server holds them. Making an API on
// huma's own kind of registry writes the API's configuration into it, which every later server
// would do at once; huma does not recognise this kind, so it writes nothing. Its registry
// configuration then reads as huma's default, which is the one documentConfig keeps.
type sharedSchemas struct{ huma.Registry }

// MarshalJSON writes the schemas as huma's own registry does: by name.
func (schemas sharedSchemas) MarshalJSON() ([]byte, error) {
	written, err := json.Marshal(schemas.Map())
	if err != nil {
		return nil, fmt.Errorf("writing the shared schemas: %w", err)
	}
	return written, nil
}

// newServer builds the API on the given schemas, built and opened by an earlier server, or on new
// ones when there are none.
func newServer(logger *slog.Logger, schemas huma.Registry) *Server {
	config := documentConfig(schemas)
	mux := http.NewServeMux()
	server := &Server{mux: mux, logger: logger.With("component", "api")}
	server.storeSilenceLimits()
	config.Transformers = append(config.Transformers, server.logErrorAnswer)
	server.humaAPI = humago.NewWithPrefix(mux, Prefix, config)
	server.health.status = StatusStarting
	server.registerHealth()
	server.registerSetupAndAuth()
	server.registerSettings()
	server.registerSecrets()
	server.registerIdentification()
	server.registerLibraries()
	server.registerBrowsing()
	server.registerArt()
	server.registerSystem()
	server.registerBackups()
	server.registerRestore()
	server.registerFilingReports()
	server.registerNeedsAttention()
	server.registerUnknownFailures()
	server.registerProblemReports()
	server.registerClientSettings()
	server.registerPlayback()
	server.registerPreferences()
	server.registerReport()
	server.registerWhatPagesLog()
	server.registerLeave()
	server.registerHome()
	server.registerUsers()
	server.registerInvitations()
	server.registerDevices()
	server.registerPairing()
	server.registerUser()
	server.registerRoles()
	server.registerTogether()
	server.registerReachability()
	server.registerDiscovery()
	server.registerRTC()
	mux.HandleFunc("GET "+socketPath, server.serveTogetherSocket)
	server.registerJobs()
	// Every route above is more specific than these, so they answer only what none of them does.
	mux.HandleFunc(Prefix, answerNoSuchRoute)
	mux.HandleFunc(Prefix+"/", answerNoSuchRoute)
	openResponses(server.humaAPI.OpenAPI(), schemas == nil)
	return server
}

// storeSilenceLimits sets how long a device may send nothing on each socket, which a test shortens.
func (server *Server) storeSilenceLimits() {
	server.togetherSilence.Store(int64(silenceLimit))
	server.liveSilence.Store(int64(liveSilenceLimit))
}

// registerWhatPagesLog registers what pages send for the server's log alone: a page's failure, and
// what a lab page measured on a device.
func (server *Server) registerWhatPagesLog() {
	server.registerClientProblems()
	server.registerStrangerProblems()
	server.registerScanPaths()
	server.registerClientPaths()
	server.registerAirPlay()
	server.registerSystemVideos()
}

// registerBrowsing registers a list's titles and a library browsed on its own (D349): films,
// series and other videos, and an other library's folders.
func (server *Server) registerBrowsing() {
	server.registerBrowse()
	server.registerItemList()
	server.registerItem()
	server.registerPeople()
	server.registerLibraryBrowsing()
}

// Handler is the HTTP handler to serve: the API, a POST with an Idempotency-Key answered once, a
// GET's JSON or playlist answer tagged and answered 304 when unchanged (D891 §3), every answer
// naming the web client this server serves (ClientScriptHeader) and its request's ID
// (RequestIDHeader).
func (server *Server) Handler() http.Handler {
	return identifyingRequests(server.haltingForRestore(server.forAPerson(server.markingHome(server.loggingSlow(
		server.crossOrigin(server.namingClient(server.idempotent(server.pacedMedia(
			server.loggingAirPlay(server.etagging(server.compressing(server.mux))))))))))))
}

// forAPerson marks every request as one a person waits on: its writes take the database's writer
// before background work's (D303, DL11). A GET or a HEAD is marked as only reading too, and the
// store reports a write one makes (DL10).
func (server *Server) forAPerson(next http.Handler) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		ctx := waiting.ForAPerson(request.Context())
		if request.Method == http.MethodGet || request.Method == http.MethodHead {
			ctx = waiting.ForAReader(ctx)
		}
		next.ServeHTTP(writer, request.WithContext(ctx))
	})
}

// ClientScriptHeader names, on every answer, the script of the web client this server serves: a
// page running another, older one, left open across an update, reloads itself when it can (the
// owner, 2026-10-08: "Maybe the client should send its version and then force a reload if there's
// a mismatch?"; a host's tab kept running a fixed bug). Absent while the server serves no client.
const ClientScriptHeader = "X-Orpheum-Client"

// SetClientScript is the name of the web client's script the server serves (webclient.ScriptName).
func (server *Server) SetClientScript(name string) {
	server.clientScript = name
}

// namingClient names the served client's script on every answer next serves.
func (server *Server) namingClient(next http.Handler) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		if server.clientScript != "" {
			writer.Header().Set(ClientScriptHeader, server.clientScript)
		}
		next.ServeHTTP(writer, request)
	})
}

// Mux is the router, for the composition root to mount debug endpoints beside the API.
func (server *Server) Mux() *http.ServeMux {
	return server.mux
}

// OpenAPI is the generated document (D85).
func (server *Server) OpenAPI() *huma.OpenAPI {
	return server.humaAPI.OpenAPI()
}

// Ready hands the API its dependencies and reports ready.
func (server *Server) Ready(dependencies Dependencies) {
	server.dependencies.Store(&dependencies)
	server.SetStatus(StatusReady, "")
}

// readyDependencies returns the dependencies, or the "migrating" error while there are none.
func (server *Server) readyDependencies() (*Dependencies, error) {
	dependencies, notReady := server.dependenciesOrNotReady()
	if notReady != nil {
		return nil, notReady
	}
	return dependencies, nil
}

// dependenciesOrNotReady is readyDependencies for a handler outside huma, which writes the error
// itself (writeErrorAnswer).
func (server *Server) dependenciesOrNotReady() (*Dependencies, *Error) {
	dependencies := server.dependencies.Load()
	if dependencies == nil {
		status, detail, _ := server.currentHealth()
		return nil, newError(http.StatusServiceUnavailable, CodeMigrating,
			"the server is "+string(status)+" and will answer shortly; "+detail)
	}
	return dependencies, nil
}

// bearerToken takes the credential from an Authorization header. The credential travels in a
// header, never in a URL (D154).
func bearerToken(header string) string {
	token, found := strings.CutPrefix(header, "Bearer ")
	if !found {
		return ""
	}
	return strings.TrimSpace(token)
}

// requireSignedIn authenticates a request's Authorization header and returns the dependencies
// and who signed in, or the error to answer with. A guest receiver's session is refused: it signs
// in for its cast's routes alone (requireSignedInOrGuest; D465 §2).
func (server *Server) requireSignedIn(
	ctx context.Context, authorization string,
) (*Dependencies, auth.Principal, error) {
	dependencies, principal, err := server.requireSignedInOrGuest(ctx, authorization)
	if err != nil {
		return nil, auth.Principal{}, err
	}
	if principal.IsGuestReceiver() {
		return nil, auth.Principal{}, errGuestReceiver
	}
	return dependencies, principal, nil
}

// errGuestReceiver is a guest receiver's session at a route of a person's: it may receive its cast and
// play its films, and nothing else (D465 §2). Its words name no kind of device: a guest receiver is a
// Google Cast device (D465) or any device whose code was answered by casting to it (D469).
var errGuestReceiver = newError(http.StatusForbidden, CodeForbidden,
	"this device is signed in for one cast alone")

// requireSignedInOrGuest is requireSignedIn that takes a guest receiver's session too, for a route its
// cast needs (D465 §2); its handler holds the guest to that cast.
func (server *Server) requireSignedInOrGuest(
	ctx context.Context, authorization string,
) (*Dependencies, auth.Principal, error) {
	signedIn, err := server.signedInOrGuestUnsaid(ctx, authorization)
	signedIn.sayRefused()
	return signedIn.dependencies, signedIn.principal, err
}

// unsaidSignIn is who a request signed in as, or the saying of its session's refusal, left to its
// route to call (sayRefused).
type unsaidSignIn struct {
	dependencies *Dependencies
	principal    auth.Principal
	refused      func()
}

// sayRefused says the request's session was refused, where it was.
func (signIn unsaidSignIn) sayRefused() {
	if signIn.refused != nil {
		signIn.refused()
	}
}

// signedInOrGuestUnsaid is requireSignedInOrGuest that leaves the refusal of a session unsaid, for a
// route that also takes a Watch Together viewer's membership credential, which is no session, to say
// only where the credential is no viewer's either. A guest's own requests were each said as a refused
// session (the phase 3b walk, 2026-12-08).
func (server *Server) signedInOrGuestUnsaid(ctx context.Context, authorization string) (unsaidSignIn, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return unsaidSignIn{}, err
	}
	token := bearerToken(authorization)
	principal, err := dependencies.Auth.Authenticate(ctx, token)
	if err != nil {
		refused := func() { server.noteSessionRefused(ctx, token, err) }
		return unsaidSignIn{refused: refused}, server.authError(ctx, "authenticate", err)
	}
	rtcapi.NoteClient(ctx, principal.UserID, principal.DeviceID)
	server.noteDeviceSeen(ctx, dependencies, principal)
	return unsaidSignIn{dependencies: dependencies, principal: principal}, nil
}

// The reasons a request is not signed in, in authRequired's detail, so a client can tell the
// person why (cut-a §5.2): a session that was ended, one that lapsed, or none.
const (
	ReasonSessionEnded   = "sessionEnded"
	ReasonSessionExpired = "sessionExpired"
	ReasonNoSession      = "noSession"
)

// notSignedInError is authRequired with why.
func notSignedInError(err error) *Error {
	reason, message := ReasonNoSession, "sign in first"
	switch {
	case errors.Is(err, auth.ErrSessionEnded):
		reason, message = ReasonSessionEnded, "this device was signed out: removed, or signed out from another device"
	case errors.Is(err, auth.ErrSessionExpired):
		reason, message = ReasonSessionExpired, "this device's session lapsed after going unused"
	}
	return newDetailedError(http.StatusUnauthorized, message, SignedOutDetailBody{Reason: reason})
}

// The outcomes the refusal lines say, under outcome, a key a problem report keeps as it is: a
// closed set the code chooses (the logging audit of 2026-12-01, A3).
const (
	outcomeSessionEnded   = ReasonSessionEnded
	outcomeSessionExpired = ReasonSessionExpired
	outcomeUnknownSession = "unknownSession"
	outcomeBadCredentials = "badCredentials"
	outcomeRateLimited    = "rateLimited"
	outcomeBadInvitation  = "badInvitation"
	outcomeWrongPassword  = "wrongPassword"
	outcomeWrongSetupCode = "wrongSetupCode"
)

// noteSessionRefused says, at info, that a session token a request presented was not accepted, and
// why, as a closed outcome: ended, lapsed, or not a session at all. A request that presents none, a
// signed-out page's, is not said: it is no refusal, and would flood the log. The token is never said.
func (server *Server) noteSessionRefused(ctx context.Context, token string, err error) {
	if token == "" || !errors.Is(err, auth.ErrNotAuthenticated) {
		return
	}
	outcome := outcomeUnknownSession
	switch {
	case errors.Is(err, auth.ErrSessionEnded):
		outcome = outcomeSessionEnded
	case errors.Is(err, auth.ErrSessionExpired):
		outcome = outcomeSessionExpired
	}
	server.logger.InfoContext(ctx, "a session was not accepted",
		slogx.EventKey, "sessionRefused", "outcome", outcome)
}

// signInRefusal is the outcome a refused sign-in, password change, setup or invitation is said with,
// and whether err is one. A refusal names no one: the name and the password typed, the invitation
// and the setup code are never said, and no user is known for a credential that matched none.
func signInRefusal(err error) (string, bool) {
	switch {
	case errors.Is(err, auth.ErrBadCredentials):
		return outcomeBadCredentials, true
	case errors.Is(err, auth.ErrRateLimited), errors.Is(err, auth.ErrTooManyPasswordChecks),
		errors.Is(err, auth.ErrTooManySetupCodes):
		return outcomeRateLimited, true
	case errors.Is(err, auth.ErrBadInvitation):
		return outcomeBadInvitation, true
	case errors.Is(err, auth.ErrWrongPassword):
		return outcomeWrongPassword, true
	case errors.Is(err, auth.ErrWrongSetupCode):
		return outcomeWrongSetupCode, true
	}
	return "", false
}

// noteSignInRefused says, at info, that err refused a sign-in or a like credential, and why.
func (server *Server) noteSignInRefused(ctx context.Context, action string, err error) {
	if outcome, isRefusal := signInRefusal(err); isRefusal {
		server.logger.InfoContext(ctx, "a sign-in was refused", slogx.EventKey, "signInRefused",
			"action", action, "outcome", outcome)
	}
}

// authError maps the auth package's refusals to API errors. Every handler that calls auth answers
// through it, so a refusal always leaves with one code and one message.
func (server *Server) authError(ctx context.Context, action string, err error) error {
	server.noteSignInRefused(ctx, action, err)
	switch {
	case errors.Is(err, auth.ErrNotAuthenticated):
		return notSignedInError(err)
	case errors.Is(err, auth.ErrBadCredentials):
		return newError(http.StatusUnauthorized, CodeAuthRequired, "the name or password is wrong")
	case errors.Is(err, auth.ErrRateLimited):
		return newError(http.StatusTooManyRequests, CodeRateLimited, "too many failed sign-ins; wait and try again")
	case errors.Is(err, auth.ErrWrongPassword):
		return newError(http.StatusForbidden, CodeForbidden, "the current password is wrong")
	case errors.Is(err, auth.ErrWrongSetupCode):
		return newError(http.StatusForbidden, CodeForbidden,
			"the setup code is wrong; it is in the server's log, or run `orpheum setup-code`")
	case errors.Is(err, auth.ErrSetupComplete):
		return newError(http.StatusConflict, CodeConflict, "setup is already complete; sign in instead")
	case errors.Is(err, auth.ErrNameTaken):
		return newError(http.StatusConflict, CodeConflict, "someone already has that name")
	case errors.Is(err, auth.ErrBadName):
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.name", auth.ErrBadName.Error())
	case errors.Is(err, auth.ErrNoUser):
		return newError(http.StatusNotFound, CodeNotFound, "no such person")
	case errors.Is(err, auth.ErrNoOwnLink):
		return newError(http.StatusNotFound, CodeNotFound, "you have no link of your own")
	case errors.Is(err, auth.ErrRemoveSelf):
		return newError(http.StatusConflict, CodeConflict, auth.ErrRemoveSelf.Error())
	case errors.Is(err, auth.ErrNoDevice):
		return newError(http.StatusNotFound, CodeNotFound, "no such device")
	}
	for _, refusal := range []func(error) *Error{
		linkRefusal, roleRefusal, pairingRefusal, handOffRefusal, guestRefusal, passwordChecksRefusal,
		setupCodesRefusal,
	} {
		if refused := refusal(err); refused != nil {
			return refused
		}
	}
	return server.logInternalError(ctx, action, err)
}

// linkRefusal is the API's error for a link that no longer works, or nil for another error: the one
// an invitation was used by is linkUsed, so its person is sent to sign in, and any other is
// authRequired, unknown, cancelled, replaced and expired alike.
func linkRefusal(err error) *Error {
	switch {
	case errors.Is(err, auth.ErrLinkUsed):
		return newError(http.StatusGone, CodeLinkUsed, "this link was used to make an account; sign in instead")
	case errors.Is(err, auth.ErrBadInvitation):
		return newError(http.StatusUnauthorized, CodeAuthRequired, auth.ErrBadInvitation.Error())
	}
	return nil
}

// roleRefusal is the API's error for auth's refusal of a change to a role, or nil for another.
func roleRefusal(err error) *Error {
	switch {
	case errors.Is(err, auth.ErrNoNote):
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.adminNote", auth.ErrNoNote.Error())
	case errors.Is(err, auth.ErrNoInvitation):
		return newError(http.StatusNotFound, CodeNotFound, auth.ErrNoInvitation.Error())
	case errors.Is(err, auth.ErrInvitationUsed):
		return newError(http.StatusConflict, CodeConflict, auth.ErrInvitationUsed.Error())
	case errors.Is(err, auth.ErrNoRole):
		return newError(http.StatusNotFound, CodeNotFound, "no such role")
	case errors.Is(err, auth.ErrRoleNameTaken):
		return newError(http.StatusConflict, CodeConflict, "another role already has that name")
	case errors.Is(err, auth.ErrBadRole):
		return invalidRequestAt(http.StatusBadRequest, "body", err.Error())
	case errors.Is(err, auth.ErrNoLibraryToGive):
		return invalidRequestAt(http.StatusBadRequest, "body.libraries", err.Error())
	case errors.Is(err, auth.ErrBuiltinRole):
		return newError(http.StatusConflict, CodeConflict, auth.ErrBuiltinRole.Error())
	case errors.Is(err, auth.ErrRoleHeld):
		return newError(http.StatusConflict, CodeConflict, auth.ErrRoleHeld.Error())
	}
	return nil
}

// requireAdmin is requireSignedIn for an administrator, who is read from the database as they stand
// (principalNow), not from memory: a demoted administrator or an ended session is refused at once
// (D893 §2).
func (server *Server) requireAdmin(ctx context.Context, authorization string) (
	*Dependencies, auth.Principal, error,
) {
	dependencies, principal, err := server.requireSignedIn(ctx, authorization)
	if err != nil {
		return nil, principal, err
	}
	if principal, err = server.principalNow(ctx, dependencies, authorization); err != nil {
		return nil, principal, err
	}
	if !principal.IsAdmin() {
		return nil, principal, newError(http.StatusForbidden, CodeForbidden, "only an administrator may do this")
	}
	// Administering is from the house alone, unless the admin chose otherwise (D297 §6, D302).
	if !server.administersHere(ctx, principal) {
		return nil, principal, newError(http.StatusForbidden, CodeForbidden,
			"administering works only from the server's own network for now: open it at home"+
				server.thisMachineHint())
	}
	return dependencies, principal, nil
}

// principalNow is who the request's session belongs to as the database has it now, its person and
// their role, not memory's copy: the one way a request that needs an administrator learns whether it
// has one (D893 §2). Such requests are rare, so the read costs nothing worth keeping.
func (server *Server) principalNow(
	ctx context.Context, dependencies *Dependencies, authorization string,
) (auth.Principal, error) {
	principal, err := dependencies.Auth.AuthenticateFromDatabase(ctx, bearerToken(authorization))
	if err != nil {
		return auth.Principal{}, server.authError(ctx, "authenticate an administrator", err)
	}
	return principal, nil
}

// requireAccountManager is requireSignedIn for a session that may change the account's security: its
// password, its devices, and the codes it enters for others. A device a code activated may not
// (D292 §4; the security audit's A11).
func (server *Server) requireAccountManager(ctx context.Context, authorization string) (
	*Dependencies, auth.Principal, error,
) {
	dependencies, principal, err := server.requireSignedIn(ctx, authorization)
	if err != nil {
		return nil, principal, err
	}
	if !principal.CanManageAccount() {
		return nil, principal, newError(http.StatusForbidden, CodeForbidden,
			"this device was activated by a code and may not change the account's security; do it on a "+
				"device signed in with the password")
	}
	return dependencies, principal, nil
}

// logInternalError logs an unexpected error and returns the generic internal error, so nothing
// about it reaches the client. A request whose client went away is no fault: it is answered as
// gone (clientGone), not as an internal error.
func (server *Server) logInternalError(ctx context.Context, action string, err error) error {
	if ctx.Err() != nil {
		// The client went away, as a player does from a segment it no longer wants: no one reads
		// the answer, and nothing failed but the asking.
		server.logger.DebugContext(ctx, "a request's client went away",
			slogx.EventKey, "requestClientGone", "action", action, "err", err)
		return clientGone()
	}
	server.logger.ErrorContext(ctx, "request failed", slogx.EventKey, "requestFailed", "action", action, "err", err)
	return newError(http.StatusInternalServerError, CodeInternal, "internal error")
}

// AuthorizationHeader is embedded by every signed-in operation's input. Huma reads the header for
// the handler, but the document leaves it out: the operation's security says it, a session's or a
// membership's bearer token (D425 §6).
type AuthorizationHeader struct {
	Authorization string `doc:"Bearer <session token>" header:"Authorization" hidden:"true"`
}
