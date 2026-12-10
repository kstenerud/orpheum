// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// takeListingAfter has world's root listed with records once wait has passed, and its scan ended,
// with what the end did.
func (world *harness) takeListingAfter(wait time.Duration, records ...nodeproto.ScanRecord) (TakenListing, ScanEnded) {
	world.t.Helper()
	world.clock.Advance(wait)
	all := append([]nodeproto.ScanRecord{{Type: nodeproto.RecordScanBegin, ScanBegin: &nodeproto.ScanBegin{
		RootPath: world.rootPath, FilesystemDevice: 7, IsMountPoint: true,
	}}}, records...)
	ctx := world.t.Context()
	taken, err := world.ingester.TakeListing(ctx, world.nodeID, world.rootPath, wholeRoot, all, testRules)
	if err != nil {
		world.t.Fatal(err)
	}
	ended, err := world.ingester.EndScan(ctx, world.nodeID, world.rootPath, nodeproto.ScanComplete{
		RootPath: world.rootPath,
	})
	if err != nil {
		world.t.Fatal(err)
	}
	return taken, ended
}

// A video never read is first read once its size and modified time stay as they were for
// scanStableInterval: an episode copied in was read half written and filed broken (the owner,
// 2026-12-10). Until then it is stored unread and seen, and its scan says it left it for later; a
// listing that finds it grown starts the wait again (D669 §1).
func TestTakeListing_AVideoBeingWrittenIsReadOnlyOnceItsSizeAndTimeStayAsTheyWere(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	const arkon = "Arkon/Arkon.mkv"
	listings := []struct {
		wait       time.Duration
		sizeBytes  int64
		isReadWant bool
	}{
		{0, 5, false},                                // its first listing, written this moment
		{scanStableInterval / 2, 5, false},           // unchanged, not yet long enough
		{scanStableInterval / 4, 9, false},           // grown, so written this moment: the wait starts again
		{scanStableInterval - time.Second, 9, false}, // unchanged, not yet long enough since it grew
		{time.Second, 9, true},                       // unchanged for scanStableInterval
	}
	var sizeBytes, writtenAt int64
	for index, listing := range listings {
		if listing.sizeBytes != sizeBytes {
			sizeBytes, writtenAt = listing.sizeBytes, world.clock.Now().Add(listing.wait).UnixMilli()
		}
		taken, ended := world.takeListingAfter(listing.wait,
			listedDirectory("Arkon"), listedFile(arkon, sizeBytes, writtenAt))
		isRead := slices.Equal(examined(taken), []string{"video " + arkon})
		if isRead != listing.isReadWant {
			t.Fatalf("listing %d read %v, want it read %v", index, examined(taken), listing.isReadWant)
		}
		if isLeft := ended.LeftForLaterCount == 1; isLeft == isRead {
			t.Errorf("listing %d left %d for later, read %v", index, ended.LeftForLaterCount, isRead)
		}
		if unread, isLive := world.liveFilesByPath()[root+"/"+arkon]; !isLive || unread.PayloadHash != nil {
			t.Fatalf("after listing %d the file is %+v, live %v; want it stored unread", index, unread, isLive)
		}
	}
}

// A video whose modified time is already scanStableInterval old is read at its first listing: it
// was written whole before, and waits for nothing (D669 §1).
func TestTakeListing_AVideoWrittenLongBeforeIsReadAtItsFirstListing(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	const arkon = "Arkon/Arkon.mkv"
	writtenAt := world.clock.Now().Add(-scanStableInterval).UnixMilli()
	taken, ended := world.takeListingAfter(0, listedDirectory("Arkon"), listedFile(arkon, 5, writtenAt))
	if got, want := examined(taken), []string{"video " + arkon}; !slices.Equal(got, want) ||
		ended.LeftForLaterCount != 0 {
		t.Errorf("read %v, left %d for later; want %v read at once", got, ended.LeftForLaterCount, want)
	}
}

// followUpBench is a scan bench whose root was scanned once, its listing finding a video written
// that moment, which it left for later.
func followUpBench(t *testing.T) *scanBench {
	t.Helper()
	bench := newScanBench(t)
	if err := bench.scans.Request(t.Context(), bench.nodeID, root, jobs.PriorityPersonsRequest); err != nil {
		t.Fatal(err)
	}
	bench.listWritten(5)
	return bench
}

// listWritten answers the last scan job with a listing of Arkon's video, sizeBytes long and
// modified as it is listed.
func (bench *scanBench) listWritten(sizeBytes int64) {
	bench.t.Helper()
	writtenAt := bench.clock.Now().Add(time.Minute).UnixMilli() // list advances the clock a minute
	bench.list(listedDirectory("Arkon"), listedFile("Arkon/Arkon.mkv", sizeBytes, writtenAt))
}

// requestFollowUps runs the sweep once, and says how many follow-ups it asked for.
func (bench *scanBench) requestFollowUps() int {
	bench.t.Helper()
	asked, err := bench.scans.RequestFollowUps(bench.t.Context())
	if err != nil {
		bench.t.Fatal(err)
	}
	return asked
}

