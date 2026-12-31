// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/artwork"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/backup"
	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/events"
	"github.com/kstenerud/orpheum/internal/core/failedfiles"
	"github.com/kstenerud/orpheum/internal/core/identify"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/interest"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/core/preferences"
	"github.com/kstenerud/orpheum/internal/core/providers/opensubtitles"
	"github.com/kstenerud/orpheum/internal/core/providers/trakt"
	"github.com/kstenerud/orpheum/internal/core/readthrough"
	"github.com/kstenerud/orpheum/internal/core/repeats"
	"github.com/kstenerud/orpheum/internal/core/resourceuse"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/subtitles"
	"github.com/kstenerud/orpheum/internal/core/systemvideos"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/core/trickplay"
	"github.com/kstenerud/orpheum/internal/core/unexpected"
	"github.com/kstenerud/orpheum/internal/core/waits"
	"github.com/kstenerud/orpheum/internal/platform/build"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
	"github.com/kstenerud/orpheum/internal/platform/selfuse"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/store"
)

// Parts are what the core's services are assembled over: what only the composition root can open or
// read (the stores, the settings seeded at start, the secret key, the clock, the randomness, the
// log, this build), where the outside hosts answer, and, for a test, its fakes of what reaches a node
// or another host, each nil in production, which assembles the core's own (D351 §3).
type Parts struct {
	Database    *store.Database
	Cache       *store.Cache
	Directories *instancedir.Directories
	// Settings are the server's settings, seeded before anything reads one (D201).
	Settings *settings.Service
	// SecretKey seals the secrets (D194 §4).
	SecretKey secrets.Key
	// KeySalt is the core's key salt (identity.LoadOrMakeKeySalt), which each person's away-from-home
	// key is salted by (D527 §2.2).
	KeySalt []byte
	// SetupCodes keep the setup code a server with no users is set up by (D242 §3).
	SetupCodes auth.SetupCodes
	// BackupCopies is the folder outside the instance each backup is copied to, with the server's
	// keys (the owner, 2026-11-30); nil for none, as every deployment but Windows's (D594).
	BackupCopies *instancedir.BackupCopies
	Clock        clock.Clock
	// Random is every service's randomness: tokens, keys, nonces, and the job queue's jitter unless
	// Jitter is given.
	Random io.Reader
	// Jitter is the job queue's alone; nil is Random. A test's makes every wait exact.
	Jitter io.Reader
	Logger *slog.Logger
	// Build is what this binary was built from: the outbound client names it to other hosts, and a
	// filing report its version.
	Build build.Provenance
	// Recent is the core process's recent log, kept at every level for a problem report (D524 §3);
	// nil keeps none, and a report says so.
	Recent *slogx.Recent
	// StartID names this start of the server, at random: a failure of unknown cause kept under an
	// earlier one is tried once more at this start (D511 §4).
	StartID string
	// TMDBBaseURL and TMDBImagesBaseURL are where TMDB answers and serves its images
	// (tmdb.BaseURL and tmdb.ImageBaseURL, or a test's fake); OpenSubtitlesBaseURL is where
	// OpenSubtitles answers; TraktBaseURL is where Trakt does (trakt.BaseURL, or a test's fake) and
	// TraktSignInBaseURL where its OAuth routes are (trakt.SignInBaseURL, or the fake).
	TMDBBaseURL, TMDBImagesBaseURL, OpenSubtitlesBaseURL, TraktBaseURL, TraktSignInBaseURL string

	// Nodes is a test's fake of the node channel; nil is the core's own, nodes.Service, which a node
	// dials (NodeChannel).
	Nodes Nodes
	// NodeBytes is a test's fake of the node's bytes; nil reads them over the core's own node
	// channel's byte socket. A faked Nodes needs it faked too.
	NodeBytes api.NodeBytes
	// ScanRequests is a test's fake of how an admin asks for a scan; nil is the core's own scans.
	ScanRequests library.ScanRequests
	// FileReads is a test's fake of how a play has a file not yet read taken first; nil is the
	// core's own scans.
	FileReads playback.FileReads
	// Subtitler is a test's fake of OpenSubtitles; nil is OpenSubtitles at OpenSubtitlesBaseURL.
	Subtitler subtitles.Subtitler
	// Metadata are a test's fake metadata providers; nil is TMDB at TMDBBaseURL.
	Metadata identify.Providers
	// ReadOwnUse is a test's fake of what the core reads of its own use of its machine; nil is
	// selfuse.Read.
	ReadOwnUse func() (selfuse.Sample, error)
	// Raises are a test's raises, by which the kinds that choose their files by them want each
	// file's work; the zero Set is raises.json's, the server's.
	Raises raises.Set
}

