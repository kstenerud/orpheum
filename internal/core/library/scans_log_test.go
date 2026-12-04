// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"fmt"
	"log/slog"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// A scan's start and end lines name its scanId, which joins them, and the end how many files its
// listing left to read; the folder a scan of one covers is the debug line's alone, as it names a
// person's files (the logging drill of 2026-12-01).
func TestScans_AScansStartAndEndShareItsIDAndItsFolderIsDebugs(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	logged := &testutil.Log{}
	bench.scans = NewScans(ScansParts{
		Cache: bench.cache, Ingester: bench.ingester, Jobs: bench.jobs, Assigner: bench.sent,
		Settings: bench.settings, Clock: bench.clock,
		Logger: slog.New(slog.NewTextHandler(logged, &slog.HandlerOptions{Level: slog.LevelDebug})),
	})
	if err := bench.scans.Request(t.Context(), bench.nodeID, root, jobs.PriorityBackground); err != nil {
		t.Fatal(err)
	}
	bench.list(listedFile("Metropolis.mkv", 5, 1))
	bench.examineAs(observedRecord("Metropolis.mkv", "metropolis"))
	started := logged.AwaitEvent(t, "scanListingSent", "scanId=1 ", "isScoped=false")
	if strings.Contains(started, "scopePath") || strings.Contains(started, "readAgain") {
		t.Errorf("the scan's start at info is %s; want its folder and what it reads again at debug alone", started)
	}
	logged.AwaitEvent(t, "scanListingScope", "level=DEBUG", "scanId=1 ", "scopePath=")
	logged.AwaitEvent(t, "nodeListedRoot", "listedCount=1 ", "toExamineCount=1 ")
	logged.AwaitEvent(t, "nodeScanFinished", "scanId=1 ", "listedCount=1 ", "toExamineCount=1 ", "examinedCount=1 ")
}

// A scan's listing line names its scan and its library and splits what it leaves to read into new,
// changed and asked read again; its end says what the end did and how many files it removed
// (proposals-2026-12-02 E5).
func TestScans_AScansLinesNameItsLibraryAndCountWhatItFoundAndRemoved(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	bench.scan([]nodeproto.ScanRecord{observedRecord("Gone.mkv", "gone"), observedRecord("Kept.mkv", "kept")}, true)
	logged := &testutil.Log{}
	bench.scans = NewScans(ScansParts{
		Cache: bench.cache, Ingester: bench.ingester, Jobs: bench.jobs, Assigner: bench.sent,
		Settings: bench.settings, Clock: bench.clock,
		Logger: slog.New(slog.NewTextHandler(logged, &slog.HandlerOptions{Level: slog.LevelDebug})),
	})
	if err := bench.scans.Request(t.Context(), bench.nodeID, root, jobs.PriorityBackground); err != nil {
		t.Fatal(err)
	}
	bench.list(listedFile("Arkon.mkv", 5, 1), listedFile("Kept.mkv", 4, 2))
	bench.examineAs(observedRecord("Arkon.mkv", "arkon"), observedRecord("Kept.mkv", "kept"))
	library := fmt.Sprintf("libraryIds=%d ", bench.libraryID)
	logged.AwaitEvent(t, "nodeListedRoot", "scanId=1 ", library, "listedCount=2 ", "toExamineCount=2 ",
		"newCount=1 ", "changedCount=1 ", "readAgainCount=0 ")
	logged.AwaitEvent(t, "nodeScanFinished", "scanId=1 ", library, "outcome=complete ", "removedCount=1")
}

// A scan's lines at INFO name its folder by its id alone, never by its path; the DEBUG line beside
// them says which path the id is (proposals-2026-12-02 E1, go.md §10).
func TestScans_AScansLinesNameItsFolderByItsIDAndItsPathIsDebugs(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	logged := &testutil.Log{}
	bench.scans = NewScans(ScansParts{
		Cache: bench.cache, Ingester: bench.ingester, Jobs: bench.jobs, Assigner: bench.sent,
		Settings: bench.settings, Clock: bench.clock,
		Logger: slog.New(slog.NewTextHandler(logged, &slog.HandlerOptions{Level: slog.LevelDebug})),
	})
	if err := bench.scans.Request(t.Context(), bench.nodeID, root, jobs.PriorityBackground); err != nil {
		t.Fatal(err)
	}
	bench.list(listedFile("Metropolis.mkv", 5, 1))
	bench.examineAs(observedRecord("Metropolis.mkv", "metropolis"))
	rootID := fmt.Sprintf("rootId=%d ", bench.folderID(t, root))
	for _, event := range []string{"scanListingSent", "nodeListedRoot", "nodeScanFinished"} {
		if line := logged.AwaitEvent(t, event, "level=INFO", rootID); strings.Contains(line, root) {
			t.Errorf("the %s line names the folder's path: %s", event, line)
		}
	}
	logged.AwaitEvent(t, "folderIs", "level=DEBUG", rootID, "rootPath="+root)
}
