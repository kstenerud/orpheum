// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// attentionPages is what GET /needs-attention says needs the admin by page.
func attentionPages(t *testing.T, harness testHarness, token string) *api.AttentionPagesBody {
	t.Helper()
	got := harness.do(t, http.MethodGet, "/needs-attention", token, nil)
	var body api.NeedsAttentionBody
	if err := json.Unmarshal([]byte(got.body), &body); err != nil || got.status != http.StatusOK {
		t.Fatalf("GET /needs-attention = %d %s", got.status, got.body)
	}
	if body.Pages == nil {
		t.Fatalf("GET /needs-attention = %s, want the pages", got.body)
	}
	return body.Pages
}

// D538 §12: Library setup's items are each folder and disk offline, with its library, machine and
// path, the anchor its line links to; nothing is on the page while nothing is offline. The counts
// beside them say what they said before (TestNeedsAttention_CountsTheFoldersAndDisksOffline).
func TestNeedsAttention_PagesListEachPlaceOfflineWithItsMachineAndPath(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	if before := attentionPages(t, harness, admin); before.LibrarySetup != nil {
		t.Errorf("with nothing offline, Library setup lists %+v; want nothing", before.LibrarySetup)
	}
	storetest.ExecRaw(t, harness.databasePath,
		`INSERT INTO root_state (node_id, root_path, last_scan_outcome, last_scan_at_ms)
		 VALUES (1, '/media', 'unreadable', 9000)`,
		`INSERT INTO unavailable_place (node_id, path, root_path, unavailable_since_at_ms, cause)
		 VALUES (1, '/media', '/media', 5000, 'unread')`,
		`INSERT INTO root_mount (node_id, root_path, mount_path, filesystem_device, is_present)
		 VALUES (1, '/media', '/media/disk1', 21, 0)`,
		`INSERT INTO unavailable_place (node_id, path, root_path, unavailable_since_at_ms, cause)
		 VALUES (1, '/media/disk1', '/media', 3000, 'missing')`)
	page := attentionPages(t, harness, admin).LibrarySetup
	if page == nil || !page.IsProblem || page.ItemCount != 2 || len(page.Items) != 2 {
		t.Fatalf("Library setup = %+v; want two problems", page)
	}
	byKind := map[string]api.AttentionItemBody{}
	for _, item := range page.Items {
		byKind[item.Kind] = item
	}
	folder := byKind["folderOffline"]
	if folder.NodeName == "" {
		t.Fatalf("the folder offline = %+v; want its machine named", folder)
	}
	wantFolder := api.AttentionItemBody{
		Kind: "folderOffline", IsProblem: true, ProblemBeganAtMs: 5000, LibraryID: 1, LibraryName: folder.LibraryName,
		NodeName: folder.NodeName, RootPath: "/media",
	}
	if folder != wantFolder {
		t.Errorf("the folder offline = %+v; want library 1's /media on its machine since 5000", folder)
	}
	wantDisk := wantFolder
	wantDisk.Kind, wantDisk.ProblemBeganAtMs, wantDisk.MountPath = "diskOffline", 3000, "/media/disk1"
	if disk := byKind["diskOffline"]; disk != wantDisk {
		t.Errorf("the disk offline = %+v; want /media/disk1 inside library 1's /media since 3000", disk)
	}
}