// Services are the core's services, assembled: the API's dependencies, and what the composition root
// runs: the node channel it listens with, the job queue's runners and sweeps (Runners, Sweeps), and
// the loops beside them.
type Services struct {
	// events is the one bus the core's notices go through, its listeners subscribed here alone and
	// sealed as Build ends (D621).
	events *events.Bus
	// API is what the API answers with. Its caller adds what the config alone makes: the discovery,
	// the port mapping, the reachability check, the voice relay, This machine's facts and the
	// config file's keys.
	API api.Dependencies
	// NodeChannel is the core's side of the node channel, which each node dials; nil when a test
	// faked the nodes.
	NodeChannel *nodes.Service
	// OutboundClient is the one client every call to another host goes through, sharing one
	// transport and its connections.
	OutboundClient *http.Client
	// Queue is the one job queue.
	Queue *jobs.Queue
	// Exchanges give node jobs to nodes, and resolve each by its node's word (D234 §7).
	Exchanges *nodes.Exchanges
	// Scans run the scans of the nodes' roots: a listing, then the batches it leaves (D240).
	Scans *library.Scans
	// Interest orders the work by what people play and look at (D324).
	Interest *interest.Raiser
	// ReadThrough reads each video through, for its sounds' loudness and its picture's timeline
	// (D226, D247 §10).
	ReadThrough *readthrough.Service
	// Trickplay makes the scrub bar's pictures of each video, in the background (trickplay.md).
	Trickplay *trickplay.Service
	// Certificates renew the HTTPS certificates; the composition root, which makes them from its
	// config, sets them before the runners start. Nil holds none.
	Certificates Certificates
	// UnknownFailures keep the failures of unknown cause, and say which kinds raise the alert
	// (D509, D511).
	UnknownFailures *unexpected.Recorder

	clock     clock.Clock
	settings  *settings.Service
	pass      *identify.Pass
	matcher   *identify.Matcher
	chooser   *identify.Chooser
	refresher *identify.Refresher
	// rescans are an admin's rescans: a scan, then a match again of every film and series in its
	// scope (D357).
	rescans *identify.Rescans
	artwork *artwork.Service
	// chunks cuts films into chunks made on request, run by run (D247 §10).
	chunks *chunks.Service
	// playback plays files, and counts what its players need of the server's upload (D286 §5).
	playback *playback.Service
	// subtitles has a played video's subtitles made and fetches them on request (D217 §6, D224).
	subtitles *subtitles.Service
	// subtitler fetches subtitles on request (D224).
	subtitler subtitles.Subtitler
	// nodes is the node channel as the services ask it: NodeChannel, or a test's fake.
	nodes Nodes
	// ingester stores each scan's batches, and hands each scanned library to identification.
	ingester *library.Ingester
	// scanSchedule asks for the scans libraries that notice changes by themselves are due (D27,
	// D272 §1).
	scanSchedule *library.ScanSchedule
	// copies confirms the files found at a second place that are copies of one found before (D363 §2).
	copies *library.Copies
	// fieldSamples samples a playing film for fields (D676).
	fieldSamples *library.FieldSamples
	// probeReads reads a file's probe again outside a scan, from the output kept of it (D868 §2).
	probeReads *library.ProbeReads
	// repeats finds the intro and credits a season's episodes share by their sound (D101, D115).
	repeats *repeats.Detector
	// systemVideos keeps the server's own videos in the hidden system library (D435).
	systemVideos *systemvideos.Service
	// backups makes the backups, scheduled and asked for, and prunes them (D243 §11).
	backups *backup.Service
	// providerServices are each outside host's provider service, which every call to it asks
	// first (D231 §5): TMDB's API, TMDB's image server and OpenSubtitles, in that order.
	providerServices hostProviders
	// invariants checks persistent.db's invariants, at start and daily (D303, M7).
	invariants invariantChecker
	// credentials deletes the credentials ended past their keeping, daily (D304 §6).
	credentials credentialPurger
	// removedFiles deletes the files removed past their keeping, daily (D304 §6, D306 §8).
	removedFiles removedFilePurger
	// retiredPlays deletes the plays retired past their keeping (D622 settled list).
	retiredPlays retiredPlayPurger
}

// Certificates are the HTTPS certificates the server holds, as the jobs renew them.
type Certificates interface {
	// QueueRenewal asks for the renewal of each certificate that is due, and says how many it asked
	// for.
	QueueRenewal(ctx context.Context) (int, error)
	// HandleRenew renews each certificate that is due: the renewal's job.
	HandleRenew(ctx context.Context, job jobs.Job) error
}

// ErrNoPublicName is a renewal asked of a server with no name to hold a certificate for.
var ErrNoPublicName = errors.New("the server has no public name (https.domain) and no discovery, " +
	"so no certificate to renew")

