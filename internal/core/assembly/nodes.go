// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import (
	"context"
	"errors"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/artwork"
	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/core/identify"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/ownrelay"
	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/core/preferences"
	"github.com/kstenerud/orpheum/internal/core/problemreport"
	"github.com/kstenerud/orpheum/internal/core/readthrough"
	"github.com/kstenerud/orpheum/internal/core/repeats"
	"github.com/kstenerud/orpheum/internal/core/resourceuse"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/subtitles"
	"github.com/kstenerud/orpheum/internal/core/systemvideos"
	"github.com/kstenerud/orpheum/internal/core/waits"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/localtime"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// Nodes are the node channel as the core's services ask it, nodes.Service or a test's fake: the work
// they give the nodes, what they read of them, and the setters that wire them to it (D351 §3).
type Nodes interface {
	nodeWork
	nodeFacts
	nodeWiring
}

// nodeWork is how the services give the nodes their work, as each one's own package asks it.
type nodeWork interface {
	nodes.Sender
	nodes.Rooms
	artwork.Nodes
	readthrough.Nodes
	subtitles.Nodes
}

// nodeFacts are what the services read of the nodes, as each one's own package asks it.
type nodeFacts interface {
	chunks.Encoders
	waits.Nodes
	library.Nodes
	systemvideos.Folders
	api.NodeReports
	resourceuse.Nodes
}

// nodeWiring are the setters that wire the services to the node channel.
type nodeWiring interface {
	// SetResultSink is where the node's results on the work it was given go: the exchanges.
	SetResultSink(sink nodes.ResultSink)
	// SetScans are the scans a node's hello asks for: the scans of its roots (D240).
	SetScans(scans nodes.ScanRequester)
	// SetChanges takes what a node's watch saw change: the scan schedule (D272 §1).
	SetChanges(changes nodes.ChangeTaker)
	// SetStoreTiers say how strongly the players want each chunk store, which a node keeps them by
	// (D309 §8).
	SetStoreTiers(tiers nodes.StoreTiers)
	// SetFFmpegFailures forget the failures FFmpeg made of a node's files when it says hello with another
	// FFmpeg build, and the call after asks the background passes to try each again (D535 §9).
	SetFFmpegFailures(failures nodes.FFmpegFailures, forgotten func())
	// SetTrickplaySheets is where the sheets a trickplay run posts go: the exchanges, which hand them
	// to the trickplay service (trickplay.md section 3).
	SetTrickplaySheets(sheets nodes.TrickplaySheets)
}

// commandPollHold is how long a node's long-poll for commands is held when there is nothing to
// say. It is shorter than any idle timeout between two processes on one machine, and long
// enough that an idle node costs nothing.
const commandPollHold = 25 * time.Second

// errNodeBytesNotFaked is a test that faked the nodes but not their bytes, which only the core's own
// node channel reads.
var errNodeBytesNotFaked = errors.New("a faked node channel needs its bytes faked too (Parts.NodeBytes)")

// openNodeWork opens the node channel's service, unless a test faked it, the exchanges that give the
// nodes their work, and the scans of their roots.
func (services *Services) openNodeWork(parts Parts) {
	services.ingester = newIngester(services, parts)
	services.nodes = parts.Nodes
	if services.nodes == nil {
		services.NodeChannel = nodes.NewService(nodes.ServiceParts{
			Database: parts.Database, Clock: parts.Clock, Settings: parts.Settings, Destinations: services.Queue,
			Logger: parts.Logger, PollHold: commandPollHold,
		})
		services.nodes = services.NodeChannel
	}
	services.Exchanges = openExchanges(services.nodes, services.Queue, parts)
	services.Scans = openScans(services, parts)
	services.Exchanges.Record(nodeproto.CommandList, services.Scans.RecordListing)
	services.Exchanges.Record(nodeproto.CommandExamine, services.Scans.RecordExamined)
	services.scanSchedule = library.NewScanSchedule(
		parts.Database, services.Scans, parts.Settings, parts.Clock, parts.Logger)
	services.nodes.SetChanges(services.scanSchedule)
	services.copies = openCopies(services, parts)
	services.fieldSamples = openFieldSamples(services, parts)
	services.probeReads = library.NewProbeReads(library.ProbeReadsParts{
		Database: parts.Database, Queue: services.Queue, Assigner: services.Exchanges, Nodes: services.nodes,
		Ingester: services.ingester, Logger: parts.Logger,
	})
	services.Exchanges.Record(nodeproto.CommandReadProbe, services.probeReads.Record)
	services.repeats = repeats.New(repeats.Parts{
		Database: parts.Database, Jobs: services.Queue, Assigner: services.Exchanges, Nodes: services.nodes,
		Clock: parts.Clock, Logger: parts.Logger, Settings: parts.Settings, Raises: parts.Raises,
	})
	services.Exchanges.Record(nodeproto.CommandFindRepeats, services.repeats.Record)
}

