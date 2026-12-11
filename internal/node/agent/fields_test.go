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

// fakeFieldSampler answers every place with one field order, keeping the stream and place asked.
type fakeFieldSampler struct {
	fieldOrder string
	asked      chan [2]int64
}

func (sampler fakeFieldSampler) SampleFieldsAt(
	_ context.Context, _ execx.Film, streamIndex int, atMs int64,
) (string, error) {
	sampler.asked <- [2]int64{int64(streamIndex), atMs}
	return sampler.fieldOrder, nil
}

// D676 §4: the node samples the picture the core named, checked to be the one it named, at the place
// and stream asked, and answers the field order found; a file changed since is refused, unsampled.
func TestAgent_SamplesAPicturesFieldsAtThePlaceAsked(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	sampler := fakeFieldSampler{fieldOrder: "tt", asked: make(chan [2]int64, 4)}
	root, _ := startAgentWithWorkers(t, socket,
		Workers{Scanner: fakeScanner{}, Artworker: fakeArtworker{}, FieldSampler: sampler})
	const contents = "every byte of a film"
	if err := os.WriteFile(filepath.Join(root.Path(), "film.mkv"), []byte(contents), 0o600); err != nil {
		t.Fatal(err)
	}
	ask := func(job int64, payloadHash string) nodeproto.FieldsSampled {
		t.Helper()
		core.commands <- nodeproto.Command{
			CommandSeq: job, JobID: job,
			Work: nodeproto.Work{Type: nodeproto.CommandSampleFields, SampleFields: &nodeproto.SampleFields{
				Video: nodeproto.BytesFile{
					RootPath: root.Path(), Path: []byte("film.mkv"), PayloadHash: payloadHash,
				},
				StreamIndex: 1, AtMs: 30_000,
			}},
		}
		return *testutil.Receive(t, core.fieldSamples, "the field sample").FieldsSampled
	}
	if sampled := ask(1, nodetest.PayloadHashHex(t, contents)); sampled.FieldOrder != "tt" ||
		sampled.Refusal != "" || sampled.Failure != "" {
		t.Errorf("the field sample = %+v; want the field order found, tt", sampled)
	}
	if asked := testutil.Receive(t, sampler.asked, "the place asked"); asked != [2]int64{1, 30_000} {
		t.Errorf("the sampler was asked stream %d at %d ms; want stream 1 at 30000 ms", asked[0], asked[1])
	}
	if changed := ask(2, nodetest.PayloadHashHex(t, "another film")); changed.Refusal == "" ||
		changed.FieldOrder != "" {
		t.Errorf("a file not the one named: %+v; want it refused, unsampled", changed)
	}
}