// Build assembles the core's services over parts and wires them to each other, and returns the jobs
// a stop left running to the queue. It starts nothing: the composition root runs the node channel,
// the runners and the loops.
func Build(ctx context.Context, parts Parts) (*Services, error) {
	services := &Services{
		clock: parts.Clock, settings: parts.Settings, events: events.New(parts.Logger, events.InSubscriptionOrder),
	}
	services.API = buildAccounts(ctx, parts, services.events)
	strangersFolder, strangersErr := parts.Directories.OpenStrangerReports()
	if strangersErr != nil {
		return nil, fmt.Errorf("strangers' reports: %w", strangersErr)
	}
	strangers, strangersErr := api.NewStrangers(parts.Clock, parts.Logger, strangersFolder)
	if strangersErr != nil {
		return nil, strangersErr
	}
	services.API.Strangers = strangers
	// The Watch Together sessions are made before the discovery, which finds the core by their links.
	services.API.Together = newTogether(&services.API, parts)
	if err := services.openJobs(ctx, parts); err != nil {
		return nil, err
	}
	services.openNodeWork(parts)
	if err := services.openArtwork(ctx, parts); err != nil {
		return nil, err
	}
	dependencies := &services.API
	dependencies.Chooser, dependencies.Refresher = services.chooser, services.refresher
	if err := services.openLibraries(ctx, parts); err != nil {
		return nil, err
	}
	dependencies.PathScans, dependencies.ScanCalls = services.scanSchedule, auth.NewCallLimiter(parts.Clock)
	services.rescans = identify.NewRescans(services.matcher, services.Queue, dependencies.Libraries)
	services.rescans.OnRequested(func() { services.Queue.RequestSweeps(sweepRescans) })
	dependencies.Rescans = services.rescans
	dependencies.Browser = library.NewBrowser(parts.Database, parts.Settings)
	dependencies.Browser.SetNodeConnections(services.nodes)
	services.openPlayback(parts)
	// Every rescan forgets, besides the failures to fetch that identify forgets itself, its files' failed
	// measurements, timelines and whole reads, their subtitle texts and scrub-bar pictures that could
	// not be made and the failures of unknown cause in its scope (D535 §8); a node's new FFmpeg, the
	// failures FFmpeg made of its files alone, after which the passes that make each again look (§9).
	givenUp := identify.GivenUpForgetters{
		FFmpegOfFiles: []identify.FileFailuresForgetter{
			readthrough.ForgetFailuresOfFiles, repeats.ForgetFailuresOfFiles,
		},
		OfFiles:      []identify.FileFailuresForgetter{library.ForgetHashFailuresOfFiles},
		SubtitleText: services.subtitles.ForgetTextFailures, Trickplay: services.Trickplay.ForgetFailuresOfFiles,
		UnknownFailures: services.UnknownFailures.Forget,
	}
	services.rescans.SetGivenUpForgetters(givenUp)
	services.nodes.SetFFmpegFailures(givenUp, askForTheFFmpegSweeps(services.Queue))
	services.rescans.SetMadeDiscarders(identify.MadeDiscarders{
		OfFiles: []identify.FileFailuresForgetter{
			library.DiscardHashesOfFiles, playback.DiscardOwnPicturesGivenUpOfFiles,
			failedfiles.DiscardPlayerFailuresOfFiles,
		},
	})
	dependencies.Playback, dependencies.Subtitles, dependencies.Artwork, dependencies.Chunks, dependencies.Trickplay =
		services.playback, services.subtitles, services.artwork, services.chunks, services.Trickplay
	if err := services.wireJobsInto(ctx, parts); err != nil {
		return nil, err
	}
	dependencies.NodeReports, dependencies.NodeWork = services.nodes, services.Exchanges
	if enrolment, isEnrolling := services.nodes.(api.NodeEnrolment); isEnrolling {
		dependencies.NodeEnrolment = enrolment
	}
	nodeBytes, err := services.nodeBytes(parts)
	if err != nil {
		return nil, err
	}
	dependencies.NodeBytes = nodeBytes
	dependencies.ProblemReports = services.problemReports(parts, nodeBytes)
	foldersThrough(dependencies.Libraries, nodeBytes)
	services.beforeAnyRunner(ctx, parts.Logger, parts.Raises)
	// Every listener is subscribed: none may be added once the server runs (D621 §3).
	services.events.Seal()
	return services, nil
}

// buildAccounts is the accounts and what is kept beside them: the secrets, sealed by the secret key,
// the sign-ins, a person's preferences, the backups and the filing reports.
func buildAccounts(ctx context.Context, parts Parts, bus *events.Bus) api.Dependencies {
	secretStore := secrets.NewStore(parts.Database, parts.SecretKey, parts.Clock, parts.Random, parts.Settings)
	authService := auth.NewService(parts.Database, parts.Clock, parts.Random, parts.Settings)
	// Each link keeps its secret sealed, so a person's own link can be shown to them again (K7).
	authService.SealLinksWith(secretStore)
	authService.OnSignInLimitFull(warnSignInLimitFull(ctx, parts.Logger))
	authService.OnSignInFailed(warnSignInFailed(parts.Logger))
	authService.SetKeySalt(parts.KeySalt)
	// A removed device's choices go with it, however it is removed.
	authService.ForgetWithEachDevice(preferences.ForgetPreferencesOfDevice)
	// However a session ends, auth tells it once it is committed (D621).
	authService.TellsSessionsEndedTo(bus.SessionsEnded)
	backups := backup.NewService(parts.Database, parts.Directories, parts.Clock)
	// The keys' file beside the copies is sealed by a key the secrets keep, sealed by secret.key (D861 §4).
	backups.SealKeysWith(secretStore)
	if parts.BackupCopies != nil {
		backups.KeepCopiesIn(parts.BackupCopies, func(ctx context.Context) (bool, error) {
			count, err := authService.CountUsers(ctx)
			return count > 0, err
		}, parts.Logger)
	}
	return api.Dependencies{
		Auth: authService, Settings: parts.Settings,
		Secrets: secretStore, SetupCodes: parts.SetupCodes,
		Preferences:   preferences.NewService(parts.Database, parts.Clock),
		Backups:       backups,
		FilingReports: identify.NewFilingReports(parts.Database, parts.Directories, parts.Build.Version, parts.Clock),
		Clock:         parts.Clock,
	}
}

