// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport_test

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/problemreport"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/host"
	"github.com/kstenerud/orpheum/internal/platform/localtime"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// keeperStart is when the keeper's tests make their reports.
var keeperStart = time.Date(2026, 11, 19, 12, 0, 0, 0, time.UTC)

// fakeNodes answers for the nodes: each node's lines, its error, and how it was last heard.
type fakeNodes struct {
	mutex       sync.Mutex
	lines       map[int64][]slogx.Line
	earlier     map[int64][]slogx.Line
	failures    map[int64]error
	connections map[int64]nodes.Connection
	asked       []int64
}

func (fake *fakeNodes) RecentLog(_ context.Context, nodeID int64) (nodeproto.RecentLog, error) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.asked = append(fake.asked, nodeID)
	if err := fake.failures[nodeID]; err != nil {
		return nodeproto.RecentLog{}, err
	}
	var log, earlier nodeproto.RecentLog
	log.Add(fake.lines[nodeID]...)
	earlier.Add(fake.earlier[nodeID]...)
	log.Earlier = earlier.Lines
	return log, nil
}

func (fake *fakeNodes) NodeConnection(_ context.Context, nodeID int64) (nodes.Connection, time.Time) {
	connection, found := fake.connections[nodeID]
	if !found {
		return nodes.AwaitingHello, time.Time{}
	}
	return connection, keeperStart.Add(-4 * time.Hour)
}

// keeperFixture is a keeper over a migrated database, the core's recent log and fake nodes.
type keeperFixture struct {
	keeper   *problemreport.Keeper
	database *store.Database
	clock    *clocktest.Fake
	nodes    *fakeNodes
	userID   int64
	// coreLog logs into the core's recent log.
	coreLog *slog.Logger
	// logs is what the keeper said.
	logs *strings.Builder
}

func newKeeperFixture(t *testing.T) *keeperFixture {
	t.Helper()
	database := storetest.OpenMigrated(t)
	clock := clocktest.NewFake(keeperStart)
	recent := slogx.NewRecent(slogx.ProcessRecentLimits())
	coreLogger, err := slogx.NewKeeping(&strings.Builder{}, slogx.FormatJSON, slog.LevelInfo, recent)
	if err != nil {
		t.Fatal(err)
	}
	record := slog.NewRecord(keeperStart.Add(-time.Minute), slog.LevelDebug, "the core's detail", 0)
	if err = coreLogger.Handler().Handle(t.Context(), record); err != nil {
		t.Fatal(err)
	}
	fake := &fakeNodes{
		lines: map[int64][]slogx.Line{}, failures: map[int64]error{}, connections: map[int64]nodes.Connection{},
	}
	logs := &strings.Builder{}
	keeper := problemreport.NewKeeper(problemreport.Parts{
		Database: database, Clock: clock, Version: "v0.9.0", Recent: recent, NodeLogs: fake, Connections: fake,
		House: func() string { return "hillhouse" }, Logger: slog.New(slog.NewJSONHandler(logs, nil)),
	})
	return &keeperFixture{
		keeper: keeper, database: database, clock: clock, nodes: fake, logs: logs, coreLog: coreLogger,
		userID: storetest.InsertUser(t, database, "danielle", "user"),
	}
}

// addNode enrols a node named name.
func (fixture *keeperFixture) addNode(t *testing.T, name string) int64 {
	t.Helper()
	var nodeID int64
	err := fixture.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		var inserting error
		nodeID, inserting = queries.InsertNode(t.Context(), sqlcgen.InsertNodeParams{
			Name: name, EnrolledAtMs: keeperStart.UnixMilli(),
		})
		return inserting
	})
	if err != nil {
		t.Fatal(err)
	}
	return nodeID
}