// D538 §12, D837: Diagnostics' items put its problems before its checks: the jobs failed within the
// job health window (the Jobs page's count) are a problem; the doctor's warnings after them are not.
// An admin's shell read carries how many of the pages' items are counted, and not the pages (D723 §5);
// GET /needs-attention carries the same total beside them (D723 §7).
func TestNeedsAttention_PagesPutDiagnosticsWorkFailingBeforeItsChecks(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	failTwoJobs(t, harness)
	page := attentionPages(t, harness, admin).Diagnostics
	if page == nil || !page.IsProblem || len(page.Items) == 0 || page.ItemCount != len(page.Items) {
		t.Fatalf("Diagnostics = %+v; want its problems", page)
	}
	failing := api.AttentionItemBody{Kind: "workFailing", IsProblem: true, Count: 2, WindowHours: 24}
	if first := page.Items[0]; first != failing {
		t.Errorf("Diagnostics' first item = %+v; want two jobs failed in 24 hours, a problem", first)
	}
	for index, item := range page.Items[1:] {
		if item.IsProblem || item.Kind != "finding" || item.Finding == nil ||
			item.Finding.Verdict != api.VerdictWarning {
			t.Errorf("Diagnostics' item %d = %+v; want only the doctor's warnings after the problem", index+1, item)
		}
	}
	counted := countedInAll(attentionPages(t, harness, admin))
	if got, want := shellAttentionCount(t, harness, admin), counted; got != want {
		t.Errorf("GET /me?shell=true's attention count = %d; want every page's problems, %d", got, want)
	}
	if got, want := needsAttentionCount(t, harness, admin), shellAttentionCount(t, harness, admin); got != want {
		t.Errorf("GET /needs-attention's attentionCount = %d; want the shell's, %d", got, want)
	}
}

// needsAttentionCount is the total GET /needs-attention says needs the admin; the test fails where it
// says none (D723 §7).
func needsAttentionCount(t *testing.T, harness testHarness, token string) int {
	t.Helper()
	got := harness.do(t, http.MethodGet, "/needs-attention", token, nil)
	var body struct {
		AttentionCount *int `json:"attentionCount"`
	}
	if err := json.Unmarshal([]byte(got.body), &body); err != nil || body.AttentionCount == nil {
		t.Fatalf("GET /needs-attention = %d %s; want its attentionCount", got.status, got.body)
	}
	return *body.AttentionCount
}

// D543: a machine whose prepared directory is parked for want of room, a run refused for its disk,
// is a problem on Diagnostics, named with its disk's free space and floor as its last status said them,
// in place of the destination down; it clears once its status shows room and unparks it.
func TestNeedsAttention_PagesSayAMachinesDiskIsTooFullUntilItHasRoom(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media/films")
	harness.nodes.prepared = &nodeproto.PreparedUsage{
		UsedBytes: 3 << 30, BudgetBytes: 200 << 30, DiskUsedPercent: 90, DiskUsedLimitPercent: 95,
		DiskAvailableBytes: 2 << 30, DiskMinFreeBytes: 5 << 30,
	}
	harness.queue.Park(t.Context(), jobs.Parking{
		Destination: jobs.PreparedDirectoryDestination(1), Reason: "its disk has no room", AwaitsSignal: true,
	})
	system := attentionPages(t, harness, admin).Diagnostics
	if system == nil {
		t.Fatal("Diagnostics lists nothing; want the machine's disk too full")
	}
	full := diskFullOn(t, system)
	if full == nil || !full.IsProblem || full.NodeName != "local" || full.ProblemBeganAtMs == 0 ||
		full.Prepared == nil || full.Prepared.DiskAvailableBytes != 2<<30 || full.Prepared.DiskMinFreeBytes != 5<<30 ||
		full.Prepared.DiskUsedPercent != 90 || full.Prepared.DiskUsedLimitPercent != 95 {
		t.Fatalf("Diagnostics' disk too full = %+v; want local's, a problem, with 2 GiB free of a 5 GiB floor", full)
	}
	harness.queue.Unpark(t.Context(), jobs.PreparedDirectoryDestination(1))
	if cleared := attentionPages(t, harness, admin).Diagnostics; cleared != nil {
		if item := diskFullOn(t, cleared); item != nil {
			t.Errorf("Diagnostics once the machine has room lists %+v; want it cleared", item)
		}
	}
}

// diskFullOn is the page's disk too full, if it lists one; a destination down beside it fails, since
// a machine's disk too full is said in its place (D543).
func diskFullOn(t *testing.T, page *api.AttentionPageBody) *api.AttentionItemBody {
	t.Helper()
	var full *api.AttentionItemBody
	for _, item := range page.Items {
		if item.Kind == "diskFull" {
			full = &item
		}
		if item.Kind == "destinationDown" {
			t.Errorf("Diagnostics lists %+v; want the machine's disk said as too full, not as a destination down", item)
		}
	}
	return full
}