// openCopies is the confirmation of the files found at a second place: what other packages hold of a
// copy moves onto its file, and the libraries that cover it owe a pass (D363 §2). It records each
// whole read's hash, whether or not a job still waits for it.
func openCopies(services *Services, parts Parts) *library.Copies {
	pass := services.pass
	copies := library.NewCopies(library.CopiesParts{
		Database: parts.Database, Jobs: services.Queue, Assigner: services.Exchanges, Nodes: services.nodes,
		Work: services.Queue, RetireVersion: identify.RetireVersionInto,
		Folds: []library.CopyFold{
			playback.MoveWatchingToCopysFile, preferences.MoveChoicesToCopysFile, subtitles.MoveFetchedToCopysFile,
		},
		Passes: func(_ context.Context, libraryID int64) { pass.OwePass(libraryID) },
		Clock:  parts.Clock, Logger: parts.Logger, Version: parts.Build.Version,
	})
	services.Exchanges.Record(nodeproto.CommandHashWhole, copies.Record)
	return copies
}

// openFieldSamples samples the picture of a film a play that copies it dropped frames of, for fields
// (D676): it records each sample whether or not a job still waits for it, and a picture found
// interlaced moves the plays that copy it to its converted twin.
func openFieldSamples(services *Services, parts Parts) *library.FieldSamples {
	samples := library.NewFieldSamples(library.FieldSamplesParts{
		Database: parts.Database, Jobs: services.Queue, Assigner: services.Exchanges, Nodes: services.nodes,
		Ingester: services.ingester,
		Found: func(ctx context.Context, fileID int64) {
			if services.playback != nil {
				services.playback.MoveCopiesOf(ctx, fileID)
			}
		},
		Cache: parts.Cache, Looks: services.Queue, Clock: parts.Clock, Logger: parts.Logger,
	})
	services.Exchanges.Record(nodeproto.CommandSampleFields, samples.Record)
	return samples
}

// openSystemVideos keeps the server's own videos in the hidden system library (D435), and scans what a
// node made of them whether or not a job still waits for it.
func openSystemVideos(services *Services, parts Parts, admin *library.Admin) *systemvideos.Service {
	videos := systemvideos.New(systemvideos.Parts{
		Database: parts.Database, Clock: parts.Clock, Admin: admin, Folders: services.nodes,
		Jobs: services.Queue, Assigner: services.Exchanges, Scans: services.Scans, Logger: parts.Logger,
	})
	services.Exchanges.Record(nodeproto.CommandMakeSystemVideos, videos.Record)
	return videos
}

