// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/nodetest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// fakeProbeReader reads a whole output as a probe of codec "replayed", an output "partial" as lacking a
// run, and a file as a probe of codec "probed" with output "fresh", saying each file it opened.
type fakeProbeReader struct{ opened chan string }

func (reader fakeProbeReader) Reparse(_ context.Context, output []byte) (nodeproto.Probe, bool, error) {
	if string(output) == "partial" {
		return nodeproto.Probe{}, false, nil
	}
	return nodeproto.Probe{Streams: []nodeproto.ProbeStream{{Codec: "replayed"}}}, true, nil
}

func (reader fakeProbeReader) ProbeKeepingOutput(
	_ context.Context, film execx.Film,
) (nodeproto.Probe, []byte, error) {
	reader.opened <- filepath.Base(film.Path)
	return nodeproto.Probe{Streams: []nodeproto.ProbeStream{{Codec: "probed"}}}, []byte("fresh"), nil
}

// D868 §2: a probe read again from output holding every run opens no file; from output lacking a run,
// or none, the node probes the file the core named and answers ffprobe's output with it, saying it
// read the media; a disc image's title is left to a scan.
func TestAgent_ReadsAProbeAgainFromTheOutputSentElseFromTheFile(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	reader := fakeProbeReader{opened: make(chan string, 4)}
	root, _ := startAgentWithWorkers(t, socket,
		Workers{Scanner: fakeScanner{}, Artworker: fakeArtworker{}, ProbeReader: reader})
	const contents = "every byte of a film"
	if err := os.WriteFile(filepath.Join(root.Path(), "film.mkv"), []byte(contents), 0o600); err != nil {
		t.Fatal(err)
	}
	ask := func(job int64, name, output string) nodeproto.ProbeRead {
		t.Helper()
		core.commands <- nodeproto.Command{
			CommandSeq: job, JobID: job,
			Work: nodeproto.Work{Type: nodeproto.CommandReadProbe, ReadProbe: &nodeproto.ReadProbe{
				Video: nodeproto.BytesFile{
					RootPath: root.Path(), Path: []byte(name), PayloadHash: nodetest.PayloadHashHex(t, contents),
				},
				Output: []byte(output),
			}},
		}
		return *testutil.Receive(t, core.probeReads, "the probe read").ProbeRead
	}
	replayed := ask(1, "film.mkv", "whole")
	if replayed.Probe == nil || replayed.Probe.Streams[0].Codec != "replayed" || replayed.ReadMedia ||
		string(replayed.Output) != "whole" {
		t.Errorf("the read from whole output = %+v; want the output's probe, the media unread", replayed)
	}
	select {
	case name := <-reader.opened:
		t.Errorf("the read from whole output opened %q; want no file opened", name)
	default:
	}
	for job, output := range map[int64]string{2: "partial", 3: ""} {
		probed := ask(job, "film.mkv", output)
		if probed.Probe == nil || probed.Probe.Streams[0].Codec != "probed" || !probed.ReadMedia ||
			string(probed.Output) != "fresh" {
			t.Errorf("the read from output %q = %+v; want the file's probe and output, the media read", output,
				probed)
		}
		testutil.Receive(t, reader.opened, "the file probed")
	}
	if disc := ask(4, "film.iso", ""); disc.Failure == "" || disc.Probe != nil {
		t.Errorf("the read of a disc image = %+v; want it failed, left to a scan", disc)
	}
}
