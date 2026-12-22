// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"errors"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// lastSent is the work last sent to the node of the type given.
func (bench *scanBench) lastSent(workType nodeproto.CommandType) nodeproto.Work {
	bench.t.Helper()
	for _, command := range slices.Backward(bench.sent.commands) {
		if command.Type == workType {
			return command.Work
		}
	}
	bench.t.Fatalf("no %s was sent to the node", workType)
	return nodeproto.Work{}
}

// deliverListing hands the core the node's result of the listing last sent, as a node's result
// reaches it (nodes.Exchanges.Deliver): its recorder keeps what it lists, then its job hears how it
// ended.
func (bench *scanBench) deliverListing(job jobs.Job, result nodeproto.Result) error {
	bench.t.Helper()
	work := bench.lastSent(nodeproto.CommandList)
	result.Work = &work
	if err := bench.scans.RecordListing(bench.t.Context(), bench.nodeID, result); err != nil {
		return err
	}
	return bench.scans.ScanAssignee(nil).Answer(bench.t.Context(), job, nodes.Attempt{NodeID: bench.nodeID}, result)
}

// deliverExamined hands the core what the node read of the batch last sent, as deliverListing does a
// listing.
func (bench *scanBench) deliverExamined(job jobs.Job, records ...nodeproto.ScanRecord) error {
	bench.t.Helper()
	work := bench.lastSent(nodeproto.CommandExamine)
	result := nodeproto.Result{Work: &work, Examined: &nodeproto.Examined{Records: records}}
	if err := bench.scans.RecordExamined(bench.t.Context(), bench.nodeID, result); err != nil {
		return err
	}
	return bench.scans.ExamineAssignee(nil).Answer(bench.t.Context(), job, nodes.Attempt{NodeID: bench.nodeID}, result)
}

// framedListing is records framed as a whole listing of the root is.
func framedListing(records ...nodeproto.ScanRecord) *nodeproto.Listing {
	listing := append([]nodeproto.ScanRecord{{Type: nodeproto.RecordScanBegin, ScanBegin: &nodeproto.ScanBegin{
		RootPath: root, FilesystemDevice: 7, IsMountPoint: true,
	}}}, records...)
	return &nodeproto.Listing{Records: append(listing, nodeproto.ScanRecord{
		Type: nodeproto.RecordScanComplete, ScanComplete: &nodeproto.ScanComplete{RootPath: root},
	})}
}

// isListed is whether the scan in progress has its listing taken.
func (bench *scanBench) isListed() bool {
	bench.t.Helper()
	scans, err := bench.cache.Read().ListScans(bench.t.Context())
	if err != nil || len(scans) != 1 {
		bench.t.Fatalf("the scans in progress are %+v (%v), want one", scans, err)
	}
	return scans[0].ListedAt != nil
}

// handedListing starts a scan of the root and hands its listing to the node: the listing it sent.
func (bench *scanBench) handedListing() nodeproto.List {
	bench.t.Helper()
	if err := bench.scans.Request(bench.t.Context(), bench.nodeID, root, jobs.PriorityPersonsRequest); err != nil {
		bench.t.Fatal(err)
	}
	bench.hand()
	sent := *bench.sent.commands[len(bench.sent.commands)-1].List
	if sent.Scan.ID == 0 || sent.Scan.StartedAtMs == 0 {
		bench.t.Fatalf("the listing sent names scan %+v, want the scan in progress", sent.Scan)
	}
	return sent
}

// listingFor is a node's result of the listing sent, naming scan.
func listingFor(sent nodeproto.List, scan nodeproto.ScanOf) nodeproto.Result {
	sent.Scan = scan
	return nodeproto.Result{
		Work:    &nodeproto.Work{Type: nodeproto.CommandList, List: &sent},
		Listing: framedListing(listedFile("Arkon.mkv", 5, 1)),
	}
}

