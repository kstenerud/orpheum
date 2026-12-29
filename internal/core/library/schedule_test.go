// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// scheduledRequests are the scans the schedule asked for at the priority they are wanted at,
// background unless said, and the scans in progress it sees; and what a probe of each root finds,
// and whether it brings it back, by its path: nothing asked of a root not named.
type scheduledRequests struct {
	asked    []ScanRoot
	scopes   []string
	running  map[ScanRoot]ScanProgress
	priority int64
	probes   map[string]nodeproto.ProbeState
	back     map[string]bool
	probed   []string
}

func (requests *scheduledRequests) ProbeAndBringBack(
	_ context.Context, _ int64, root string,
) (nodeproto.PlaceProbe, bool, error) {
	requests.probed = append(requests.probed, root)
	return nodeproto.PlaceProbe{Path: root, State: requests.probes[root]}, requests.back[root], nil
}

func (requests *scheduledRequests) RequestUnder(
	_ context.Context, nodeID int64, root, scope string, priority int64,
) error {
	if priority == requests.priority {
		requests.asked = append(requests.asked, ScanRoot{NodeID: nodeID, RootPath: root})
		requests.scopes = append(requests.scopes, scope)
	}
	return nil
}

func (requests *scheduledRequests) InProgress(context.Context) (map[ScanRoot]ScanProgress, error) {
	return requests.running, nil
}

func TestDueRoots_ARootIsDueOnceItsLibrariesIntervalHasPassedSinceItsLastScan(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 10, 9, 12, 0, 0, 0, time.UTC)
	hoursAgo := func(hours int) *int64 { return new(now.Add(-time.Duration(hours) * time.Hour).UnixMilli()) }
	row := func(root, detection string, checkEvery int64, lastScan *int64) sqlcgen.ListCheckedRootsRow {
		return sqlcgen.ListCheckedRootsRow{
			NodeID: 1, NodePath: root, ChangeDetection: detection,
			CheckEveryHours: checkEvery, LastScanAtMs: lastScan,
		}
	}
	for _, tc := range []struct {
		name    string
		rows    []sqlcgen.ListCheckedRootsRow
		wantDue []string
	}{
		{"never scanned", []sqlcgen.ListCheckedRootsRow{row("/a", "interval", 6, nil)}, []string{"/a"}},
		{
			"scanned within its interval",
			[]sqlcgen.ListCheckedRootsRow{row("/a", "interval", 6, hoursAgo(5))},
			nil,
		},
		{
			"its interval just passed",
			[]sqlcgen.ListCheckedRootsRow{row("/a", "interval", 6, hoursAgo(6))},
			[]string{"/a"},
		},
		{
			"watched, within the watched interval",
			[]sqlcgen.ListCheckedRootsRow{row("/a", "watch", 1, hoursAgo(23))},
			nil,
		},
		{"watched, past it", []sqlcgen.ListCheckedRootsRow{row("/a", "watch", 1, hoursAgo(24))}, []string{"/a"}},
		{
			"watched, its own hours unused",
			[]sqlcgen.ListCheckedRootsRow{row("/a", "watch", 1, hoursAgo(2))},
			nil,
		},
		{
			"hours under the least read as one, not yet passed",
			[]sqlcgen.ListCheckedRootsRow{
				row("/a", "interval", 0, new(now.Add(-30*time.Minute).UnixMilli())),
				row("/b", "interval", -5, new(now.Add(-30*time.Minute).UnixMilli())),
			},
			nil,
		},
		{
			"hours under the least read as one, passed",
			[]sqlcgen.ListCheckedRootsRow{row("/a", "interval", 0, hoursAgo(1))},
			[]string{"/a"},
		},
		{"two libraries over one root, due by the shorter", []sqlcgen.ListCheckedRootsRow{
			row("/a", "watch", 1, hoursAgo(3)), row("/a", "interval", 2, hoursAgo(3)),
		}, []string{"/a"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			var due []string
			for _, root := range dueRoots(tc.rows, 24*time.Hour, now) {
				due = append(due, root.RootPath)
			}
			if !slices.Equal(due, tc.wantDue) {
				t.Errorf("due roots %v, want %v", due, tc.wantDue)
			}
		})
	}
}