// warnSignInLimitFull warns, once a minute at most as auth tells it, that the failed-sign-in limit is
// full and refuses sign-ins it holds no count for: only an attack from many networks fills it.
func warnSignInLimitFull(ctx context.Context, logger *slog.Logger) func() {
	return func() {
		logger.WarnContext(ctx, "the failed-sign-in limit is full, so sign-ins from places with no recent failure "+
			"are refused until its counts age out: many networks are failing sign-ins at once",
			slogx.EventKey, "signInLimitFull")
	}
}

// warnSignInFailed warns of each sign-in refused for its name or password, with the name tried and
// the address it came from, never the password (D861 §5).
func warnSignInFailed(logger *slog.Logger) func(ctx context.Context, name, address string) {
	return func(ctx context.Context, name, address string) {
		logger.WarnContext(ctx, "a sign-in failed: the name or the password was wrong",
			slogx.EventKey, "signInFailed", "name", name, "address", address)
	}
}

// castMoved hands each cast that left its caster's part in a Watch Together session, to play on in a
// session of one, to its receiver again from where it stands, where its caster may play its film by
// their own rights (D555 §7); one whose film their rights reach only through the session, a guest's
// in their host's library, ends with it, as sessionEnded, its receiver going home. Nothing playing is
// kept: there is no film to weigh. One whose caster's rights cannot be read now (the store busy, the
// core stopping) plays on alone too, said in a warning: a cast is ended only for a film found not
// theirs, never for a read that failed.
// It reads the store by ctx, the core's, and ends a cast by told, the context the hub told it by, so
// the cast's end is told its sender's pages (CastEnded) after whatever told it (D621 §6).
func castMoved(
	ctx context.Context, casts *live.Registry, hub *together.Hub, mayPlay mayPlayFunc, logger *slog.Logger,
) func(context.Context, together.EndedCast) {
	return func(told context.Context, moved together.EndedCast) {
		if film := hub.CastPlays(moved.CastID, moved.UserID); film.FileID != 0 &&
			!castersFilm(ctx, mayPlay, moved, film.FileID, logger) {
			//nolint:errcheck // ended either way
			_ = hub.EndCast(told, moved.CastID, moved.UserID, together.CastSessionEnded)
			logger.InfoContext(ctx, "cast: a cast ended, its film not its caster's without the session",
				slogx.EventKey, "castEndedFilmNotCasters",
				"castId", moved.CastID, "userId", moved.UserID, "reason", together.CastSessionEnded)
			return
		}
		casts.HandAgain(moved.UserID, moved.CastID)
		logger.InfoContext(ctx, "cast: a cast left its caster's part, to play on alone",
			slogx.EventKey, "castLeftSessionAlone",
			"castId", moved.CastID, "userId", moved.UserID)
	}
}

// castersFilm is whether the film fileID is the moved cast's caster's by their own rights, for
// castMoved: true, with a warning, where their rights cannot be read now, so the cast plays on.
func castersFilm(
	ctx context.Context, mayPlay mayPlayFunc, moved together.EndedCast, fileID int64, logger *slog.Logger,
) bool {
	isTheirs, err := mayPlay(ctx, moved.UserID, fileID)
	if err != nil {
		logger.WarnContext(ctx, "cast: a cast plays on alone, its caster's rights to its film unread",
			slogx.EventKey, "castRightsUnread",
			"castId", moved.CastID, "userId", moved.UserID, "fileId", fileID, "err", err)
		return true
	}
	return isTheirs
}

// castMovedAlong hands each cast that another member's next or previous moved along with its Watch
// Together session, its host's playing device, to its receiver again with the episode put on for
// everyone (D471 §2, D555 §1), as the cast's own next is (POST /me/casts/{id}/next): the hub put it on
// by its ids, which its caster's rights name here for the remote, as the cast's own film is named;
// one they cannot name now plays by its ids. Its sender's pages are told it as it is handed, so the
// remote's address, name and length follow the television's. One played unnamed, its name unread, is
// warned of; it is said to have moved along only once it was put. It reads the store by ctx, the
// core's.
func castMovedAlong(ctx context.Context, dependencies *api.Dependencies, logger *slog.Logger) func(together.EndedCast) {
	return func(moved together.EndedCast) {
		hub := dependencies.Together
		handed, err := hub.CastHandedOf(moved.CastID, moved.UserID)
		if err != nil {
			return // ended as it moved
		}
		isPut := false
		film, err := castFilmNamed(ctx, dependencies, moved.UserID, handed.Film)
		if err != nil {
			logger.WarnContext(ctx, "cast: a cast moved along with its session plays its film unnamed, its name unread",
				slogx.EventKey, "castFilmUnread", "castId", moved.CastID, "userId", moved.UserID,
				"fileId", handed.Film.FileID, "err", err)
		} else {
			// A cast ended meanwhile is handed nothing, and moved nowhere.
			isPut = hub.CastPuts(ctx, moved.CastID, moved.UserID, film, handed.PositionMs, handed.IsPaused) == nil
		}
		dependencies.Live.HandAgain(moved.UserID, moved.CastID)
		if isPut {
			logger.InfoContext(ctx, "cast: a cast moved along with its session's film",
				slogx.EventKey, "castFollowedSessionFilm", "castId", moved.CastID,
				"userId", moved.UserID, "fileId", handed.Film.FileID)
		}
	}
}