// report makes a report of words.
func (fixture *keeperFixture) report(t *testing.T, words string) int64 {
	t.Helper()
	reportID, err := fixture.keeper.Make(t.Context(), problemreport.Request{
		UserID: fixture.userID, DeviceID: 41, DeviceName: "lounge telly", Words: words, Page: "/watch/12",
		Device: []problemreport.Fact{{Name: "Browser", Value: "Firefox 158"}},
		Playback: &problemreport.PlaybackRequest{
			PlaybackID: 3, ItemID: 12, Position: 90 * time.Second, Quality: "1080p", State: "stalled",
		},
	})
	if err != nil {
		t.Fatalf("Make: %v", err)
	}
	return reportID
}

// download is the report in form.
func (fixture *keeperFixture) download(t *testing.T, reportID int64, form problemreport.Form) string {
	t.Helper()
	rendered, err := fixture.keeper.Download(t.Context(), reportID, problemreport.Options{Form: form})
	if err != nil {
		t.Fatalf("Download %s: %v", form, err)
	}
	return rendered.Whole
}

// A report holds the core's recent log, a debug line among it, each connected node's, and names
// every node that gave none absent, with why and when it was last heard (D524 §3).
func TestMake_KeepsTheCoresAndEachNodesLogAndNamesANodeThatGaveNoneAbsent(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	answering := fixture.addNode(t, "garage")
	failing := fixture.addNode(t, "attic")
	fixture.addNode(t, "cellar") // never heard since the core started
	fixture.nodes.connections[answering] = nodes.Connected
	fixture.nodes.connections[failing] = nodes.Connected
	fixture.nodes.lines[answering] = []slogx.Line{{
		Time: keeperStart.Add(-time.Second), Level: slog.LevelDebug, Message: "the node's detail",
		Fields: []slogx.Field{{Key: "fileId", Value: slog.Int64Value(77)}},
	}}
	fixture.nodes.failures[failing] = errors.New("context deadline exceeded")

	full := fixture.download(t, fixture.report(t, "it stalled"), problemreport.FormFull)
	for _, want := range []string{
		"the core's detail", "the node's detail", "77", "context deadline exceeded", "last heard 4h0m0s ago",
		"not heard since the core started", "it stalled", "stalled", "1080p", "Firefox 158",
	} {
		if !strings.Contains(full, want) {
			t.Errorf("the full report does not say %q:\n%s", want, full)
		}
	}
	if len(fixture.nodes.asked) != 2 {
		t.Errorf("asked nodes %v for their logs; want the two connected ones alone", fixture.nodes.asked)
	}
}

// A report made days after a playback still holds the playback's own lines, kept a week, though the
// core's other lines of then are gone (D761 §7).
func TestMake_HoldsAPlaybacksLinesFromDaysBefore(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	threeDaysBefore := keeperStart.Add(-3 * 24 * time.Hour)
	for _, logged := range []struct {
		logger  *slog.Logger
		message string
	}{
		{fixture.coreLog.With(slogx.PlaybackIDKey, int64(3)), "the playback's slow chunk"},
		{fixture.coreLog, "the core's other step"},
	} {
		record := slog.NewRecord(threeDaysBefore, slog.LevelInfo, logged.message, 0)
		if err := logged.logger.Handler().Handle(t.Context(), record); err != nil {
			t.Fatal(err)
		}
	}

	full := fixture.download(t, fixture.report(t, "it stalled on Monday"), problemreport.FormFull)
	if !strings.Contains(full, "the playback's slow chunk") {
		t.Errorf("the report does not hold the playback's line of three days before:\n%s", full)
	}
	if strings.Contains(full, "the core's other step") {
		t.Errorf("the report holds the core's other line of three days before, kept a day alone:\n%s", full)
	}
}