// A node's listing is kept by the scan its work names, whether or not the core still holds the
// attempt that asked: one that comes after its attempt was given up on is not lost
// (node-work-design-2026-12-07 D3). One naming another scan, another node's or one of the same id
// started at another time, is not taken.
func TestScans_AListingAndAnExaminingAreRecordedByTheScanTheyName(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	ctx := t.Context()
	sent := bench.handedListing()
	strangers := []struct {
		name   string
		nodeID int64
		scan   nodeproto.ScanOf
	}{
		{"of a scan started at another time", bench.nodeID, nodeproto.ScanOf{ID: sent.Scan.ID, StartedAtMs: 1}},
		{"from another node", bench.nodeID + 1, sent.Scan},
	}
	for _, stranger := range strangers {
		err := bench.scans.RecordListing(ctx, stranger.nodeID, listingFor(sent, stranger.scan))
		if err != nil || bench.isListed() {
			t.Errorf("a listing %s was taken (%v)", stranger.name, err)
		}
	}
	if err := bench.scans.RecordListing(ctx, bench.nodeID, listingFor(sent, sent.Scan)); err != nil {
		t.Fatal(err)
	}
	if !bench.isListed() {
		t.Fatal("a listing for an attempt the core no longer holds was not taken")
	}
	examineRecordedByItsScan(t, bench, sent.Scan)
}

// examineRecordedByItsScan has what a node read of the listed scan's batch recorded, as a listing is.
func examineRecordedByItsScan(t *testing.T, bench *scanBench, scan nodeproto.ScanOf) {
	t.Helper()
	ctx := t.Context()
	bench.examine()
	examine := *bench.sent.commands[len(bench.sent.commands)-1].Examine
	if examine.BatchID == 0 || examine.Scan != scan {
		t.Fatalf("the examining sent names batch %d of scan %+v, want a batch of %+v", examine.BatchID,
			examine.Scan, scan)
	}
	examinedOf := func(command nodeproto.Examine) nodeproto.Result {
		return nodeproto.Result{
			Work:     &nodeproto.Work{Type: nodeproto.CommandExamine, Examine: &command},
			Examined: &nodeproto.Examined{Records: []nodeproto.ScanRecord{observedRecord("Arkon.mkv", "arkon")}},
		}
	}
	otherScan := examine
	otherScan.Scan.StartedAtMs = 1
	if err := bench.scans.RecordExamined(ctx, bench.nodeID, examinedOf(otherScan)); err != nil || !bench.isScanning() {
		t.Errorf("what was read for a scan started at another time was taken (%v)", err)
	}
	if err := bench.scans.RecordExamined(ctx, bench.nodeID, examinedOf(examine)); err != nil {
		t.Fatal(err)
	}
	if bench.isScanning() {
		t.Error("what was read for an attempt the core no longer holds was not taken: the scan is in progress")
	}
	if _, isLive := bench.liveFilesByPath()[root+"/Arkon.mkv"]; !isLive {
		t.Error("the film read is not in the library")
	}
}

// A listing's or an examining's result that names no work is one the core cannot take as it is.
func TestScans_AResultNamingNoScanWorkIsMalformed(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	ctx := t.Context()
	err := bench.scans.RecordListing(ctx, bench.nodeID, nodeproto.Result{Listing: framedListing()})
	if !errors.Is(err, nodes.ErrMalformedResult) {
		t.Errorf("a listing naming no work recorded with %v, want it malformed", err)
	}
	err = bench.scans.RecordExamined(ctx, bench.nodeID, nodeproto.Result{Examined: &nodeproto.Examined{}})
	if !errors.Is(err, nodes.ErrMalformedResult) {
		t.Errorf("an examining naming no work recorded with %v, want it malformed", err)
	}
}

// A listing its recorder does not take, one naming a scan started at another time, is not taken by
// its job either: the job hears only how the listing ended, and keeps no records of its own
// (node-work-design-2026-12-07 §3.3, A117).
func TestScans_AListingItsRecorderDeclinesIsNotTakenByItsJob(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	sent := bench.handedListing()
	job := bench.jobs.last(t, jobs.KindScan)
	stale := listingFor(sent, nodeproto.ScanOf{ID: sent.Scan.ID, StartedAtMs: 1})
	if err := bench.scans.RecordListing(t.Context(), bench.nodeID, stale); err != nil {
		t.Fatal(err)
	}
	err := bench.scans.ScanAssignee(nil).Answer(t.Context(), job, nodes.Attempt{NodeID: bench.nodeID}, stale)
	if err != nil || bench.isListed() {
		t.Errorf("a listing of a scan started at another time, answered with %v, was taken by its job", err)
	}
}
