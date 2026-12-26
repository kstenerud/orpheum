// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"bytes"
	"log/slog"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/raises"
)

// readFilm is the live file the probes here are read again of.
const readFilm = root + "/Arkon (1979)/Arkon.mkv"

// withOutput is record with what ffprobe wrote of it.
func withOutput(record nodeproto.ScanRecord, output string) nodeproto.ScanRecord {
	record.Observed.ProbeOutput = []byte(output)
	return record
}

// probeOutputOf is the output kept of a file's probe, nil where none is kept.
func (world *harness) probeOutputOf(fileID int64) []byte {
	world.t.Helper()
	kept, err := world.database.Read().GetFileProbeOutput(world.t.Context(), fileID)
	if err != nil {
		world.t.Fatal(err)
	}
	if len(kept) == 0 {
		return nil
	}
	return kept[0]
}

// codecKeptOf is the codec of the picture of the probe kept of a file.
func (world *harness) codecKeptOf(fileID int64) string {
	world.t.Helper()
	probeJSON, err := world.database.Read().GetFileProbeJSON(world.t.Context(), fileID)
	if err != nil {
		world.t.Fatal(err)
	}
	probe, err := DecodeProbe(probeJSON)
	if err != nil {
		world.t.Fatal(err)
	}
	return probe.Streams[0].Codec
}

// probeReadBench is the reads of probes over a harness's library.
type probeReadBench struct {
	*harness
	sent  *sentWork
	reads *ProbeReads
}

func newProbeReadBench(t *testing.T) *probeReadBench {
	t.Helper()
	bench := &probeReadBench{harness: newHarness(t), sent: &sentWork{}}
	bench.reads = NewProbeReads(ProbeReadsParts{
		Database: bench.database, Queue: &batchedJobs{}, Assigner: bench.sent, Nodes: &fakeNodes{id: bench.nodeID},
		Ingester: bench.ingester, Logger: slog.New(slog.DiscardHandler),
	})
	return bench
}

// D868 §2: a scan keeps what ffprobe wrote of a file beside its probe, and a scan whose node sent none
// drops what was kept, which is no longer what the probe was read from.
func TestScan_KeepsWhatFFprobeWroteOfAFile(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	world.scan([]nodeproto.ScanRecord{
		withOutput(codecRecord("Arkon (1979)/Arkon.mkv", "arkon", "h264"), "what ffprobe wrote"),
	}, true)
	fileID := world.liveFilesByPath()[readFilm].ID
	if got := world.probeOutputOf(fileID); string(got) != "what ffprobe wrote" {
		t.Fatalf("the output kept = %q; want what the scan sent", got)
	}
	world.scan([]nodeproto.ScanRecord{codecRecord("Arkon (1979)/Arkon.mkv", "arkon2", "h264")}, true)
	if got := world.probeOutputOf(world.liveFilesByPath()[readFilm].ID); got != nil {
		t.Errorf("the output kept after a scan that sent none = %q; want none", got)
	}
}