// The shareable download hides every name the database holds that says whose the report is, found
// in the person's own words too: a person's, a device's, a node's, a library's, the house's
// (D524 §4).
func TestDownload_TheShareableFormHidesTheNamesTheDatabaseHolds(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	fixture.addNode(t, "garagebox")
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO library (name, kind, metadata_source, change_detection, check_every_hours, is_writable,
			created_at_ms)
		 VALUES ('grandmas shelf', 'movie', 'tmdb', 'manual', 6, 0, 1)`)
	words := "danielle on the lounge telly: grandmas shelf from garagebox stalls at hillhouse"
	reportID := fixture.report(t, words)

	shareable := fixture.download(t, reportID, problemreport.FormShareable)
	for _, name := range []string{"danielle", "lounge telly", "grandmas shelf", "garagebox", "hillhouse"} {
		if strings.Contains(shareable, name) {
			t.Errorf("the shareable report names %q:\n%s", name, shareable)
		}
	}
	if full := fixture.download(t, reportID, problemreport.FormFull); !strings.Contains(full, words) {
		t.Errorf("the full report does not hold the words as said:\n%s", full)
	}
}

// One person makes no more than PerPersonPerHour reports in an hour, and may again an hour on.
func TestMake_RefusesAPersonPastTheirReportsInAnHour(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	for range problemreport.PerPersonPerHour {
		fixture.report(t, "again")
	}
	request := problemreport.Request{UserID: fixture.userID, Words: "once more"}
	if _, err := fixture.keeper.Make(t.Context(), request); !errors.Is(err, problemreport.ErrTooMany) {
		t.Errorf("one report past the hour's = %v; want ErrTooMany", err)
	}
	fixture.clock.Advance(time.Hour)
	if _, err := fixture.keeper.Make(t.Context(), request); err != nil {
		t.Errorf("a report an hour on = %v; want it made", err)
	}
}

// A report is listed, newest first, until it is 60 days old; then it is listed no longer, cannot
// be downloaded, and Expire deletes it (D524 §4).
func TestList_AReportGoesAfterSixtyDays(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	old := fixture.report(t, "the old one")
	fixture.clock.Advance(24 * time.Hour)
	newer := fixture.report(t, "the newer one")
	listed, err := fixture.keeper.List(t.Context(), problemreport.Before{}, 10)
	if err != nil || len(listed) != 2 || listed[0].ID != newer || listed[0].UserName != "danielle" ||
		listed[0].Words != "the newer one" || listed[0].Version != "v0.9.0" {
		t.Fatalf("List = %+v, %v; want the newer report first, then the old", listed, err)
	}

	fixture.clock.Advance(problemreport.KeptFor - 24*time.Hour + time.Millisecond)
	listed, err = fixture.keeper.List(t.Context(), problemreport.Before{}, 10)
	if err != nil || len(listed) != 1 || listed[0].ID != newer {
		t.Errorf("List 60 days on = %+v, %v; want the newer report alone", listed, err)
	}
	_, err = fixture.keeper.Download(t.Context(), old, problemreport.Options{Form: problemreport.FormFull})
	if !errors.Is(err, problemreport.ErrNoReport) {
		t.Errorf("Download of the old report = %v; want ErrNoReport", err)
	}
	if err = fixture.keeper.Expire(t.Context()); err != nil {
		t.Fatal(err)
	}
	if rows := storetest.QueryRaw(t, fixture.database.Path(), "SELECT id FROM problem_report"); len(rows) != 1 {
		t.Errorf("after Expire the table holds %v; want the newer report alone", rows)
	}
}

// List pages the reports, the newest first: a page holds at most its limit, and the next starts
// just after its last report (D891 §3).
func TestList_PagesTheReportsNewestFirst(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	old := fixture.report(t, "the old one")
	fixture.clock.Advance(24 * time.Hour)
	newer := fixture.report(t, "the newer one")
	first, err := fixture.keeper.List(t.Context(), problemreport.Before{}, 1)
	if err != nil || len(first) != 1 || first[0].ID != newer {
		t.Fatalf("List's first page of one = %+v, %v; want the newer report alone", first, err)
	}
	second, err := fixture.keeper.List(t.Context(),
		problemreport.Before{MadeAtMs: first[0].MadeAt.UnixMilli(), ID: first[0].ID}, 1)
	if err != nil || len(second) != 1 || second[0].ID != old {
		t.Errorf("List's page after the newer report = %+v, %v; want the old report alone", second, err)
	}
}

// Delete deletes one report at once, and says when there was none to delete.
func TestDelete_TakesOneReportAtOnce(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	kept, deleting := fixture.report(t, "kept"), fixture.report(t, "deleted")
	if deleted, err := fixture.keeper.Delete(t.Context(), deleting); err != nil || !deleted {
		t.Errorf("Delete = %v, %v; want it deleted", deleted, err)
	}
	if deleted, err := fixture.keeper.Delete(t.Context(), deleting); err != nil || deleted {
		t.Errorf("Delete again = %v, %v; want none deleted", deleted, err)
	}
	listed, err := fixture.keeper.List(t.Context(), problemreport.Before{}, 10)
	if err != nil || len(listed) != 1 || listed[0].ID != kept {
		t.Errorf("List after Delete = %+v, %v; want the kept report alone", listed, err)
	}
}

// "made a problem report" says the device it was made from and the playback open on it, so a
// tester's own device and playback can be found in the log's lines (the logging drill of
// 2026-12-01).
func TestMake_SaysTheDeviceAndThePlaybackItWasMadeFrom(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	reportID := fixture.report(t, "it froze")
	want := fmt.Sprintf(`"msg":"made a problem report","logEvent":"problemReportMade","reportId":%d,"userId":%d,`+
		`"deviceId":41,"playbackId":3`,
		reportID, fixture.userID)
	if logged := fixture.logs.String(); !strings.Contains(logged, want) {
		t.Errorf("the log does not say %s:\n%s", want, logged)
	}
}

// A report whose playback names no playback, a cast's remote's that knew none of its receiver's,
// says no playbackId at all, not playbackId=0 (proposals-2026-12-02 E6).
func TestMake_SaysNoPlaybackIDWhereThePlaybackNamesNone(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	if _, err := fixture.keeper.Make(t.Context(), problemreport.Request{
		UserID: fixture.userID, DeviceID: 41, Words: "the cast froze", Page: "/cast",
		Playback: &problemreport.PlaybackRequest{ItemID: 12, Position: 90 * time.Second, State: "playing"},
	}); err != nil {
		t.Fatal(err)
	}
	if made := testutil.LineWith(t, fixture.logs.String(), "problemReportMade"); strings.Contains(made, "playbackId") {
		t.Errorf("problemReportMade = %s; want no playbackId where the playback names none", made)
	}
}

// A report takes a node's lines from before it last started, which the node sends, under a name of
// their own before the node's own (proposals-2026-12-02 E4).
func TestMake_TakesANodesLinesFromBeforeItLastStarted(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	nodeID := fixture.addNode(t, "basement")
	line := func(message string) []slogx.Line {
		return []slogx.Line{{Time: keeperStart.Add(-time.Hour), Level: slog.LevelInfo, Message: message}}
	}
	fixture.nodes.lines[nodeID] = line("the node started again")
	fixture.nodes.earlier = map[int64][]slogx.Line{nodeID: line("the node stopped as its disk hung")}
	fixture.nodes.connections[nodeID] = nodes.Connected
	whole := fixture.download(t, fixture.report(t, "it stopped"), problemreport.FormFull)
	earlier := strings.Index(whole, "### node basement, before it last started")
	hung := strings.Index(whole, "the node stopped as its disk hung")
	own := strings.Index(whole, "### node basement\n")
	started := strings.LastIndex(whole, "the node started again")
	if earlier < 0 || hung < earlier || own < hung || started < own {
		t.Errorf("the report does not hold the node's line from before its start under its own name, "+
			"before the node's own:\n%s", whole)
	}
}

// A report keeps the device's clock as it sent the report and the core's zone as it was made, the
// admin's setting or the machine's, and says them in either form (proposals-2026-12-02 E3a, E3b).
func TestMake_KeepsTheDevicesClockAndTheCoresZone(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	fixture.keeper = problemreport.NewKeeper(problemreport.Parts{
		Database: fixture.database, Clock: fixture.clock, Version: "v0.9.0", NodeLogs: fixture.nodes,
		Connections: fixture.nodes, Logger: slog.New(slog.DiscardHandler),
		Zone: func(context.Context) (localtime.Zone, bool, error) {
			zone, err := localtime.Named("Europe/Berlin")
			return zone, true, err
		},
	})
	reportID, err := fixture.keeper.Make(t.Context(), problemreport.Request{
		UserID: fixture.userID, Words: "the times are off", Page: "/",
		DeviceNow: keeperStart.Add(1500 * time.Millisecond),
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, form := range []problemreport.Form{problemreport.FormShareable, problemreport.FormFull} {
		whole := fixture.download(t, reportID, form)
		for _, said := range []string{
			"- The core's time zone: `Europe/Berlin`, the admin's setting, UTC+01:00 when the report was made.",
			"- The device's clock: 2026-11-19T12:00:01.500Z as it sent the report, 1500 ms ahead of the core's",
		} {
			if !strings.Contains(whole, said) {
				t.Errorf("the %s form does not say %q:\n%s", form, said, whole)
			}
		}
	}
}

// A report's Folders section joins the id a line names a folder by to its node and path, the path
// and the node tagged in the shareable form and named in the full (proposals-2026-12-02 E1).
func TestDownload_TheFoldersSectionJoinsAFoldersIDToItsPath(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	nodeID := fixture.addNode(t, "garagebox")
	folderID := nodes.FolderID(t.Context(), fixture.database, slog.New(slog.DiscardHandler), nodeID, "/srv/grandmas")
	reportID := fixture.report(t, "the scan stalls")
	row := fmt.Sprintf("| %d | ", folderID)

	shareable := fixture.download(t, reportID, problemreport.FormShareable)
	if !strings.Contains(shareable, "## Folders") || !strings.Contains(shareable, row) {
		t.Errorf("the shareable report has no row of folder %d:\n%s", folderID, shareable)
	}
	for _, name := range []string{"grandmas", "garagebox"} {
		if strings.Contains(shareable, name) {
			t.Errorf("the shareable report names %q:\n%s", name, shareable)
		}
	}
	if full := fixture.download(t, reportID, problemreport.FormFull); !strings.Contains(full,
		row+"garagebox | /srv/grandmas |") {
		t.Errorf("the full report does not join folder %d to garagebox's /srv/grandmas:\n%s", folderID, full)
	}
}

// insertDevice adds one of the fixture's person's account devices, signed in at signedIn.
func (fixture *keeperFixture) insertDevice(t *testing.T, name, platform string, signedIn time.Time) int64 {
	t.Helper()
	var deviceID int64
	err := fixture.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		var inserting error
		deviceID, inserting = queries.InsertDevice(t.Context(), sqlcgen.InsertDeviceParams{
			UserID: &fixture.userID, Name: name, Platform: platform, SignedInAtMs: signedIn.UnixMilli(),
		})
		return inserting
	})
	if err != nil {
		t.Fatal(err)
	}
	return deviceID
}

// A report lists the account devices it names: its reporter's first, then each its lines name by
// deviceId or a key ending in DeviceId, each once, saying when each was added, last signed in and
// removed, its name tagged in the shareable form. It lists at most 50 and says how many it left out
// (proposals-2026-12-02 E3c).
func TestDownload_TheDevicesSectionListsTheReportersDeviceAndEachItsLinesName(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	added := keeperStart.Add(-48 * time.Hour)
	reporters := fixture.insertDevice(t, "lounge telly", "firetv", added)
	partners := fixture.insertDevice(t, "kitchen tablet", "android", added)
	removed := fixture.insertDevice(t, "old laptop", "web", added)
	err := fixture.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return queries.RemoveDevice(t.Context(), sqlcgen.RemoveDeviceParams{
			ID: removed, RemovedAtMs: new(keeperStart.Add(-time.Hour).UnixMilli()),
		})
	})
	if err != nil {
		t.Fatal(err)
	}
	node := fixture.addNode(t, "garage")
	fixture.nodes.connections[node] = nodes.Connected
	var lines []slogx.Line
	// The reporter's own: a line naming another person's device, or one the database does not
	// hold, is left out of the report (D643 §7).
	for range problemreport.MaxDevices {
		more := fixture.insertDevice(t, "spare", "web", added)
		lines = append(lines, slogx.Line{
			Time: keeperStart.Add(-time.Minute), Level: slog.LevelInfo, Message: "left",
			Fields: []slogx.Field{{Key: "memberDeviceId", Value: slog.Int64Value(more)}},
		})
	}
	lines = append(lines, slogx.Line{
		Time: keeperStart.Add(-time.Second), Level: slog.LevelInfo, Message: "joined",
		Fields: []slogx.Field{
			{Key: "deviceId", Value: slog.Int64Value(reporters)},
			{Key: "watch.partnerDeviceId", Value: slog.Int64Value(partners)},
			{Key: "toDeviceId", Value: slog.StringValue(fmt.Sprint(removed))},
		},
	})
	fixture.nodes.lines[node] = lines
	reportID, err := fixture.keeper.Make(t.Context(), problemreport.Request{
		UserID: fixture.userID, DeviceID: reporters, DeviceName: "lounge telly", Words: "it stalled",
	})
	if err != nil {
		t.Fatalf("Make: %v", err)
	}

	full := fixture.download(t, reportID, problemreport.FormFull)
	stamp := added.Format(time.RFC3339)
	rows := []string{
		fmt.Sprintf("| %d | lounge telly | firetv | %s | %s | no |", reporters, stamp, stamp),
		fmt.Sprintf("| %d | kitchen tablet | android | %s | %s | no |", partners, stamp, stamp),
		fmt.Sprintf("| %d | old laptop | web | %s | %s | %s |", removed, stamp, stamp,
			keeperStart.Add(-time.Hour).Format(time.RFC3339)),
	}
	at := strings.Index(full, "## Devices")
	if at < 0 {
		t.Fatalf("the full report has no Devices section:\n%s", full)
	}
	section := full[at:]
	previous := ""
	for _, row := range rows {
		if !strings.Contains(section, row) {
			t.Errorf("the Devices section has no row %q:\n%s", row, section)
		}
		if previous != "" && strings.Index(section, previous) > strings.Index(section, row) {
			t.Errorf("row %q comes before %q; want the reporter's, then the newest line's:\n%s",
				row, previous, section)
		}
		previous = row
	}
	if !strings.Contains(section, "*3 more devices the report's lines name are left out.*") {
		t.Errorf("the Devices section does not say 53 named less the 50 listed are left out:\n%s", section)
	}
	shareable := fixture.download(t, reportID, problemreport.FormShareable)
	if !strings.Contains(shareable, "## Devices") || !strings.Contains(shareable, fmt.Sprintf("| %d | ", partners)) {
		t.Errorf("the shareable report has no row of device %d:\n%s", partners, shareable)
	}
	for _, name := range []string{"lounge telly", "kitchen tablet", "old laptop"} {
		if strings.Contains(shareable, name) {
			t.Errorf("the shareable report names device %q:\n%s", name, shareable)
		}
	}
}

// The inventory's row of a machine's operating system: all of it in Copy details, a fact the
// machine does not say left out.
func TestMachineFacts_SayTheOperatingSystemInFull(t *testing.T) {
	t.Parallel()
	facts := problemreport.MachineFacts(host.System{
		Distribution: "Debian GNU/Linux", Description: "Debian GNU/Linux 13 (trixie)", Release: "13",
		Kernel: "6.12.48", Platform: "linux/amd64",
	})
	named := map[string]string{}
	for _, fact := range facts {
		named[fact.Name] = fact.Value
	}
	if !strings.Contains(named["System"], " CPUs") {
		t.Errorf("System = %q, want its platform, Go version and CPUs", named["System"])
	}
	want := map[string]string{
		"Distributor": "Debian GNU/Linux", "Description": "Debian GNU/Linux 13 (trixie)", "Release": "13",
		"Kernel": "6.12.48",
	}
	for name, value := range want {
		if named[name] != value {
			t.Errorf("%s = %q, want %q", name, named[name], value)
		}
	}
	if _, isThere := named["Codename"]; isThere || len(facts) != len(want)+1 {
		t.Errorf("facts = %v, want no Codename, which the machine did not say", facts)
	}
}
