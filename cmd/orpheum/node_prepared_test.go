// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"log/slog"
	"path/filepath"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// The node's maker of chunks asks its speed trials what its card cannot decode: until they end it
// tries the card for an HEVC quality, and once they have, kept from a start before, finding every
// HEVC trial on the card failed, it decodes HEVC on the CPU from the first run (D663 §4).
func TestOpenPreparedDirectory_TheMakerDecodesOnTheCPUWhatTheTrialsFoundTheCardCannot(t *testing.T) {
	t.Parallel()
	fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{})
	runner, err := execx.NewRunner(fake.Directory)
	if err != nil {
		t.Fatal(err)
	}
	config := Config{Instance: Instance{CacheDir: t.TempDir(), PersistentDir: t.TempDir()}}
	hello := nodeproto.Hello{FFmpegVersion: "8.1", FFmpegSha256: "aa"}
	vaapi := encode.Encoding{Encoder: encode.EncoderVAAPI, Card: "/dev/dri/renderD128"}
	key := speedTrialKey(hello, vaapi)
	key.TrialRecipe = 1 // speedtrial's own recipe, which New sets
	keptTrials, err := json.Marshal(map[string]any{
		"key": key, "isComplete": true, "trials": []nodeproto.SpeedTrial{
			{Codec: "hevc", BitDepth: 8, Height: 1080, DecodedOn: "cpu", GPUDecodeFailure: "No support for codec"},
			{Codec: "hevc", BitDepth: 10, Height: 1080, DecodedOn: "cpu", GPUDecodeFailure: "No support for codec"},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	writeFile(t, filepath.Join(config.Instance.speedTrialsDir(), "speed-trials.json"), string(keptTrials))
	directory, err := openPreparedDirectory(config, runner, vaapi, hello, slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(directory.shut)
	hevc := nodeproto.MakeChunks{Stream: nodeproto.ChunkStream{Kind: nodeproto.StreamQuality}, VideoCodec: "hevc"}
	if got := directory.chunkMaker.DecodingOf(hevc); got != encode.DecodedOnGPU {
		t.Errorf("before the trials ended an HEVC quality decodes on the %s; want the card tried", got)
	}
	if err := directory.speedTrials.now().Run(t.Context()); err != nil {
		t.Fatal(err)
	}
	if calls := fake.Calls(t); len(calls) != 0 {
		t.Fatalf("the trials ran FFmpeg %d times; want the kept results read, none run", len(calls))
	}
	if got := directory.chunkMaker.DecodingOf(hevc); got != encode.DecodedOnCPU {
		t.Errorf("after the trials found the card decodes no HEVC an HEVC quality decodes on the %s; want the CPU",
			got)
	}
}
