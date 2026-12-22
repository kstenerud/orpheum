// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import (
	"context"
	"log/slog"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/identify"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/nodes/nodestest"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// requestedSweeps records the sweeps asked for, as the job queue would run them.
type requestedSweeps struct{ names []string }

func (sweeps *requestedSweeps) RequestSweeps(names ...string) {
	sweeps.names = append(sweeps.names, names...)
}

// A film found mid-scan owes its own library a pass, which the owed passes' sweep runs once however
// many batches asked; the other libraries' passes wait for their own reasons (audit 2026-10-25, C8).
func TestAskForAPassOnNewFiles_AFilmFoundMidScanAsksForTheIdentificationPasses(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	nodeID, _ := librarytest.NodeWithLibrary(t, database,
		librarytest.Library{Name: "Films", Kind: "movie", MetadataSource: "nfo", Root: "/media/films"})
	librarytest.LibraryOn(t, database, nodeID,
		librarytest.Library{Name: "Shows", Kind: "series", MetadataSource: "nfo", Root: "/media/shows"})
	fakeClock := clocktest.NewFake(time.Date(2026, 10, 1, 12, 0, 0, 0, time.UTC))
	seeded := settingstest.Seeded(t, database)
	ingester := library.NewIngester(database, fakeClock, seeded, slog.New(slog.DiscardHandler))
	pass := identify.NewPass(database, fakeClock, slog.New(slog.DiscardHandler), nil, seeded)
	sweeps := &requestedSweeps{}
	wakeOwedPasses(pass, sweeps)
	askForAPassOnNewFiles(ingester, pass)
	film := nodeproto.ScanRecord{Type: nodeproto.RecordObserved, Observed: &nodeproto.Observed{
		Path: nodeproto.Path{Text: "Film (2020)/Film (2020).mkv"}, SizeBytes: 1, ModifiedAtMs: 1,
		Identity: nodeproto.Identity{
			Scheme: "payload-v1", Anchor: "whole-file", PayloadBytes: 1,
			PayloadHash: "5feceb66ffc86f38d952786c6d696c79c2dbc239dd4e91b46729d73a27fb57e9",
		},
		Probe: nodeproto.Probe{Streams: []nodeproto.ProbeStream{{StreamIndex: 0, Kind: "video", Codec: "h264"}}},
	}}
	stillScanning := librarytest.Scan(
		nodeproto.ScanBegin{RootPath: "/media/films"}, []nodeproto.ScanRecord{film}, false)
	if err := ingester.IngestScan(t.Context(), nodeID, "/media/films", stillScanning); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(sweeps.names, []string{sweepOwedPasses}) {
		t.Errorf("a scan still going that stored a film asked for %v, want the %q sweep", sweeps.names, sweepOwedPasses)
	}
	if passed, err := pass.IdentifyOwed(t.Context()); err != nil || passed != 1 {
		t.Errorf("the owed passes ran %d, %v; want the films' library's alone", passed, err)
	}
}

func TestWakeOwedPasses_ALibraryOwingAPassAsksForTheOwedPassesSweep(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	fakeClock := clocktest.NewFake(time.Date(2026, 10, 1, 12, 0, 0, 0, time.UTC))
	pass := identify.NewPass(database, fakeClock, slog.New(slog.DiscardHandler), nil, settingstest.Seeded(t, database))
	sweeps := &requestedSweeps{}
	wakeOwedPasses(pass, sweeps)
	pass.OwePass(1)
	if !slices.Equal(sweeps.names, []string{sweepOwedPasses}) {
		t.Errorf("a library owing a pass asked for %v, want the %q sweep", sweeps.names, sweepOwedPasses)
	}
}

// toldSender is a node that records what it is told, and has no work sent to it.
type toldSender struct{ told chan nodeproto.Command }

func (sender toldSender) Enqueue(_ int64, command nodeproto.Command) { sender.told <- command }

func (toldSender) Send(context.Context, int64, nodeproto.Command) error { return nil }

func (toldSender) ParkUnlessConnected(context.Context, int64) error { return nil }

func (toldSender) Withdraw(int64, string) bool { return false }

func (toldSender) StartOf(int64) string { return "" }

func (toldSender) Unanswered(_ context.Context, _ int64, err error) error { return err }

func (toldSender) Unpark(context.Context, jobs.Destination) {}

func (toldSender) Resources(context.Context, int64) (nodes.Resources, bool, error) {
	return nodes.Resources{}, false, nil
}

// tankRooms are a connected node whose one disk, tank, holds /media.
type tankRooms struct{ toldSender }

func (tankRooms) Resources(context.Context, int64) (nodes.Resources, bool, error) {
	return nodes.Resources{
		Capacity:     nodeproto.Capacity{EncodeSlotCount: 4, RemuxSlotCount: 4},
		Devices:      nodeproto.Devices{{Key: "zfs:tank", MountPaths: []string{"/media"}}},
		ReaderLimits: map[string]int{"zfs:tank": 4},
	}, true, nil
}