// countedInAll is how many items of every page of pages the navigation counts (D831): the problems
// and the notices that end when an admin looks. Each page's items are listed in full.
func countedInAll(pages *api.AttentionPagesBody) int {
	count := 0
	for _, page := range []*api.AttentionPageBody{
		pages.TitlesToCheck, pages.LibrarySetup, pages.Settings, pages.Diagnostics, pages.Network, pages.Update,
	} {
		if page == nil {
			continue
		}
		for _, item := range page.Items {
			if item.IsProblem || item.Kind == "failedFiles" || item.Kind == "problemReportNew" {
				count++
			}
		}
	}
	return count
}

// shellAttentionCount is how many things need the admin as an admin's shell read says it.
func shellAttentionCount(t *testing.T, harness testHarness, token string) int {
	t.Helper()
	var shell struct {
		Shell map[string]json.RawMessage `json:"shell"`
	}
	got := harness.do(t, http.MethodGet, "/me?shell=true", token, nil)
	if err := json.Unmarshal([]byte(got.body), &shell); err != nil {
		t.Fatalf("GET /me?shell=true = %d %s", got.status, got.body)
	}
	if lists, has := shell.Shell["needsAttention"]; has {
		t.Errorf("GET /me?shell=true carries needsAttention %s; want its count alone (D723 §5)", lists)
	}
	var count int
	if err := json.Unmarshal(shell.Shell["attentionCount"], &count); err != nil {
		t.Fatalf("GET /me?shell=true's attentionCount = %s: %v", shell.Shell["attentionCount"], err)
	}
	return count
}

// failTwoJobs fails two read-through jobs for good, two hours before now.
func failTwoJobs(t *testing.T, harness testHarness) {
	t.Helper()
	for fileID := range int64(2) {
		if _, err := harness.queue.Enqueue(t.Context(), jobs.Request{
			Kind: jobs.KindReadThrough, Target: jobs.Target{FileID: fileID + 1}, Reason: "test",
		}); err != nil {
			t.Fatal(err)
		}
	}
	failing := harness.queue.NewRunner(jobs.KindReadThrough, func(context.Context, jobs.Job) error {
		return jobs.MarkPermanent(errors.New("the file is unreadable"))
	})
	for range 2 {
		if err := failing.RunDue(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	harness.clock.Advance(2 * time.Hour)
}

// D538 §12, D831: Titles to check's items are notices, shown and not counted: a film with no sound
// still plays, without it, and a standing notice would keep "Nothing needs you" from showing.
func TestNeedsAttention_PagesCountTitlesToCheckAsNotices(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	if before := attentionPages(t, harness, admin); before.TitlesToCheck != nil {
		t.Errorf("with every title well, Titles to check lists %+v; want nothing", before.TitlesToCheck)
	}
	librarytest.Title(t, harness.database, librarytest.TitleSpec{ID: 11, Library: 1, Year: 1950, AddedAtMs: 3})
	librarytest.Version(t, harness.database, librarytest.VersionSpec{ID: 3, TitleID: 11, CreatedAtMs: 3})
	librarytest.File(t, harness.database, librarytest.FileSpec{
		ID: 3, LibraryID: 1, NodeID: 1, Path: "/m/Mister 517 (1950).mp4", SizeBytes: 1000, PayloadHash: []byte{0x03},
		Filing: "listed", VersionID: 3,
	})
	librarytest.Stream(t, harness.database,
		librarytest.StreamSpec{BytesFile: 3, StreamIndex: 0, Kind: "video", Codec: "h264"})
	page := attentionPages(t, harness, admin).TitlesToCheck
	want := api.AttentionItemBody{Kind: "filmsWithoutSound", Count: 1}
	if page == nil || page.IsProblem || page.ItemCount != 1 || len(page.Items) != 1 || page.Items[0] != want {
		t.Errorf("Titles to check = %+v; want one film without sound, a notice", page)
	}
	if got := shellAttentionCount(t, harness, admin); got != 0 {
		t.Errorf("with a film without sound alone, the attention count = %d; want 0, a notice not counted", got)
	}
}
