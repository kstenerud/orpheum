// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"bytes"
	"log/slog"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// endListing ends the scan a listing began, as its node's scanComplete ends it.
func (world *harness) endListing(taken TakenListing) ScanEnded {
	world.t.Helper()
	ended, err := world.ingester.EndScan(world.t.Context(), world.nodeID, world.rootPath, taken.Complete)
	if err != nil {
		world.t.Fatal(err)
	}
	return ended
}

// collapsedEntryError is the one record a node sends for count entries of one directory it could
// not stat, the first of them named (the node's scan package, D40).
func collapsedEntryError(first string, count int) nodeproto.ScanRecord {
	record := errorRecord(first, nodeproto.ScopeEntry)
	record.Error.OccurrenceCount = count
	return record
}

// A listing whose node could not stat a folder's entries, one record counting them all and naming
// the first, removes none of them and refiles none: the folder's files keep their state, and only a
// file a listing that read its folder did not find is removed (D40). A folder copied in with read
// but not search permission was listed so, its files after the first taken for gone.
func TestTakeListing_EntriesANodeCouldNotStatKeepTheirStateThoughOneRecordNamesOnlyTheFirst(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	world.scan([]nodeproto.ScanRecord{
		observedRecord("Show/a.mkv", "a"), observedRecord("Show/b.mkv", "b"),
		observedRecord("Show/c.mkv", "c"), observedRecord("Other/x.mkv", "x"),
		observedRecord("gone.mkv", "gone"),
	}, true)
	before := world.liveFilesByPath()
	var logged bytes.Buffer
	world.ingester.logger = slog.New(slog.NewJSONHandler(&logged, nil))
	taken := world.takeListing([]nodeproto.ScanRecord{
		listedDirectory("Other"), listedFile("Other/x.mkv", int64(len("x")), 1),
		listedDirectory("Show"), collapsedEntryError("Show/a.mkv", 3),
	}, false)
	if got := examined(taken); len(got) != 0 {
		t.Errorf("to read %v, want nothing", got)
	}
	if ended := world.endListing(taken); ended.RemovedCount != 1 {
		t.Errorf("the scan removed %d files, want 1: only gone.mkv, which a read folder did not hold",
			ended.RemovedCount)
	}
	after := world.liveFilesByPath()
	for _, name := range []string{"Show/a.mkv", "Show/b.mkv", "Show/c.mkv"} {
		kept, found := after[root+"/"+name]
		if !found || kept.ID != before[root+"/"+name].ID || kept.Filing != before[root+"/"+name].Filing {
			t.Errorf("%s is %+v (found %v), want it kept as it was: the listing could not look at it",
				name, kept, found)
		}
	}
	if gone, found := after[root+"/gone.mkv"]; found {
		t.Errorf("gone.mkv is %+v, want it removed: the root was read and it was not there", gone)
	}
	line := logged.String()
	if !strings.Contains(line, `"logEvent":"scanKeptWhatItCouldNotRead"`) ||
		!strings.Contains(line, `"keptFileCount":3`) || !strings.Contains(line, `"level":"WARN"`) {
		t.Errorf("the scan's log = %s; want a WARN counting the 3 files it kept where it could not read", line)
	}
}

// A video a library filed, whose stat its listing could not take, keeps its filings: the listing
// never looked at it, which is no evidence it changed (D40); a read of the file that fails is
// another thing (TestIngest_AFiledVideoThatCannotBeReadIsErroredAndNoLongerAKindsVideo).
func TestTakeListing_AFiledVideoItsListingCouldNotStatKeepsItsFilings(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	world.scan([]nodeproto.ScanRecord{observedRecord("locked.mkv", "locked")}, true)
	fileID := world.liveFilesByPath()[root+"/locked.mkv"].ID
	err := world.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return FileAs(t.Context(), queries, fileID, LibraryKindMovie, "unidentified", "no NFO file")
	})
	if err != nil {
		t.Fatal(err)
	}
	world.endListing(world.takeListing([]nodeproto.ScanRecord{errorRecord("locked.mkv", nodeproto.ScopeEntry)}, false))
	got := storetest.QueryRaw(t, world.database.Path(),
		"SELECT place.read_outcome, coalesce(file_filing.filing, '') FROM place "+
			"LEFT JOIN file_filing ON file_filing.file_id = place.file_id WHERE place.id = "+itoa(fileID))
	if want := []string{"read|unidentified"}; !slices.Equal(got, want) {
		t.Errorf("the file its listing could not stat = %v; want %v: filed as it was", got, want)
	}
	if _, found := world.liveFilesByPath()[root+"/locked.mkv"]; !found {
		t.Error("locked.mkv was removed; want it kept: its listing could not look at it")
	}
}

// A stored video on the device and inode a new path is listed at is not taken for moved when it
// lies where the listing could not read: it may be there still, a second link to it (D40, D304 §5).
func TestTakeListing_NoVideoMovesOutOfWhereItsListingCouldNotRead(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	world.scan([]nodeproto.ScanRecord{observedAt("Locked/a.mkv", "a", 41)}, true)
	before := world.liveFilesByPath()[root+"/Locked/a.mkv"]
	taken := world.takeListing([]nodeproto.ScanRecord{
		listedDirectory("Locked"), errorRecord("Locked", nodeproto.ScopeSubtree),
		listedDirectory("New"), listedAt("New/a.mkv", int64(len("a")), 41),
	}, false)
	if got, want := examined(taken), []string{"video New/a.mkv"}; !slices.Equal(got, want) {
		t.Errorf("to read %v, want %v: a new path, not the unread one's file moved", got, want)
	}
	if kept, found := world.liveFilesByPath()[root+"/Locked/a.mkv"]; !found || kept.ID != before.ID {
		t.Errorf("Locked/a.mkv is %+v (found %v), want its row where it was", kept, found)
	}
}

// A video read at a new path whose payload a stored file has where the scan could not read is a
// duplicate, never that file moved (D40, D179).
func TestIngest_NoFileMovesByItsPayloadOutOfWhereTheScanCouldNotRead(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	world.scan([]nodeproto.ScanRecord{observedRecord("Locked/a.mkv", "a")}, true)
	before := world.liveFilesByPath()[root+"/Locked/a.mkv"]
	world.scan([]nodeproto.ScanRecord{
		errorRecord("Locked", nodeproto.ScopeSubtree), observedRecord("New/a.mkv", "a"),
	}, true)
	after := world.liveFilesByPath()
	if kept, found := after[root+"/Locked/a.mkv"]; !found || kept.ID != before.ID {
		t.Errorf("Locked/a.mkv is %+v (found %v), want its row where it was", kept, found)
	}
	if other, found := after[root+"/New/a.mkv"]; !found || other.ID == before.ID {
		t.Errorf("New/a.mkv is %+v (found %v), want a row of its own", other, found)
	}
}
