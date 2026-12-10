// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// changedWhileListed is the record a node sends for a directory that changed while its listing read
// it (the node's scan package, D669 §3).
func changedWhileListed(directory string) nodeproto.ScanRecord {
	return nodeproto.ScanRecord{
		Type:               nodeproto.RecordChangedWhileListed,
		ChangedWhileListed: &nodeproto.ChangedWhileListed{Path: nodeproto.Path{Text: directory}},
	}
}

// A file missing from a listing under a directory that changed while it was listed keeps its row and
// its filings, as under a place the listing could not read; a file missing where nothing changed is
// removed. A later listing in which that directory stayed as it was removes it (D669 §3, D40).
func TestTakeListing_AFileMissingUnderADirectoryThatChangedWhileListedIsRemovedOnlyByAStableListing(
	t *testing.T,
) {
	t.Parallel()
	world := newHarness(t)
	world.scan([]nodeproto.ScanRecord{
		observedRecord("Show/Season 1/a.mkv", "a"), observedRecord("Show/Season 1/b.mkv", "b"),
		observedRecord("gone.mkv", "gone"),
	}, true)
	missing := world.liveFilesByPath()[root+"/Show/Season 1/b.mkv"]
	filingsOf := func() []string {
		return storetest.QueryRaw(t, world.database.Path(),
			"SELECT place.filing FROM place WHERE place.id = "+itoa(missing.ID))
	}
	filedBefore := filingsOf()
	listing := []nodeproto.ScanRecord{
		listedDirectory("Show"), listedDirectory("Show/Season 1"),
		listedFile("Show/Season 1/a.mkv", int64(len("a")), 1),
	}
	changed := append(slices.Clone(listing), changedWhileListed("Show/Season 1"))
	ended := world.endListing(world.takeListing(changed, false))
	if ended.RemovedCount != 1 || ended.ChangedPlaceCount != 1 {
		t.Errorf("the scan removed %d files and counted %d changed places; want 1, gone.mkv, and 1",
			ended.RemovedCount, ended.ChangedPlaceCount)
	}
	after := world.liveFilesByPath()
	if kept, found := after[root+"/Show/Season 1/b.mkv"]; !found || kept.ID != missing.ID {
		t.Errorf("Season 1/b.mkv is %+v (found %v), want its row kept: its folder changed as it was listed",
			kept, found)
	}
	if got := filingsOf(); len(got) == 0 || !slices.Equal(got, filedBefore) {
		t.Errorf("Season 1/b.mkv is filed %v, want %v: as it was", got, filedBefore)
	}
	if _, found := after[root+"/gone.mkv"]; found {
		t.Error("gone.mkv was kept; want it removed: the root did not change and it was not there")
	}
	if ended := world.endListing(world.takeListing(listing, false)); ended.RemovedCount != 1 {
		t.Errorf("the stable listing removed %d files, want 1: Season 1/b.mkv", ended.RemovedCount)
	}
	if kept, found := world.liveFilesByPath()[root+"/Show/Season 1/b.mkv"]; found {
		t.Errorf("Season 1/b.mkv is %+v; want it removed by a listing whose folder stayed as it was", kept)
	}
}

// A scan whose listing named a directory that changed while listed is followed up, so the removals it
// held are settled without a person's scan (D669 §3).
func TestScans_AScanInWhichADirectoryChangedWhileListedIsFollowedUp(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	if err := bench.scans.Request(t.Context(), bench.nodeID, root, jobs.PriorityPersonsRequest); err != nil {
		t.Fatal(err)
	}
	bench.list(listedDirectory("Show"), changedWhileListed("Show"))
	if bench.isScanning() {
		t.Fatal("the scan did not end after its listing")
	}
	bench.clock.Advance(followUpFirstAfter)
	if asked := bench.requestFollowUps(); asked != 1 {
		t.Errorf("the sweep asked for %d follow-ups after a directory changed while listed, want one", asked)
	}
}