// castFilmNamed is the film a cast plays, played, as userID's rights name it now; an error where it
// cannot be read.
func castFilmNamed(
	ctx context.Context, dependencies *api.Dependencies, userID int64, played together.CastFilm,
) (together.CastFilm, error) {
	reach, err := dependencies.Auth.ReachOfUser(ctx, userID)
	if err != nil {
		return together.CastFilm{}, fmt.Errorf("read user %d's reach: %w", userID, err)
	}
	opened := library.Opened{FileID: played.FileID, TitleID: played.ItemID}
	work, err := dependencies.Browser.WorkOfFile(ctx, reach, opened)
	if err != nil {
		return together.CastFilm{}, err
	}
	return api.CastFilmOfWork(ctx, dependencies.Browser, opened.FileID, work), nil
}

// handedBy is what each cast hands its receiver, as the live registry reads it: the hub's, nothing
// for a cast the hub no longer holds (D555 §2).
func handedBy(hub *together.Hub) live.HandedOf {
	return func(castID, userID int64) live.Handed {
		handed, err := hub.CastHandedOf(castID, userID)
		if err != nil {
			return live.Handed{}
		}
		return live.Handed{
			FileID: handed.Film.FileID, ItemID: handed.Film.ItemID, ItemName: handed.Film.ItemName,
			DurationMs: handed.Film.DurationMs, PosterSha256: handed.Film.PosterSha256,
			NoPosterStillSha256: handed.Film.NoPosterStillSha256, PositionMs: handed.PositionMs,
			IsPaused: handed.IsPaused, IsAccepted: handed.IsAccepted,
		}
	}
}

// handsBy is what hub hands each cast's receiver: the credential it keeps while the cast stays in its
// session, and that session, as the hub names it (D555 §2, §7).
func handsBy(hub *together.Hub) live.Hands {
	return func(castID, userID, deviceID int64, kept live.Hand) (live.Hand, error) {
		hand, err := hub.HandCast(castID, userID, deviceID, together.CastHand{
			Credential: kept.Credential, CastSession: together.CastSession{SessionID: kept.Session.ID},
		})
		if err != nil {
			return live.Hand{}, err
		}
		return live.Hand{
			Credential: hand.Credential,
			Session:    live.Session{ID: hand.SessionID, IsPart: hand.IsPart, IsHost: hand.IsHost},
		}, nil
	}
}

// newTogether is the Watch Together sessions, whose host may change what plays only to what they reach
// (D243 §4), read from dependencies when asked: the hub is made before the library, so the discovery
// may find its links (discovery-core.md K7).
func newTogether(dependencies *api.Dependencies, parts Parts) *together.Hub {
	mayPlay := mayPlayBy(dependencies)
	// A host is refused a film whose rights cannot be read now, as one not theirs.
	return together.NewHub(parts.Clock, parts.Random, func(ctx context.Context, userID, fileID int64) bool {
		isTheirs, err := mayPlay(ctx, userID, fileID)
		return err == nil && isTheirs
	}, parts.Logger)
}

// mayPlayFunc is whether a person may play a file by their own rights, or an error where that cannot
// be read now, which says nothing either way.
type mayPlayFunc func(ctx context.Context, userID, fileID int64) (bool, error)

// mayPlayBy is whether a person may play a file by their own rights, read from dependencies when
// asked: false for a file they do not reach, an error for a read that failed.
func mayPlayBy(dependencies *api.Dependencies) mayPlayFunc {
	return func(ctx context.Context, userID, fileID int64) (bool, error) {
		reach, err := dependencies.Auth.ReachOfUser(ctx, userID)
		if err != nil {
			return false, fmt.Errorf("read user %d's reach: %w", userID, err)
		}
		err = dependencies.Browser.ReachFile(ctx, reach, fileID)
		if errors.Is(err, library.ErrNoFile) {
			return false, nil
		}
		return err == nil, err
	}
}

