// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// currentRecord is observedRecord as the node's probe reads it now, saying its version.
func currentRecord(path, content string) nodeproto.ScanRecord {
	record := observedRecord(path, content)
	record.Observed.Probe.Version = nodeproto.ProbeVersion
	return record
}

// D535 §2: a file an older probe read is read again on its own, by a background scan of the folder
// that holds it reading it again, as a full rescan does; a file the node's own probe read is not;
// nothing is asked while a scan runs, and a file is asked once.
func TestReadAgainOlderProbes_AFileAnOlderProbeReadIsReadAgainOnItsOwn(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	bench.scan([]nodeproto.ScanRecord{
		observedRecord("Arkon (1979)/Arkon.mkv", "arkon"),
		currentRecord("Arkon (1979)/Trailer.mkv", "trailer"),
		currentRecord("Metropolis (1927)/Metropolis.mkv", "metropolis"),
	}, true)
	ctx := t.Context()
	nodes := &fakeNodes{id: bench.nodeID, roots: []string{root}}
	admin := NewAdmin(bench.database, bench.clock, nodes, bench.scans, retirementOf(&fakeWork{}))

	bench.requestUnder("Metropolis (1927)")
	if asked, err := admin.ReadAgainOlderProbes(ctx); err != nil || asked != 0 {
		t.Fatalf("ReadAgainOlderProbes while a scan runs = %d, %v; want nothing asked till it ends", asked, err)
	}
	bench.listedIn("Metropolis (1927)", listedDirectory("Metropolis (1927)"),
		listedFile("Metropolis (1927)/Metropolis.mkv", int64(len("metropolis")), 1))
	if _, isScanning := bench.inProgressOf(); isScanning {
		t.Fatal("the scan of the one folder is still in progress after its listing changed nothing")
	}

	if asked, err := admin.ReadAgainOlderProbes(ctx); err != nil || asked != 1 {
		t.Fatalf("ReadAgainOlderProbes = %d, %v; want the one file an older probe read asked read again", asked,
			err)
	}
	bench.listedIn("Arkon (1979)", listedDirectory("Arkon (1979)"),
		listedFile("Arkon (1979)/Arkon.mkv", int64(len("arkon")), 1),
		listedFile("Arkon (1979)/Trailer.mkv", int64(len("trailer")), 1))
	_, files := bench.examine()
	if got, want := examinedPaths(files), []string{"Arkon (1979)/Arkon.mkv"}; !slices.Equal(got, want) {
		t.Errorf("the scan read %v; want %v: the file an older probe read, not the one the node's read", got, want)
	}
	bench.examineAs(currentRecord("Arkon (1979)/Arkon.mkv", "arkon"))
	if asked, err := admin.ReadAgainOlderProbes(ctx); err != nil || asked != 0 {
		t.Errorf("ReadAgainOlderProbes after the file was read again = %d, %v; want none left to ask", asked, err)
	}
}

// D535 §2: a file whose reading again leaves it as an older probe read it, its node's probe older or
// its disk away, is asked once a start, not again at every sweep. The line saying it was asked names
// its folder by the core's id of it, never by its path (proposals-2026-12-02 E1, go.md §10).
func TestReadAgainOlderProbes_AFileIsAskedOnceAStart(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	bench.scan([]nodeproto.ScanRecord{observedRecord("Arkon (1979)/Arkon.mkv", "arkon")}, true)
	ctx := t.Context()
	nodes := &fakeNodes{id: bench.nodeID, roots: []string{root}}
	admin := NewAdmin(bench.database, bench.clock, nodes, bench.scans, retirementOf(&fakeWork{}))
	logged := &testutil.Log{}
	admin.UseLogger(slog.New(slog.NewTextHandler(logged, nil)))
	if asked, err := admin.ReadAgainOlderProbes(ctx); err != nil || asked != 1 {
		t.Fatalf("ReadAgainOlderProbes = %d, %v; want the file asked", asked, err)
	}
	rootID := fmt.Sprintf("rootId=%d ", bench.folderID(t, root))
	line := logged.AwaitEvent(t, "olderProbesReadAgain", "level=INFO", rootID, "isScoped=true", "fileCount=1 ")
	if strings.Contains(line, root) || strings.Contains(line, "Arkon") {
		t.Errorf("the line asking a file read again names a path: %s", line)
	}
	bench.listedIn("Arkon (1979)", listedDirectory("Arkon (1979)"),
		listedFile("Arkon (1979)/Arkon.mkv", int64(len("arkon")), 1))
	bench.examineAs(observedRecord("Arkon (1979)/Arkon.mkv", "arkon"))
	if asked, err := admin.ReadAgainOlderProbes(ctx); err != nil || asked != 0 {
		t.Errorf("ReadAgainOlderProbes again = %d, %v; want the file not asked twice in one start", asked, err)
	}
	restarted := NewAdmin(bench.database, bench.clock, nodes, bench.scans, retirementOf(&fakeWork{}))
	if asked, err := restarted.ReadAgainOlderProbes(ctx); err != nil || asked != 1 {
		t.Errorf("ReadAgainOlderProbes after a start = %d, %v; want the file asked again", asked, err)
	}
}