// newIngester is the ingest, which hands each scanned library to identification and brings back the
// work parked on each root or disk a scan finds.
func newIngester(services *Services, parts Parts) *library.Ingester {
	logger, pass, queue := parts.Logger, services.pass, services.Queue
	ingester := library.NewIngester(parts.Database, parts.Clock, parts.Settings, logger)
	ingester.UseCache(parts.Cache)
	// The pass runs on the node's request that ended the scan, after the scan is stored: one that
	// panics fails as one that errs does, with its stack, so the node's result is still taken and the
	// passes' sweep tries the library again (guard.Call, 2026-12-11).
	ingester.SetOnScanEnded(func(ctx context.Context, libraryID int64) {
		var report identify.Report
		err := guard.Call(func() error {
			var passErr error
			report, passErr = pass.IdentifyLibrary(ctx, libraryID)
			return passErr
		})
		if err != nil {
			fields := []any{slogx.EventKey, "identificationFailed", "libraryId", libraryID, "err", err}
			if panicked, isPanic := guard.PanicOf(err); isPanic {
				fields = panicked.LogFields(fields...)
			}
			logger.ErrorContext(ctx, "identification failed; the scan is stored and the next one tries again",
				fields...)
			return
		}
		logger.InfoContext(ctx, "identified a library", slogx.EventKey, "libraryIdentified", "libraryId", libraryID,
			"listed", report.ListedCount, "extras", report.ExtraCount,
			"unidentified", report.UnidentifiedCount, "awaitingMatch", len(report.AwaitingMatch))
	})
	// A row stored unread whose read finds a file stored before gives up the title the pass made
	// from its path (D304 §5).
	ingester.SetVersionRetirer(identify.RetireVersionInto)
	askForAPassOnNewFiles(ingester, pass)
	ingester.SetOnPathsFound(func(ctx context.Context, nodeID int64, paths []string) {
		for _, path := range paths {
			queue.Unpark(ctx, jobs.RootDestination(nodeID, path)) // a root back is a root's probe (D231 §6)
		}
	})
	return ingester
}

// sweepRequester asks for sweeps to run soon: the job queue.
type sweepRequester interface {
	RequestSweeps(names ...string)
}

// passOwer marks a library as owing an identification pass: the pass, which asks for its owed
// passes' sweep.
type passOwer interface {
	OwePass(libraryID int64)
}

// askForAPassOnNewFiles has a batch of a scan that stored a new film ask for its library's
// identification pass while the scan goes on, so what is found early is playable early (D236 §1):
// owed, as a match or a refresh asks for one, so the sweeper runs it once however many batches
// asked (D303, DL14), and every other library's pass is left alone (audit 2026-10-25, C8).
func askForAPassOnNewFiles(ingester *library.Ingester, passes passOwer) {
	ingester.SetOnNewFiles(func(_ context.Context, libraryID int64) { passes.OwePass(libraryID) })
}

// openExchanges are how the server gives its nodes work and takes their word on it, wired to the
// node channel and the job runners (D234 §7), and cancelling a job cut for room through the queue
// (D250 §6).
func openExchanges(channel Nodes, queue *jobs.Queue, parts Parts) *nodes.Exchanges {
	exchanges := nodes.NewExchanges(nodes.ExchangeParts{
		Sender: channel, Clock: parts.Clock, Random: parts.Random, Logger: parts.Logger, Cache: parts.Cache,
		Settings: parts.Settings, Rooms: channel, Jobs: queue, Progress: queue, Sealer: parts.SecretKey,
	})
	channel.SetResultSink(exchanges)
	channel.SetTrickplaySheets(exchanges)
	return exchanges
}

// openScans are the scans of the nodes' roots, which a node's hello asks for (D240), and a stall on a
// root's disk asks for too (D233 §10).
func openScans(services *Services, parts Parts) *library.Scans {
	scans := library.NewScans(library.ScansParts{
		Cache: parts.Cache, Ingester: services.ingester, Jobs: services.Queue, Assigner: services.Exchanges,
		Settings: parts.Settings, Clock: parts.Clock, Logger: parts.Logger,
	})
	services.nodes.SetScans(scans)
	askForSweepsWhenAScanEnds(scans, services.Queue)
	services.Exchanges.SetDiskStalls(scans)
	holdSlowReadsForQuickPasses(services.Exchanges, scans)
	return scans
}

// scanEnds tells of each scan's end: the scans.
type scanEnds interface{ OnEnded(tell func()) }

// askForSweepsWhenAScanEnds has the work that waits for a scan to be over asked for the moment one
// ends: a rescan waits for its library's scan, and the files an older probe read for every scan
// (D535 §2).
func askForSweepsWhenAScanEnds(scans scanEnds, sweeps sweepRequester) {
	scans.OnEnded(func() { sweeps.RequestSweeps(sweepRescans, sweepOlderProbes) })
}