func TestScanSchedule_AsksForTheDueScansOfLibrariesThatCheckByThemselves(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	for _, made := range []NewLibrary{
		{
			Name: "Checked", ChangeDetection: "interval", CheckEveryHours: new(int64(6)),
			Folders: onNode(world.nodeID, "/media/checked"),
		},
		{Name: "Watched", ChangeDetection: "watch", Folders: onNode(world.nodeID, "/media/watched")},
		{Name: "Running", ChangeDetection: "watch", Folders: onNode(world.nodeID, "/media/running")},
	} {
		made.Kind, made.MetadataSource = "movie", "nfo"
		if _, err := Create(t.Context(), world.database, world.clock, made); err != nil {
			t.Fatal(err)
		}
	}
	requests := &scheduledRequests{running: map[ScanRoot]ScanProgress{
		{NodeID: world.nodeID, RootPath: "/media/running"}: {},
	}}
	schedule := NewScanSchedule(world.database, requests, world.settings, world.clock, slog.New(slog.DiscardHandler))
	asked, err := schedule.QueueDue(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	want := []ScanRoot{
		{NodeID: world.nodeID, RootPath: "/media/checked"}, {NodeID: world.nodeID, RootPath: "/media/watched"},
	}
	if asked != len(want) || !slices.Equal(requests.asked, want) {
		t.Errorf("asked for %d scans, %v; want %v: never scanned, and not the manual library's %s nor the one "+
			"running", asked, requests.asked, want, root)
	}
}

func TestScanSchedule_AWatchersNoticeScansTheFolderOnlyForAWatchedLibrary(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	for _, made := range []NewLibrary{
		{Name: "Watched", ChangeDetection: "watch", Folders: onNode(world.nodeID, "/media/watched")},
		{
			Name: "Checked", ChangeDetection: "interval", CheckEveryHours: new(int64(6)),
			Folders: onNode(world.nodeID, "/media/checked"),
		},
	} {
		made.Kind, made.MetadataSource = "movie", "nfo"
		if _, err := Create(t.Context(), world.database, world.clock, made); err != nil {
			t.Fatal(err)
		}
	}
	requests := &scheduledRequests{}
	logged := &testutil.Log{}
	logger := slog.New(slog.NewTextHandler(logged, &slog.HandlerOptions{Level: slog.LevelDebug}))
	schedule := NewScanSchedule(world.database, requests, world.settings, world.clock, logger)
	for _, notice := range []struct{ root, folder string }{
		{"/media/watched", "Shows/Dag"}, {"/media/checked", "Films"}, {root, "Films"}, {"/media/elsewhere", "x"},
	} {
		if err := schedule.TakeChange(t.Context(), world.nodeID, notice.root, notice.folder); err != nil {
			t.Fatal(err)
		}
	}
	want := []ScanRoot{{NodeID: world.nodeID, RootPath: "/media/watched"}}
	if !slices.Equal(requests.asked, want) || !slices.Equal(requests.scopes, []string{"Shows/Dag"}) {
		t.Errorf("the notices asked for %v, of %v; want the watched library's folder alone", requests.asked,
			requests.scopes)
	}
	requireTheScannedFolderByIDAndItsPathsAtDebug(t, logged.String(), world.folderID(t, "/media/watched"))
}

// requireTheScannedFolderByIDAndItsPathsAtDebug fails the test unless the line saying a watcher's notice
// is scanned names the library folder by its id, rootID, and no path, and the DEBUG line beside it
// says where the change was (proposals-2026-12-02 E1, go.md §10).
func requireTheScannedFolderByIDAndItsPathsAtDebug(t *testing.T, logged string, rootID int64) {
	t.Helper()
	scanned := testutil.LineWith(t, logged, "watcherChangeScanned")
	if !strings.Contains(scanned, "level=INFO") || !strings.Contains(scanned, fmt.Sprintf("rootId=%d ", rootID)) ||
		strings.Contains(scanned, "/media") || strings.Contains(scanned, "Shows/Dag") {
		t.Errorf("the notice scanned is said %s; want it at INFO by rootId=%d, with no path", scanned, rootID)
	}
	where := testutil.LineWith(t, logged, "watcherChangeScannedWhere")
	if !strings.Contains(where, "level=DEBUG") || !strings.Contains(where, "path=Shows/Dag") {
		t.Errorf("where the notice was is said %s; want it at DEBUG with path=Shows/Dag", where)
	}
}

// A watcher's notice under a configured root is scanned in each watched library folder inside it that
// it touches: the folder changed, inside a library's, and a library's whole folder, inside the one
// changed (D272 §9, D359 §4).
func TestScanSchedule_AWatchersNoticeUnderARootScansTheLibraryFoldersInsideItThatItTouches(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	for _, made := range []NewLibrary{
		{Name: "Movies", ChangeDetection: "watch", Folders: onNode(world.nodeID, "/tank/video/movies")},
		{Name: "Shows", ChangeDetection: "watch", Folders: onNode(world.nodeID, "/tank/video/shows")},
	} {
		made.Kind, made.MetadataSource = "movie", "nfo"
		if _, err := Create(t.Context(), world.database, world.clock, made); err != nil {
			t.Fatal(err)
		}
	}
	for _, each := range []struct {
		folder     string
		wantRoots  []string
		wantScopes []string
	}{
		{"video/movies/Arkon", []string{"/tank/video/movies"}, []string{"Arkon"}},
		{"video/movies", []string{"/tank/video/movies"}, []string{"."}},
		{"video", []string{"/tank/video/movies", "/tank/video/shows"}, []string{".", "."}},
		{".", []string{"/tank/video/movies", "/tank/video/shows"}, []string{".", "."}},
		{"music", nil, nil},
		{"video/moviesX", nil, nil},
	} {
		requests := &scheduledRequests{}
		schedule := NewScanSchedule(world.database, requests, world.settings, world.clock,
			slog.New(slog.DiscardHandler))
		if err := schedule.TakeChange(t.Context(), world.nodeID, "/tank", each.folder); err != nil {
			t.Fatal(err)
		}
		var roots []string
		for _, asked := range requests.asked {
			roots = append(roots, asked.RootPath)
		}
		slices.Sort(roots)
		if !slices.Equal(roots, each.wantRoots) || !slices.Equal(requests.scopes, each.wantScopes) {
			t.Errorf("a change at /tank/%s scanned %v, of %v; want %v, of %v", each.folder, roots, requests.scopes,
				each.wantRoots, each.wantScopes)
		}
	}
}

// D671 §5: a change is scanned where the library owning what changed watches, and dropped where it
// does not: a watched library's folder with an interval-checked library's inside it is told of a
// change inside the inner folder, which scans nothing; a change inside an inner watched library is
// scanned in that library's folder alone, not in the outer's too; and one in the outer's own places
// is the outer's.
func TestScanSchedule_AWatchersNoticeIsScannedOnlyWhereTheLibraryOwningTheChangeWatches(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	for _, made := range []NewLibrary{
		{Name: "Everything", ChangeDetection: "watch", Folders: onNode(world.nodeID, "/media/all")},
		{
			Name: "Checked inside", ChangeDetection: "interval", CheckEveryHours: new(int64(6)),
			Folders: onNode(world.nodeID, "/media/all/checked"),
		},
		{Name: "Watched inside", ChangeDetection: "watch", Folders: onNode(world.nodeID, "/media/all/watched")},
	} {
		made.Kind, made.MetadataSource = "movie", "nfo"
		if _, err := Create(t.Context(), world.database, world.clock, made); err != nil {
			t.Fatal(err)
		}
	}
	for _, each := range []struct {
		folder     string
		wantRoots  []string
		wantScopes []string
	}{
		{"all/checked/Arkon", nil, nil},
		{"all/checked", nil, nil},
		{"all/watched/Arkon", []string{"/media/all/watched"}, []string{"Arkon"}},
		{"all/Arkon", []string{"/media/all"}, []string{"Arkon"}},
		{"all", []string{"/media/all", "/media/all/watched"}, []string{".", "."}},
	} {
		requests := &scheduledRequests{}
		schedule := NewScanSchedule(world.database, requests, world.settings, world.clock,
			slog.New(slog.DiscardHandler))
		if err := schedule.TakeChange(t.Context(), world.nodeID, "/media", each.folder); err != nil {
			t.Fatal(err)
		}
		var roots []string
		for _, asked := range requests.asked {
			roots = append(roots, asked.RootPath)
		}
		slices.Sort(roots)
		if !slices.Equal(roots, each.wantRoots) || !slices.Equal(requests.scopes, each.wantScopes) {
			t.Errorf("a change at /media/%s scanned %v, of %v; want %v, of %v", each.folder, roots, requests.scopes,
				each.wantRoots, each.wantScopes)
		}
	}
}

// A library root that is unavailable, its disk or share not answering, is scanned again once
// unavailableRootRescanSeconds have passed since its last scan, until one reads it; one scanned
// lately, one being scanned and one available are not; and it goes before the queue's own scans,
// one of which held the disk's one reader for a minute (D233 §10; staging, 2026-10-21).
func TestScanSchedule_ScansAnUnavailableRootAgainUntilOneReadsIt(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	made := NewLibrary{
		Name: "Away", ChangeDetection: "manual", Kind: "movie", MetadataSource: "nfo",
		Folders: onNode(world.nodeID, "/media/away", "/media/lately", "/media/running", "/media/fine"),
	}
	if _, err := Create(t.Context(), world.database, world.clock, made); err != nil {
		t.Fatal(err)
	}
	now := world.clock.Now().UnixMilli()
	storetest.ExecRaw(t, world.database.Path(), fmt.Sprintf(`INSERT INTO root_state
		(node_id, root_path, last_scan_outcome, last_scan_at_ms) VALUES
		(%[1]d, '/media/away', 'unreadable', %[2]d), (%[1]d, '/media/lately', 'unreadable', %[3]d),
		(%[1]d, '/media/running', 'unreadable', %[2]d), (%[1]d, '/media/fine', 'complete', %[2]d)`,
		world.nodeID, now-2*60_000, now-2_000), fmt.Sprintf(`INSERT INTO unavailable_place
		(node_id, path, root_path, unavailable_since_at_ms, cause) VALUES
		(%[1]d, '/media/away', '/media/away', %[2]d, 'unread'),
		(%[1]d, '/media/lately', '/media/lately', %[2]d, 'unread'),
		(%[1]d, '/media/running', '/media/running', %[2]d, 'unread')`, world.nodeID, now-2*60_000))
	requests := &scheduledRequests{priority: jobs.PriorityBringsBack, running: map[ScanRoot]ScanProgress{
		{NodeID: world.nodeID, RootPath: "/media/running"}: {},
	}}
	schedule := NewScanSchedule(world.database, requests, world.settings, world.clock, slog.New(slog.DiscardHandler))
	asked, err := schedule.RescanUnavailable(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if want := []ScanRoot{{NodeID: world.nodeID, RootPath: "/media/away"}}; asked != 1 ||
		!slices.Equal(requests.asked, want) {
		t.Errorf("asked for %d scans, %v; want %v alone", asked, requests.asked, want)
	}
}

// The sweep asks each unavailable root's node whether it can be read before it scans it, outside
// every queue, whether or not a scan of it is in progress: one back comes back at once, its scan
// asked for by bringing it back; one not answering is not scanned, which would only wait on its
// disk; one readable on another disk is scanned, which judges it (D208, D327 §3). A scan waited 163 s
// on the node behind a viewer's read-through to bring a root back (staging, 2026-10-21).
func TestScanSchedule_ProbesAnUnavailableRootBeforeScanningIt(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	made := NewLibrary{
		Name: "Away", ChangeDetection: "manual", Kind: "movie", MetadataSource: "nfo",
		Folders: onNode(world.nodeID, "/media/dead", "/media/back", "/media/moved", "/media/running"),
	}
	if _, err := Create(t.Context(), world.database, world.clock, made); err != nil {
		t.Fatal(err)
	}
	long := world.clock.Now().UnixMilli() - 2*60_000
	storetest.ExecRaw(t, world.database.Path(), fmt.Sprintf(`INSERT INTO root_state
		(node_id, root_path, last_scan_outcome, last_scan_at_ms) VALUES
		(%[1]d, '/media/dead', 'unreadable', %[2]d), (%[1]d, '/media/back', 'unreadable', %[2]d),
		(%[1]d, '/media/moved', 'unreadable', %[2]d), (%[1]d, '/media/running', 'unreadable', %[2]d)`,
		world.nodeID, long), fmt.Sprintf(`INSERT INTO unavailable_place (node_id, path, root_path,
			unavailable_since_at_ms, cause) VALUES
		(%[1]d, '/media/dead', '/media/dead', %[2]d, 'unread'), (%[1]d, '/media/back', '/media/back', %[2]d, 'unread'),
		(%[1]d, '/media/moved', '/media/moved', %[2]d, 'unread'),
		(%[1]d, '/media/running', '/media/running', %[2]d, 'unread')`, world.nodeID, long))
	requests := &scheduledRequests{
		priority: jobs.PriorityBringsBack,
		running:  map[ScanRoot]ScanProgress{{NodeID: world.nodeID, RootPath: "/media/running"}: {}},
		probes: map[string]nodeproto.ProbeState{
			"/media/dead": nodeproto.ProbeNotAnswering, "/media/back": nodeproto.ProbeReadable,
			"/media/moved": nodeproto.ProbeReadable, "/media/running": nodeproto.ProbeReadable,
		},
		back: map[string]bool{"/media/back": true, "/media/running": true},
	}
	schedule := NewScanSchedule(world.database, requests, world.settings, world.clock, slog.New(slog.DiscardHandler))
	asked, err := schedule.RescanUnavailable(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	slices.Sort(requests.probed)
	if want := []string{"/media/back", "/media/dead", "/media/moved", "/media/running"}; !slices.Equal(requests.probed,
		want) {
		t.Errorf("roots probed: %q; want every unavailable one, %q", requests.probed, want)
	}
	if want := []ScanRoot{{NodeID: world.nodeID, RootPath: "/media/moved"}}; asked != 3 ||
		!slices.Equal(requests.asked, want) {
		t.Errorf("brought back or scanned %d, scans asked for %v; want two back and %v scanned", asked,
			requests.asked, want)
	}
}

// A library folder its node was not given is neither due a scan nor swept as unavailable, while the
// library's other folders are: its node could only refuse the listing, which it did, warned of three
// times, about every 16 minutes (staging, 2026-11-13). A hello that names it again asks its scan.
func TestScanSchedule_AsksNoScanOfAFolderItsNodeWasNotGiven(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	made := NewLibrary{
		Name: "Partly", ChangeDetection: "watch", Kind: "movie", MetadataSource: "nfo",
		Folders: onNode(world.nodeID, "/media/given", "/media/elsewhere", "/media/away"),
	}
	if _, err := Create(t.Context(), world.database, world.clock, made); err != nil {
		t.Fatal(err)
	}
	long := world.clock.Now().UnixMilli() - 2*60_000
	storetest.ExecRaw(t, world.database.Path(), fmt.Sprintf(`INSERT INTO unavailable_place
		(node_id, path, root_path, unavailable_since_at_ms, cause) VALUES
		(%[1]d, '/media/elsewhere', '/media/elsewhere', %[2]d, 'not_named'),
		(%[1]d, '/media/away', '/media/away', %[2]d, 'unread')`, world.nodeID, long))
	due := &scheduledRequests{}
	schedule := NewScanSchedule(world.database, due, world.settings, world.clock, slog.New(slog.DiscardHandler))
	if _, err := schedule.QueueDue(t.Context()); err != nil {
		t.Fatal(err)
	}
	if want := []ScanRoot{
		{NodeID: world.nodeID, RootPath: "/media/away"}, {NodeID: world.nodeID, RootPath: "/media/given"},
	}; !slices.Equal(due.asked, want) {
		t.Errorf("the due scans asked: %v; want %v, not the folder the node was not given", due.asked, want)
	}
	swept := &scheduledRequests{priority: jobs.PriorityBringsBack}
	schedule = NewScanSchedule(world.database, swept, world.settings, world.clock, slog.New(slog.DiscardHandler))
	if _, err := schedule.RescanUnavailable(t.Context()); err != nil {
		t.Fatal(err)
	}
	if want := []string{"/media/away"}; !slices.Equal(swept.probed, want) {
		t.Errorf("the sweep probed %q; want %q, not the folder the node was not given", swept.probed, want)
	}
	if want := []ScanRoot{{NodeID: world.nodeID, RootPath: "/media/away"}}; !slices.Equal(swept.asked, want) {
		t.Errorf("the sweep asked scans of %v; want %v alone", swept.asked, want)
	}
}

// A periodic scan that falls due while its root's scan runs is dropped, not queued behind it: no
// listing more, none marked to follow the running one; the period is counted again from the scan that
// ran, and the next one asks again (the owner, 2026-11-23: "If it can't queue because one is already
// running, it drops it and lets the next periodic scan try again later", D541 §4).
func TestScanSchedule_APeriodicScanDueWhileItsRootsScanRunsIsDroppedAndTheNextPeriodAsks(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	ctx := t.Context()
	err := bench.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		_, err := queries.SetLibraryChangeDetection(ctx, sqlcgen.SetLibraryChangeDetectionParams{
			ChangeDetection: "interval", CheckEveryHours: new(int64(6)), ID: bench.libraryID,
		})
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	schedule := NewScanSchedule(bench.database, bench.scans, bench.settings, bench.clock, slog.New(slog.DiscardHandler))
	queueDue := func() int {
		t.Helper()
		asked, err := schedule.QueueDue(ctx)
		if err != nil {
			t.Fatal(err)
		}
		return asked
	}
	if asked := queueDue(); asked != 1 {
		t.Fatalf("a root never scanned: the schedule asked for %d scans, want 1", asked)
	}
	bench.hand() // its listing is with the node: the scan runs
	bench.clock.Advance(7 * time.Hour)
	listings := bench.jobs.count(jobs.KindScan)
	if asked := queueDue(); asked != 0 || bench.jobs.count(jobs.KindScan) != listings || bench.isAnotherScanQueued() {
		t.Errorf("a period passed while the root's scan ran: asked %d, listings queued %d (was %d), another to "+
			"follow %v; want it dropped", asked, bench.jobs.count(jobs.KindScan), listings, bench.isAnotherScanQueued())
	}
	bench.list()
	if bench.isScanning() {
		t.Fatal("the root's scan did not end once listed")
	}
	bench.clock.Advance(5 * time.Hour)
	if asked := queueDue(); asked != 0 {
		t.Errorf("5 hours after the scan that ran, the schedule asked for %d scans; want none yet", asked)
	}
	bench.clock.Advance(time.Hour)
	if asked := queueDue(); asked != 1 {
		t.Errorf("a period after the scan that ran, the schedule asked for %d scans; want the next one", asked)
	}
}
