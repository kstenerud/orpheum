// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"log/slog"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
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