// holdSlowReadsForQuickPasses has a background read of whole films wait while a scan is on its quick
// pass of the film's disk, so a library is listed and playable before any film is read through
// (D255 §3).
func holdSlowReadsForQuickPasses(exchanges *nodes.Exchanges, scans nodes.QuickPasses) {
	exchanges.SetQuickPasses(scans)
}

// nodeBytes are how the API reads a file's bytes from its node: a test's fake, or the core's client
// of the node's byte socket.
func (services *Services) nodeBytes(parts Parts) (api.NodeBytes, error) {
	if parts.NodeBytes != nil {
		return parts.NodeBytes, nil
	}
	if services.NodeChannel == nil {
		return nil, errNodeBytesNotFaked
	}
	return openByteSocket(services.NodeChannel, services.Scans), nil
}

// problemReports keep the problem reports (D524): the core's recent log and each node's, read on its
// byte socket; a test's faked bytes keep no node's log, and each report names every node absent. Each
// holds the newest strangers' reports the core's taker kept (D590 §3, D591 §2).
func (services *Services) problemReports(parts Parts, nodeBytes api.NodeBytes) *problemreport.Keeper {
	logs, isLogs := nodeBytes.(problemreport.NodeLogs)
	if !isLogs {
		logs = noNodeLogs{}
	}
	keeperParts := problemreport.Parts{
		Database: parts.Database, Clock: parts.Clock, Version: parts.Build.Version, Recent: parts.Recent,
		NodeLogs: logs, Connections: services.nodes, House: services.API.Auth.Realm, Logger: parts.Logger,
		FailedFiles: services.API.FailedFiles.Reported, Zone: houseZone(parts.Settings),
	}
	if strangers := services.API.Strangers; strangers != nil {
		keeperParts.Strangers = strangers.Newest
	}
	return problemreport.NewKeeper(keeperParts)
}

// AskOwnServices has each problem report ask the household's own relay and discovery for their
// recent logs beside the nodes' (proposals-2026-12-02 E3d). Both are opened after Build, so the
// command that opens them hands them over; a nil one is a core that has none.
func (services *Services) AskOwnServices(relay *ownrelay.Service, found *discovery.Service) {
	var own problemreport.OwnServices
	if relay != nil {
		own.Relay = relay
	}
	if found != nil {
		own.Discovery = found
	}
	services.API.ProblemReports.AskOwnServices(own)
}

// houseZone reads the core's time zone for a problem report, and whether the admin chose it: the
// timeZone setting set, or the machine's own while it is empty (D246 §7).
func houseZone(service *settings.Service) problemreport.ZoneReader {
	return func(ctx context.Context) (localtime.Zone, bool, error) {
		chosen, err := service.String(ctx, settings.TimeZone)
		if err != nil {
			return localtime.Zone{}, false, err
		}
		zone, err := service.Zone(ctx)
		return zone, chosen != "", err
	}
}

// noNodeLogs are the node logs of a test whose node bytes are faked: none.
type noNodeLogs struct{}

// errNoNodeLogs is a node's log asked of a test's faked node bytes.
var errNoNodeLogs = errors.New("the node's bytes are faked, and keep no log")

// RecentLog is no node's: errNoNodeLogs.
func (noNodeLogs) RecentLog(context.Context, int64) (nodeproto.RecentLog, error) {
	return nodeproto.RecentLog{}, errNoNodeLogs
}

// openByteSocket is the core's client of the node's byte socket: media bytes for the API, results
// the node holds, too large to post, for the node channel (D234 §5), and the probes of roots the
// scans ask, outside every queue (D327).
func openByteSocket(service *nodes.Service, scans *library.Scans) *nodes.ByteSocketClient {
	byteSocket := nodes.NewByteSocketClient(service, scans)
	service.SetHeldResultReader(byteSocket)
	if scans != nil {
		scans.SetProber(byteSocket)
	}
	return byteSocket
}