// neighbourFor is the film a Watch Together next or previous puts on (D471 §2): the episode after or
// before, in the ordering the host watches its series in, as their own Up next and ⏮ play it; none
// that cannot be read now. The hub puts it on at 0:00 (the owner, 2026-12-04, amending D471 §2).
func neighbourFor(dependencies *api.Dependencies) together.Neighbour {
	return func(ctx context.Context, userID int64, from together.Played, isNext bool) (together.Played, bool) {
		reach, err := dependencies.Auth.ReachOfUser(ctx, userID)
		if err != nil {
			return together.Played{}, false
		}
		neighbours, err := dependencies.Browser.NeighboursOf(ctx, reach, userID,
			library.Opened{FileID: from.FileID, TitleID: from.ItemID})
		if err != nil {
			return together.Played{}, false
		}
		neighbour := neighbours.Previous
		if isNext && neighbours.Next != nil {
			neighbour = &neighbours.Next.NextUp
		} else if isNext {
			neighbour = nil
		}
		if neighbour == nil || neighbour.Unreadable != nil {
			return together.Played{}, false
		}
		return together.Played{FileID: neighbour.FileID, ItemID: neighbour.TitleID}, true
	}
}

// tracksListedBy finds a castee's playback's tracks as the playbacks kept them from its start, the one
// place they are made, for its remote (D905 §1): a subtitle's title its container's, else a fetched
// one's release.
func tracksListedBy(dependencies *api.Dependencies) together.ListsTracks {
	return func(playbackID int64) (together.FoundTracks, bool) {
		listed, isFound := dependencies.Playback.ListedOf(playbackID)
		if !isFound {
			return together.FoundTracks{}, false
		}
		found := together.FoundTracks{
			FileID:      listed.FileID,
			AudioTracks: make([]together.SoundTrack, 0, len(listed.AudioTracks)),
			Subtitles:   make([]together.SubtitleTrack, 0, len(listed.Subtitles)),
		}
		for _, track := range listed.AudioTracks {
			found.AudioTracks = append(found.AudioTracks, together.SoundTrack{
				StreamID: track.StreamID, Language: track.Language, ContainerTitle: track.ContainerTitle,
				Kind: string(track.Kind),
			})
		}
		for _, track := range listed.Subtitles {
			found.Subtitles = append(found.Subtitles, together.SubtitleTrack{
				StreamID: track.StreamID, FetchedSubtitleID: track.FetchedSubtitleID, Language: track.Language,
				Title: cmp.Or(track.ContainerTitle, track.ReleaseName), IsForced: track.IsForced,
				IsHearingImpaired: track.IsHearingImpaired,
			})
		}
		return found, true
	}
}

// filmNameFor names a film a session puts on as its host's libraries call it, with its title's poster,
// for a guest who cannot read the title (D762).
func filmNameFor(dependencies *api.Dependencies) together.NamesFilm {
	return func(ctx context.Context, userID int64, on together.Played) together.FilmName {
		reach, err := dependencies.Auth.ReachOfUser(ctx, userID)
		if err != nil {
			return together.FilmName{}
		}
		work, err := dependencies.Browser.WorkOfFile(ctx, reach, library.Opened{FileID: on.FileID, TitleID: on.ItemID})
		if err != nil {
			return together.FilmName{}
		}
		named := together.FilmName{Name: work.Name, DurationMs: work.DurationMs}
		if work.TitleID == 0 {
			return named
		}
		// A second line not read now leaves the bar its name alone, as a poster does.
		if line, err := dependencies.Browser.SecondLineOf(ctx, work.TitleID, work.TitleKind); err == nil {
			named.ShowName, named.SeasonNumber = line.ShowName, line.SeasonNumber
			named.EpisodeNumber = line.EpisodeNumber
			named.Year = line.Year
			copy(named.Genres[:], line.Genres)
		}
		// A poster not read now leaves the bar its name alone.
		if poster, err := dependencies.Browser.PosterArtOf(ctx, work.TitleID, work.TitleKind); err == nil {
			named.PosterSha256, named.StillSha256 = poster.PosterSha256, poster.NoPosterStillSha256
		}
		return named
	}
}

