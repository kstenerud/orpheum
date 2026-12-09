// SPDX-License-Identifier: AGPL-3.0-or-later

package speedtrial

import (
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/encode"
)

// The choice's measure makes the H.264 8-bit 1080p clip once into the speed trials' folder, which the
// trials then find made, and makes it into the lowest quality with each encoding's whole pipeline,
// decoded on its card where a run of chunks would be, NVENC's with the node's kernel cache, its speed
// the whole run's by the clock (D663 §4).
func TestMeasureForChoice_MakesTheClipOnceAndMeasuresTheWholePipeline(t *testing.T) {
	t.Parallel()
	fake := newFake()
	clipsDir := t.TempDir()
	measure := MeasureForChoice(fake, clipsDir, fake.clock)
	nvenc := encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: "/cache/cuda-kernels"}
	for _, encoding := range []encode.Encoding{nvenc, {Encoder: encode.EncoderVAAPI, Card: "/dev/dri/renderD129"}} {
		speed, err := measure(t.Context(), encoding)
		if err != nil || speed != 300 {
			t.Errorf("%+v measured %d, %v; want the whole run's 300%%", encoding, speed, err)
		}
	}
	wantClip := filepath.Join(clipsDir, "h264-8bit-1080p.mkv")
	if !slices.Equal(fake.clips, []string{wantClip}) {
		t.Errorf("made clips %q; want the H.264 8-bit 1080p clip once", fake.clips)
	}
	runs := fake.trialRuns()
	if len(runs) != 2 || !slices.Equal(fake.kernelCaches, []string{nvenc.KernelCache, ""}) {
		t.Fatalf("ran %q with kernel caches %q; want two runs, NVENC's with the node's cache", runs, fake.kernelCaches)
	}
	for _, run := range runs {
		isOfTheClip := strings.Contains(strings.Join(run, " "), wantClip)
		if !slices.Contains(run, "-hwaccel") || !slices.Contains(run, "400k") || !isOfTheClip {
			t.Errorf("a measure ran %q; want the clip decoded on the card, made into 400k", run)
		}
	}
	trials := newTrials(t, fake, t.TempDir(), testKey(), encode.Software(), nil)
	trials.config.ClipsDir = clipsDir
	if err := trials.Run(t.Context()); err != nil {
		t.Fatal(err)
	}
	made := 0
	for _, clip := range fake.clips {
		if clip == wantClip {
			made++
		}
	}
	if made != 1 {
		t.Errorf("the H.264 8-bit 1080p clip was made %d times; want once, the trials finding it made", made)
	}
}

// A measure whose decode on the card fails is measured decoded on the CPU, as a run of chunks would
// then be made.
func TestMeasureForChoice_ACardsDecodeFailureIsMeasuredOnTheCPU(t *testing.T) {
	t.Parallel()
	fake := newFake()
	fake.failsOnGPU = true
	measure := MeasureForChoice(fake, t.TempDir(), fake.clock)
	if speed, err := measure(t.Context(), encode.Encoding{Encoder: encode.EncoderVAAPI}); err != nil || speed != 300 {
		t.Errorf("measured %d, %v; want the CPU's decode measured after the card's failed", speed, err)
	}
}