// A scan that left a video for later is followed up by itself followUpFirstAfter after it ends,
// a folder watched or not, and the follow-up reads the video, settled by then (D669).
func TestScans_AScanThatLeftAVideoForLaterIsFollowedUpAndTheFollowUpReadsIt(t *testing.T) {
	t.Parallel()
	bench := followUpBench(t)
	if bench.isScanning() || bench.jobs.count(jobs.KindExamine) != 0 {
		t.Fatalf("the scan reads the video being written, or does not end; want it left for later")
	}
	scansBefore := bench.jobs.count(jobs.KindScan)
	bench.clock.Advance(followUpFirstAfter - time.Second)
	if asked := bench.requestFollowUps(); asked != 0 {
		t.Fatalf("a follow-up was asked for %s early", time.Second)
	}
	bench.clock.Advance(time.Second)
	if asked := bench.requestFollowUps(); asked != 1 || bench.jobs.count(jobs.KindScan) != scansBefore+1 {
		t.Fatalf("the sweep asked for %d follow-ups, scans queued %d after %d; want one asked",
			asked, bench.jobs.count(jobs.KindScan), scansBefore)
	}
	if asked := bench.requestFollowUps(); asked != 0 {
		t.Errorf("the follow-up asked for was asked for again before it ended")
	}
	bench.list(listedDirectory("Arkon"), listedFile("Arkon/Arkon.mkv", 5, bench.clock.Now().UnixMilli()))
	if _, files := bench.examine(); len(files) != 1 || files[0].Path.Text != "Arkon/Arkon.mkv" {
		t.Errorf("the follow-up read %+v, want the settled video", files)
	}
}

// A video written for ever has its root followed up followUpMostTries times, each twice as long
// after the last, and then no more: no scan runs for ever (D669).
func TestScans_FollowUpsOfAVideoWrittenForEverStopAfterTheirMostTries(t *testing.T) {
	t.Parallel()
	bench := followUpBench(t)
	for try := range followUpMostTries {
		bench.clock.Advance(followUpFirstAfter<<try - time.Second)
		if asked := bench.requestFollowUps(); asked != 0 {
			t.Fatalf("follow-up %d was asked for before its time, %s", try+1, followUpFirstAfter<<try)
		}
		bench.clock.Advance(time.Second)
		if asked := bench.requestFollowUps(); asked != 1 {
			t.Fatalf("follow-up %d was not asked for once due", try+1)
		}
		bench.listWritten(int64(10 + try)) // still growing
	}
	bench.clock.Advance(24 * time.Hour)
	if asked := bench.requestFollowUps(); asked != 0 {
		t.Errorf("a follow-up was asked for after %d, want them stopped", followUpMostTries)
	}
}

// A scan in which a video's read failed is followed up by itself, as one that left a video for
// later, so the video is read again without a person asking (D669 §2).
func TestScans_AScanInWhichAReadFailedIsFollowedUp(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	if err := bench.scans.Request(t.Context(), bench.nodeID, root, jobs.PriorityPersonsRequest); err != nil {
		t.Fatal(err)
	}
	bench.list(listedFile("Metropolis.mkv", 10, 1))
	bench.examineAs(errorRecord("Metropolis.mkv", nodeproto.ScopeEntry))
	if bench.isScanning() {
		t.Fatal("the scan did not end after its read failed")
	}
	bench.clock.Advance(followUpFirstAfter)
	if asked := bench.requestFollowUps(); asked != 1 {
		t.Errorf("the sweep asked for %d follow-ups after a read failed, want one", asked)
	}
}

// A video whose read fails at every follow-up is given them further and further apart, and no more
// after the most tries, as one written for ever: a failed read reads nothing (D669 §1 and §2).
// Staging scanned a folder holding one unreadable file every minute without end (2026-12-10).
func TestScans_FollowUpsOfAVideoThatNeverReadsStopAfterTheirMostTries(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	if err := bench.scans.Request(t.Context(), bench.nodeID, root, jobs.PriorityPersonsRequest); err != nil {
		t.Fatal(err)
	}
	bench.list(listedFile("Metropolis.mkv", 10, 1))
	bench.examineAs(errorRecord("Metropolis.mkv", nodeproto.ScopeEntry))
	for try := range followUpMostTries {
		bench.clock.Advance(followUpFirstAfter<<try - time.Second)
		if asked := bench.requestFollowUps(); asked != 0 {
			t.Fatalf("follow-up %d was asked for before its time, %s", try+1, followUpFirstAfter<<try)
		}
		bench.clock.Advance(time.Second)
		if asked := bench.requestFollowUps(); asked != 1 {
			t.Fatalf("follow-up %d was not asked for once due", try+1)
		}
		bench.list(listedFile("Metropolis.mkv", 10, 1))
		bench.examineAs(errorRecord("Metropolis.mkv", nodeproto.ScopeEntry))
	}
	bench.clock.Advance(24 * time.Hour)
	if asked := bench.requestFollowUps(); asked != 0 {
		t.Errorf("a follow-up was asked for after %d, want them stopped", followUpMostTries)
	}
}