// filmsOnQuickPass are the scans on their quick pass: /media/films's, on node 1.
type filmsOnQuickPass struct{}

func (filmsOnQuickPass) RootsOnQuickPass(_ context.Context, nodeID int64) ([]string, error) {
	if nodeID != 1 {
		return nil, nil
	}
	return []string{"/media/films"}, nil
}

// The server's exchanges hold a background read-through on a disk back while a scan of it is on its
// quick pass, as the scans say (D255 §3).
func TestHoldSlowReadsForQuickPasses_ABackgroundReadThroughWaitsForTheScansQuickPass(t *testing.T) {
	t.Parallel()
	now := clocktest.NewFake(time.Date(2026, 10, 7, 12, 0, 0, 0, time.UTC))
	rooms := tankRooms{toldSender{told: make(chan nodeproto.Command, 1)}}
	exchanges := nodestest.NewExchanges(t, nodes.ExchangeParts{
		Sender: rooms, Rooms: rooms, Clock: now,
	})
	holdSlowReadsForQuickPasses(exchanges, filmsOnQuickPass{})
	video := nodeproto.BytesFile{RootPath: "/media", Path: []byte("films/F.mkv")}
	readThrough := nodeproto.Command{Work: nodeproto.Work{
		Type: nodeproto.CommandReadThrough, ReadThrough: &nodeproto.ReadThrough{Video: video},
	}}
	answer := exchanges.Assign(t.Context(), 1, jobs.Job{ID: 1, Kind: jobs.KindReadThrough}, readThrough)
	if parking, isParked := jobqueue.ParkingOf(answer); !isParked ||
		parking.Destination != jobs.QuickPassDestination(1, "zfs:tank") {
		t.Errorf("a background read-through on tank during its quick pass was answered %v; want it waiting", answer)
	}
}

// An image the art directory lost owes its own library a pass, which makes it again; a look that
// finds one gone asks for the sweep that retires it (D510 §1).
func TestLostArtworkHooks_ALostImageOwesItsLibraryAPassAndALookAsksForTheSweep(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	_, libraryID := librarytest.NodeWithLibrary(t, database,
		librarytest.Library{Name: "Films", Kind: "movie", MetadataSource: "nfo", Root: "/media/films"})
	fakeClock := clocktest.NewFake(time.Date(2026, 10, 1, 12, 0, 0, 0, time.UTC))
	pass := identify.NewPass(database, fakeClock, slog.New(slog.DiscardHandler), nil, settingstest.Seeded(t, database))
	owePassOfLostImage(pass)(t.Context(), libraryID)
	if passed, err := pass.IdentifyOwed(t.Context()); err != nil || passed != 1 {
		t.Errorf("a lost image left %d owed passes, %v; want its library's", passed, err)
	}
	sweeps := &requestedSweeps{}
	askForTheLostArtworkSweep(sweeps)()
	if !slices.Equal(sweeps.names, []string{sweepLostArtwork}) {
		t.Errorf("a look finding an image gone asked for %v, want the %q sweep", sweeps.names, sweepLostArtwork)
	}
}

// endingScans keeps what is told of a scan's end, so a test can end one.
type endingScans struct{ tell func() }

func (scans *endingScans) OnEnded(tell func()) { scans.tell = tell }

// D535 §2: a scan's end asks for the rescans waiting on it and for the files an older probe read,
// which are read again only while no scan runs.
func TestAskForSweepsWhenAScanEnds_AScansEndAsksForTheRescansAndTheFilesAnOlderProbeRead(t *testing.T) {
	t.Parallel()
	scans := &endingScans{}
	sweeps := &requestedSweeps{}
	askForSweepsWhenAScanEnds(scans, sweeps)
	if len(sweeps.names) != 0 {
		t.Fatalf("asked for %v before any scan ended; want nothing", sweeps.names)
	}
	scans.tell()
	if !slices.Contains(sweeps.names, sweepRescans) || !slices.Contains(sweeps.names, sweepOlderProbes) {
		t.Errorf("a scan's end asked for %v; want %q and %q", sweeps.names, sweepRescans, sweepOlderProbes)
	}
}

// observedFilm is a scan's record of a film at path, whose payload hashes to hash.
func observedFilm(path, hash string) nodeproto.ScanRecord {
	return nodeproto.ScanRecord{Type: nodeproto.RecordObserved, Observed: &nodeproto.Observed{
		Path: nodeproto.Path{Text: path}, SizeBytes: 1, ModifiedAtMs: 1,
		Identity: nodeproto.Identity{Scheme: "payload-v1", Anchor: "whole-file", PayloadBytes: 1, PayloadHash: hash},
		Probe:    nodeproto.Probe{Streams: []nodeproto.ProbeStream{{StreamIndex: 0, Kind: "video", Codec: "h264"}}},
	}}
}