// openJobs builds the outbound client, the job queue, the outside hosts' provider services, the
// identification pass and its matcher, and the subtitler, and returns the jobs a crash left running
// to the queue.
func (services *Services) openJobs(ctx context.Context, parts Parts) error {
	providerTimeout, err := parts.Settings.Duration(ctx, settings.ProviderTimeoutSeconds)
	if err != nil {
		return err
	}
	services.UnknownFailures, err = unexpected.New(ctx, unexpected.Parts{
		Database: parts.Database, Settings: parts.Settings, Clock: parts.Clock, Logger: parts.Logger,
		Version: parts.Build.Version, StartID: parts.StartID,
	})
	if err != nil {
		return err
	}
	services.API.UnknownFailures = services.UnknownFailures
	services.API.FailedFiles = failedfiles.NewLister(failedfiles.Parts{
		Database: parts.Database, Cache: parts.Cache, Unknown: services.UnknownFailures, Clock: parts.Clock,
		Version: parts.Build.Version,
	})
	services.OutboundClient, err = outbound.NewClient(providerTimeout, parts.Build.String())
	if err != nil {
		return err
	}
	metadata := newMetadataJobs(metadataParts{
		database: parts.Database, cache: parts.Cache, settings: parts.Settings, secrets: services.API.Secrets,
		clock: parts.Clock, random: jitterOf(parts), httpClient: services.OutboundClient,
		tmdbBaseURL: parts.TMDBBaseURL, providers: parts.Metadata, logger: parts.Logger,
		unknownFailures: services.UnknownFailures,
	})
	services.Queue, services.providerServices, services.pass = metadata.queue, metadata.hosts, metadata.pass
	services.matcher, services.refresher = metadata.matcher, metadata.refresher
	// Each kind that keeps its failures under a mark of its own clears it for those an earlier start
	// gave up for an unknown cause, so its sweep queues them again (D511 §4); the others' sweeps
	// queue them again as they are.
	services.UnknownFailures.RegisterRetry(string(jobs.KindFetchMetadata), services.matcher.RetryUnknownFailures)
	services.subtitler = parts.Subtitler
	if services.subtitler == nil {
		services.subtitler, err = opensubtitles.New(services.OutboundClient, parts.OpenSubtitlesBaseURL,
			services.API.Secrets, parts.Clock, metadata.hosts.openSubtitles)
		if err != nil {
			return err
		}
	}
	traktClient, err := trakt.New(services.OutboundClient, parts.TraktBaseURL, parts.TraktSignInBaseURL)
	if err != nil {
		return err
	}
	services.API.Trakt = trakt.NewLinks(traktClient, parts.Database, services.API.Secrets, parts.Settings,
		parts.Clock, parts.Logger)
	requeued, err := services.Queue.RequeueRunning(ctx)
	if err != nil {
		return err
	}
	if requeued > 0 {
		parts.Logger.InfoContext(ctx, "returned jobs a stop left running to the queue",
			slogx.EventKey, "stoppedJobsReturned", "requeuedCount", requeued)
	}
	if err := keepSortAndSearchKeysCurrent(ctx, services.pass, parts.Settings, parts.Logger); err != nil {
		return err
	}
	services.pass.AfterPass(func(ctx context.Context, report identify.Report) {
		queueOwedFetches(ctx, services.Queue, report, parts.Logger)
		// A pass follows every scan: new files may want measuring (D226 §2), and new items their
		// matches. Every sweep but the pass's own runs after it (D231 §3).
		services.Queue.RequestSweeps(sweepsAfterAPass()...)
	})
	wakeOwedPasses(services.pass, services.Queue)
	services.invariants, services.credentials = parts.Database, services.API.Auth
	services.removedFiles = library.NewFilePurger(parts.Database)
	services.retiredPlays = playback.NewPlayPurger(parts.Database)
	services.chooser = identify.NewChooser(services.matcher, services.pass)
	return nil
}

// jitterOf is the job queue's randomness: Jitter when a test gave one, Random otherwise.
func jitterOf(parts Parts) io.Reader {
	if parts.Jitter != nil {
		return parts.Jitter
	}
	return parts.Random
}

// openLibraries gives the API the library admin service and the system videos, which file through
// it. Each file no library owns, left so while the core was down or by a cache discarded, keeps its
// cached data a day from now (D671 §9).
func (services *Services) openLibraries(ctx context.Context, parts Parts) error {
	services.API.Libraries = services.libraryAdmin(parts)
	if err := services.API.Libraries.RecordUnownedFiles(ctx); err != nil {
		return err
	}
	services.systemVideos = openSystemVideos(services, parts, services.API.Libraries)
	services.API.SystemVideos = services.systemVideos
	return nil
}

// libraryAdmin is the library admin service, reading the server's settings.
func (services *Services) libraryAdmin(parts Parts) *library.Admin {
	scans := parts.ScanRequests
	if scans == nil {
		scans = services.Scans
	}
	retirement := library.Retirement{Work: services.Queue}
	if services.API.Auth != nil {
		retirement.Reaches = services.API.Auth // a deleted library leaves the roles' reaches (D891 §2)
	}
	admin := library.NewAdmin(parts.Database, parts.Clock, services.nodes, scans, retirement)
	admin.UseSettings(parts.Settings)
	admin.UseLogger(parts.Logger)
	admin.UseRaises(parts.Raises)
	admin.UseProbeReads(services.Queue)
	admin.UseCache(parts.Cache)
	return admin
}