// codecRecord is currentRecord with its picture of codec.
func codecRecord(path, content, codec string) nodeproto.ScanRecord {
	record := currentRecord(path, content)
	record.Observed.Probe.Streams[0].Codec = codec
	return record
}

// mpeg2ProbeRaise is the shipped raises with the probe raised once more, for MPEG-2 pictures alone.
func mpeg2ProbeRaise(t *testing.T) raises.Set {
	t.Helper()
	set, err := raises.Set{}.Raised(raises.Probe, raises.Raise{
		Version: nodeproto.ProbeVersion + 1, Why: "a test's: MPEG-2 pictures are read anew",
		Concerns: []raises.Concern{{Facts: map[string][]string{"picture.codec": {"mpeg2video"}}}},
		Reads:    raises.ReadsMedia,
	})
	if err != nil {
		t.Fatal(err)
	}
	return set
}

// D649 §1, §2: a probe raise concerning some files reads those again, by the facts their older probe
// holds, and no other file a probe of the same version read; a start counts them as owed.
func TestReadAgainOlderProbes_AProbeRaiseReadsAgainOnlyTheFilesItConcerns(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	bench.scan([]nodeproto.ScanRecord{
		codecRecord("Arkon (1979)/Arkon.mkv", "arkon", "mpeg2video"),
		codecRecord("Arkon (1979)/Trailer.mkv", "trailer", "h264"),
	}, true)
	ctx := t.Context()
	nodes := &fakeNodes{id: bench.nodeID, roots: []string{root}}
	shipped := NewAdmin(bench.database, bench.clock, nodes, bench.scans, retirementOf(&fakeWork{}))
	if asked, err := shipped.ReadAgainOlderProbes(ctx); err != nil || asked != 0 {
		t.Fatalf("ReadAgainOlderProbes at the shipped raises = %d, %v; want none: both read by the newest", asked, err)
	}
	raised := NewAdmin(bench.database, bench.clock, nodes, bench.scans, retirementOf(&fakeWork{}))
	raised.UseRaises(mpeg2ProbeRaise(t))
	if owed, err := raised.CountFilesOwingAProbe(ctx); err != nil || owed != 1 {
		t.Errorf("CountFilesOwingAProbe = %d, %v; want the one MPEG-2 file", owed, err)
	}
	if asked, err := raised.ReadAgainOlderProbes(ctx); err != nil || asked != 1 {
		t.Fatalf("ReadAgainOlderProbes after a raise for MPEG-2 = %d, %v; want the one file it concerns", asked, err)
	}
	bench.listedIn("Arkon (1979)", listedDirectory("Arkon (1979)"),
		listedFile("Arkon (1979)/Arkon.mkv", int64(len("arkon")), 1),
		listedFile("Arkon (1979)/Trailer.mkv", int64(len("trailer")), 1))
	_, files := bench.examine()
	if got, want := examinedPaths(files), []string{"Arkon (1979)/Arkon.mkv"}; !slices.Equal(got, want) {
		t.Errorf("the scan read %v; want %v: the MPEG-2 file the raise concerns, not the H.264 one", got, want)
	}
}

// D649 §4: the files a probe raise concerns are read again in order of use: one played before one
// never played, whichever was found first.
func TestReadAgainOlderProbes_TheLatestWatchedAreReadFirst(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	bench.scan([]nodeproto.ScanRecord{
		codecRecord("Arkon (1979)/Arkon.mkv", "arkon", "mpeg2video"),
		codecRecord("Metropolis (1927)/Metropolis.mkv", "metropolis", "mpeg2video"),
	}, true)
	ctx := t.Context()
	admin := NewAdmin(bench.database, bench.clock, &fakeNodes{id: bench.nodeID, roots: []string{root}}, bench.scans,
		retirementOf(&fakeWork{}))
	admin.UseRaises(mpeg2ProbeRaise(t))
	owing := func() []int64 {
		t.Helper()
		files, err := admin.filesOwingAProbe(ctx, bench.nodeID)
		if err != nil {
			t.Fatal(err)
		}
		var ids []int64
		for _, file := range files {
			ids = append(ids, file.ID)
		}
		return ids
	}
	unplayed := owing()
	if len(unplayed) != 2 {
		t.Fatalf("the files owing a probe are %v; want both", unplayed)
	}
	last := unplayed[1]
	storetest.ExecRaw(t, bench.database.Path(),
		`INSERT INTO user (id, name, role_id, created_at_ms) VALUES (901, 'watcher', 1, 1)`,
		fmt.Sprintf(`INSERT INTO play_position (user_id, file_id, position_ms, report_seq, updated_at_ms,
		position_read_at_ms) VALUES (901, %d, 10, 1, 5, 5)`, last))
	if got := owing(); !slices.Equal(got, []int64{last, unplayed[0]}) {
		t.Errorf("the files owing a probe after file %d was played are %v; want it first", last, got)
	}
}