// D671 §9: the server's ingest is handed cache.db, so a scan that places a file in a library forgets
// cache.db's stale record of a file a library owns again, as the library's own ingest does when given it.
func TestNewIngester_AScanPlacingAFileInALibraryForgetsAFileOwnedAgain(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	cache := storetest.OpenCache(t)
	nodeID, _ := librarytest.NodeWithLibrary(t, database,
		librarytest.Library{Name: "Films", Kind: "movie", MetadataSource: "nfo", Root: "/media/films"})
	fakeClock := clocktest.NewFake(time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC))
	seeded := settingstest.Seeded(t, database)
	logger := slog.New(slog.DiscardHandler)
	services := &Services{pass: identify.NewPass(database, fakeClock, logger, nil, seeded)}
	ingester := newIngester(services, Parts{
		Database: database, Cache: cache, Clock: fakeClock, Settings: seeded, Logger: logger,
	})
	scan := func(path, hash string) {
		t.Helper()
		batch := librarytest.Scan(nodeproto.ScanBegin{RootPath: "/media/films"},
			[]nodeproto.ScanRecord{observedFilm(path, hash)}, false)
		if err := ingester.IngestScan(t.Context(), nodeID, "/media/films", batch); err != nil {
			t.Fatal(err)
		}
	}
	scan("A (2020)/A (2020).mkv", "5feceb66ffc86f38d952786c6d696c79c2dbc239dd4e91b46729d73a27fb57e9")
	placed, err := database.Read().ListUnownedFiles(t.Context())
	if err != nil || len(placed) != 0 {
		t.Fatalf("files no library owns = %v (%v); want none", placed, err)
	}
	ids := storetest.QueryRaw(t, database.Path(), "SELECT file_id FROM place")
	if len(ids) != 1 {
		t.Fatalf("places = %v; want the film's one", ids)
	}
	owned, err := strconv.ParseInt(ids[0], 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	// A record left stale, as by a folder change whose record failed, names a file Films owns.
	stale := cachegen.RecordUnownedFileParams{FileID: owned, EvictableFrom: fakeClock.Now().UnixMilli()}
	if err := cache.Write(t.Context(), func(queries *cachegen.Queries) error {
		return queries.RecordUnownedFile(t.Context(), stale)
	}); err != nil {
		t.Fatal(err)
	}
	scan("B (2021)/B (2021).mkv", "6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b")
	if recorded, err := cache.Read().ListUnownedFileRecords(t.Context()); err != nil || len(recorded) != 0 {
		t.Errorf("after a scan placed a file in Films, cache.db records %v (%v) as no library's; "+
			"want file %d forgotten", recorded, err, owned)
	}
}

// The pass after a scan runs on the node's request that ended it: one that panics is logged with
// its stack and fails that pass alone, so the scan's result is still taken, and the next scan's pass
// runs (2026-12-11: a pass's nil map took the core down).
// Marks an item's watched mark carried in a set: given nil, it panics, as a pass's did
// (2026-12-11).
func markCarried(carried map[int64]bool, itemID int64) {
	carried[itemID] = true
}

func TestNewIngester_APassThatPanicsAfterAScanIsLoggedAndTheNextScansPassRuns(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	cache := storetest.OpenCache(t)
	nodeID, _ := librarytest.NodeWithLibrary(t, database,
		librarytest.Library{Name: "Films", Kind: "movie", MetadataSource: "nfo", Root: "/media/films"})
	fakeClock := clocktest.NewFake(time.Date(2026, 12, 11, 12, 0, 0, 0, time.UTC))
	seeded := settingstest.Seeded(t, database)
	var logged testutil.Log
	logger := slog.New(slog.NewTextHandler(&logged, nil))
	pass := identify.NewPass(database, fakeClock, logger, nil, seeded)
	passes := 0
	pass.CarryWatchedBy(func(context.Context, int64) error {
		passes++
		markCarried(nil, 1) // the nil map of 2026-12-11
		return nil
	})
	ingester := newIngester(&Services{pass: pass}, Parts{
		Database: database, Cache: cache, Clock: fakeClock, Settings: seeded, Logger: logger,
	})
	ingester.SetOnPathsFound(func(context.Context, int64, []string) {}) // no queue to unpark
	scan := func(path, hash string) {
		t.Helper()
		batch := librarytest.Scan(nodeproto.ScanBegin{RootPath: "/media/films"},
			[]nodeproto.ScanRecord{observedFilm(path, hash)}, true)
		if err := ingester.IngestScan(t.Context(), nodeID, "/media/films", batch); err != nil {
			t.Fatalf("a scan whose pass panicked was not taken: %v", err)
		}
	}
	scan("A (2020)/A (2020).mkv", "5feceb66ffc86f38d952786c6d696c79c2dbc239dd4e91b46729d73a27fb57e9")
	line := testutil.LineWith(t, logged.String(), "identificationFailed")
	if !strings.Contains(line, "assignment to entry in nil map") || !strings.Contains(line, "nodes_test.go") {
		t.Errorf("the pass's panic was logged as %q, want its value and its stack", line)
	}
	scan("B (2021)/B (2021).mkv", "6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b")
	if passes != 2 {
		t.Errorf("the passes after two scans ran %d times, want 2: a panic left the next one unrun", passes)
	}
}