// D868 §2: a read of a probe sends the node the output kept of the file; what it reads again is kept
// as a scan's is, with its output; a read of a payload the file no longer has keeps nothing.
func TestProbeReads_SendTheOutputKeptAndKeepWhatIsRead(t *testing.T) {
	t.Parallel()
	bench := newProbeReadBench(t)
	bench.scan([]nodeproto.ScanRecord{
		withOutput(codecRecord("Arkon (1979)/Arkon.mkv", "arkon", "mpeg2video"), "the first output"),
	}, true)
	fileID := bench.liveFilesByPath()[readFilm].ID
	job := jobs.Job{Kind: jobs.KindReadProbe, Target: jobs.Target{FileID: fileID}}
	if err := bench.reads.HandleReadProbe(t.Context(), job); err != nil {
		t.Fatal(err)
	}
	if len(bench.sent.commands) != 1 || bench.sent.commands[0].ReadProbe == nil {
		t.Fatalf("the node was given %+v; want one read of the probe", bench.sent.commands)
	}
	command := *bench.sent.commands[0].ReadProbe
	if string(command.Output) != "the first output" || command.Video.FileID != fileID {
		t.Fatalf("the read sent %q of file %d; want the output kept of file %d", command.Output,
			command.Video.FileID, fileID)
	}

	read := codecRecord("Arkon (1979)/Arkon.mkv", "arkon", "h264").Observed.Probe
	answer := func(command nodeproto.ReadProbe) {
		t.Helper()
		err := bench.reads.Record(t.Context(), bench.nodeID, nodeproto.Result{
			Work:      &nodeproto.Work{Type: nodeproto.CommandReadProbe, ReadProbe: &command},
			ProbeRead: &nodeproto.ProbeRead{Probe: &read, Output: []byte("the second output")},
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	other := command
	other.Video.PayloadHash = hashOf("another payload")
	answer(other)
	if got := bench.codecKeptOf(fileID); got != "mpeg2video" {
		t.Fatalf("a read of another payload kept a picture of %q; want the probe kept as it was", got)
	}
	answer(command)
	if got := bench.codecKeptOf(fileID); got != "h264" {
		t.Errorf("the probe kept after the read = %q; want the one read again", got)
	}
	if got := bench.probeOutputOf(fileID); !bytes.Equal(got, []byte("the second output")) {
		t.Errorf("the output kept after the read = %q; want the one it was read from", got)
	}
}

// D868 §2: a disc image's title's probe is read from the disc, which only a scan reads: its read of
// the probe ends at once, given to no node.
func TestProbeReads_ADiscsTitleIsLeftToAScan(t *testing.T) {
	t.Parallel()
	bench := newProbeReadBench(t)
	record := codecRecord("Arkon (1979)/Arkon.mkv", "arkon", "mpeg2video")
	record.Observed.Probe.Format.Disc = &nodeproto.ProbeDisc{}
	bench.scan([]nodeproto.ScanRecord{record}, true)
	fileID := bench.liveFilesByPath()[readFilm].ID
	job := jobs.Job{Kind: jobs.KindReadProbe, Target: jobs.Target{FileID: fileID}}
	err := bench.reads.HandleReadProbe(t.Context(), job)
	if !jobqueue.IsPermanent(err) || len(bench.sent.commands) != 0 {
		t.Errorf("HandleReadProbe of a disc's title = %v, gave %d; want it ended, given to no node", err,
			len(bench.sent.commands))
	}
}

// D868 §3: the slow pass at idle queues, in the background, a read of the probe of each video that
// keeps no output ffprobe wrote, once; not one that keeps it, nor a disc's title.
func TestQueueProbeOutputs_QueuesTheVideosKeepingNoOutput(t *testing.T) {
	t.Parallel()
	bench := newProbeReadBench(t)
	disc := codecRecord("Metropolis (1927)/Metropolis.iso", "metropolis", "mpeg2video")
	disc.Observed.Probe.Format.Disc = &nodeproto.ProbeDisc{}
	bench.scan([]nodeproto.ScanRecord{
		codecRecord("Arkon (1979)/Arkon.mkv", "arkon", "h264"),
		withOutput(codecRecord("Arkon (1979)/Trailer.mkv", "trailer", "h264"), "kept"),
		disc,
	}, true)
	queued := &batchedJobs{}
	bench.reads.parts.Queue = queued
	if count, err := bench.reads.QueueProbeOutputs(t.Context()); err != nil || count != 1 {
		t.Fatalf("QueueProbeOutputs = %d, %v; want the one video keeping no output", count, err)
	}
	fileID := bench.liveFilesByPath()[readFilm].ID
	if len(queued.requests) != 1 || queued.requests[0].Kind != jobs.KindReadProbe ||
		queued.requests[0].FileID != fileID || queued.requests[0].Priority != jobs.PriorityBackground {
		t.Errorf("the pass queued %+v; want one background read of file %d's probe", queued.requests, fileID)
	}
}

// outputProbeRaise is mpeg2ProbeRaise reading only the output ffprobe wrote.
func outputProbeRaise(t *testing.T) raises.Set {
	t.Helper()
	set, err := raises.Set{}.Raised(raises.Probe, raises.Raise{
		Version: nodeproto.ProbeVersion + 1, Why: "a test's: MPEG-2 pictures are parsed anew",
		Concerns: []raises.Concern{{Facts: map[string][]string{"picture.codec": {"mpeg2video"}}}},
		Reads:    raises.ReadsOutput,
	})
	if err != nil {
		t.Fatal(err)
	}
	return set
}

// D868 §2: a probe raise that reads only the output ffprobe wrote queues a read of the probe of each
// file it concerns, in the background, and asks no scan; one that reads the media asks a scan.
func TestReadAgainOlderProbes_ARaiseOfTheParseReadsTheOutputNotTheMedia(t *testing.T) {
	t.Parallel()
	bench := newScanBench(t)
	bench.scan([]nodeproto.ScanRecord{
		codecRecord("Arkon (1979)/Arkon.mkv", "arkon", "mpeg2video"),
		codecRecord("Arkon (1979)/Trailer.mkv", "trailer", "h264"),
	}, true)
	nodes := &fakeNodes{id: bench.nodeID, roots: []string{root}}
	queued := &batchedJobs{}
	admin := NewAdmin(bench.database, bench.clock, nodes, bench.scans, retirementOf(&fakeWork{}))
	admin.UseRaises(outputProbeRaise(t))
	admin.UseProbeReads(queued)
	if asked, err := admin.ReadAgainOlderProbes(t.Context()); err != nil || asked != 1 {
		t.Fatalf("ReadAgainOlderProbes = %d, %v; want the one MPEG-2 file", asked, err)
	}
	fileID := bench.liveFilesByPath()[readFilm].ID
	if len(queued.requests) != 1 || queued.requests[0].Kind != jobs.KindReadProbe ||
		queued.requests[0].FileID != fileID || queued.requests[0].Priority != jobs.PriorityBackground {
		t.Errorf("the sweep queued %+v; want one background read of file %d's probe", queued.requests, fileID)
	}
	if _, isScanning := bench.inProgressOf(); isScanning {
		t.Error("a raise reading only the output asked a scan")
	}

	media := NewAdmin(bench.database, bench.clock, nodes, bench.scans, retirementOf(&fakeWork{}))
	media.UseRaises(mpeg2ProbeRaise(t))
	media.UseProbeReads(queued)
	if asked, err := media.ReadAgainOlderProbes(t.Context()); err != nil || asked != 1 {
		t.Fatalf("ReadAgainOlderProbes of a raise reading the media = %d, %v; want the one file", asked, err)
	}
	if _, isScanning := bench.inProgressOf(); !isScanning || len(queued.requests) != 1 {
		t.Errorf("a raise reading the media queued %d reads, scanning %v; want a scan alone",
			len(queued.requests)-1, isScanning)
	}
}