// wireJobsInto gives the API the job queue, the outside hosts' provider services, and makes a backup
// a job, the scheduled ones and an admin's (D243 §11); the Watch Together sessions; and what orders
// the work by interest (D324).
func (services *Services) wireJobsInto(ctx context.Context, parts Parts) error {
	dependencies := &services.API
	dependencies.Together.SnapSeeksBy(dependencies.Chunks.KeyframeAtOrBefore)
	dependencies.Together.MovesAlongBy(neighbourFor(dependencies))
	dependencies.Together.NamesFilmsBy(filmNameFor(dependencies))
	dependencies.Together.ListsTracksBy(tracksListedBy(dependencies))
	// Which of each person's devices are open now, and the casts between them (D337).
	// A cast's receiver keeps its credential while its cast stays in its session, and plays the Watch
	// Together session its person is in, if any (D364 §11, D555 §7).
	// What a cast plays, from where, and whether its receiver took it, are the hub's alone (D555 §2).
	dependencies.Live = live.NewRegistry(handedBy(dependencies.Together), handsBy(dependencies.Together),
		parts.Clock, parts.Logger)
	// A cast whose caster's part ended plays on alone where its film is theirs by right (D555 §7).
	dependencies.Together.OnCastMoved(castMoved(ctx, dependencies.Live, dependencies.Together, mayPlayBy(dependencies),
		parts.Logger))
	// A cast its host plays the session on follows a film another member puts on for everyone (D471 §2).
	dependencies.Together.OnCastMovedAlong(castMovedAlong(ctx, dependencies, parts.Logger))
	// Each page of a person whose Watch Together part changed reads it again, whatever changed it.
	dependencies.Together.OnPartChanged(dependencies.Live.TellTogetherChanged)
	dependencies.Together.OnPlayingChanged(dependencies.Live.TellPlayingChanged)
	// Each live socket a session that ended was signed in by is told so and closes, however it ended:
	// a removed device, a sign-out here or elsewhere, a changed password, a removed person (D621).
	registry := dependencies.Live
	if err := services.events.SessionsEnded.Subscribe(func(_ context.Context, ended events.SessionsEnded) {
		registry.SignedOut(ended.UserID, ended.SessionKeys)
	}); err != nil {
		return err
	}
	// A Watch Together session ends with the sign-in of the device hosting it, however it ended: signed
	// out on itself or elsewhere, removed from its person's list, a changed password, a removed
	// person (D877, D879).
	hub := dependencies.Together
	if err := services.events.SessionsEnded.Subscribe(func(ctx context.Context, ended events.SessionsEnded) {
		hub.DevicesSignedOut(ctx, ended.UserID, ended.DevicesSignedOut)
	}); err != nil {
		return err
	}
	// Each cast's sender's pages are told it ended, however it ended: its Stop, its castee silent or
	// never answering, its caster's seat moved, its session ended (D621 step 2, D555 §2).
	dependencies.Together.TellsCastsEndedTo(services.events.CastEnded)
	if err := registry.EndsCastsToldBy(services.events.CastEnded); err != nil {
		return err
	}
	dependencies.Jobs, dependencies.Providers = services.Queue, services.providerServices.all()
	dependencies.Backups.UseQueue(services.Queue, parts.Settings)
	services.backups = dependencies.Backups
	// The first start after an update copies the newest backup at once, keys and all (D595).
	if err := dependencies.Backups.CatchUpCopies(ctx); err != nil {
		parts.Logger.WarnContext(ctx, "could not ask for the backup copies folder's first copy",
			slogx.EventKey, "backupFirstCopyAskFailed", "err", err)
	}
	var err error
	if services.Interest, err = services.newInterestRaiser(parts); err != nil {
		return err
	}
	// How long the work a viewer waits on will take, timing the read-throughs as they end (D324 §6).
	dependencies.Waits, err = waits.NewEstimator(waits.Parts{
		Database: parts.Database, Cache: parts.Cache, Attempts: services.Exchanges, Nodes: services.nodes,
		ReadThroughs: services.ReadThrough, Playing: playingFiles(dependencies.Playback), Clock: parts.Clock,
	})
	if err != nil {
		return fmt.Errorf("say how long work will take: %w", err)
	}
	// What the core and each node use of their machines, beside the plays and the work running.
	readOwnUse := parts.ReadOwnUse
	if readOwnUse == nil {
		readOwnUse = selfuse.Read
	}
	dependencies.ResourceUse = resourceuse.NewRecorder(parts.Cache, parts.Clock, parts.Logger, resourceuse.Sources{
		ReadOwn: readOwnUse, Nodes: services.nodes, Work: services.Exchanges,
		Plays: func() int { return len(dependencies.Playback.NowPlaying()) },
	})
	return nil
}

// newInterestRaiser is what orders the work by what people play and look at (D324), its register
// handed to the API.
func (services *Services) newInterestRaiser(parts Parts) (*interest.Raiser, error) {
	dependencies := &services.API
	dependencies.Interest = interest.NewRegister(parts.Clock)
	raiser, err := interest.NewRaiser(interest.Parts{
		Register: dependencies.Interest, Jobs: jobs.NewInterestJobs(parts.Cache, parts.Clock),
		Nodes: services.Exchanges, Waiting: services.Queue, Reads: dependencies.Playback,
		Pictures: services.Trickplay,
		Playing:  playingFiles(dependencies.Playback),
		Database: parts.Database, Settings: parts.Settings, Clock: parts.Clock, Logger: parts.Logger,
	})
	if err != nil {
		return nil, fmt.Errorf("order the work by interest: %w", err)
	}
	return raiser, nil
}

// foldersThrough has libraries list a node's folders, for an admin choosing a library folder, on
// its byte socket (D359 §2), and walk its folders' paths there for the file picker's search
// (file-picker.md §6), where nodeBytes is that socket's client.
func foldersThrough(libraries *library.Admin, nodeBytes any) {
	if lister, isLister := nodeBytes.(library.FolderLister); isLister {
		libraries.ListFoldersThrough(lister)
	}
	if namer, isNamer := nodeBytes.(library.FolderNamer); isNamer {
		libraries.NameFoldersThrough(namer)
	}
}
