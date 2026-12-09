// SPDX-License-Identifier: AGPL-3.0-or-later

package speedtrial

import (
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/encode"
)

// The choice's measure makes each kind's clip once into the speed trials' folder, which the trials
// then find made, and makes it into the kind's top quality with each encoding's whole pipeline,
// decoded on its card where a run of chunks would be, NVENC's with the node's kernel cache, its speed
// the whole run's by the clock and where it was decoded said (D663 §4).
func TestMeasureForChoice_MakesTheClipOnceAndMeasuresTheWholePipeline(t *testing.T) {
	t.Parallel()
	fake := newFake()
	clipsDir := t.TempDir()
	measure := MeasureForChoice(fake, clipsDir, fake.clock)
	nvenc := encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: "/cache/cuda-kernels"}
	for _, encoding := range []encode.Encoding{nvenc, {Encoder: encode.EncoderVAAPI, Card: "/dev/dri/renderD129"}} {
		for _, kind := range encode.MeasuredKinds() {
			got := measure(t.Context(), encoding, kind)
			want := encode.KindMeasure{FilmKind: kind, SpeedPercent: 300, Decoding: encode.DecodedOnGPU}
			if got != want {
				t.Errorf("%+v measured %+v; want the whole run's 300%%, decoded on the card", encoding, got)
			}
		}
	}
	wantClips := []string{
		filepath.Join(clipsDir, "h264-8bit-1080p.mkv"), filepath.Join(clipsDir, "hevc-10bit-1080p.mkv"),
	}
	if !slices.Equal(fake.clips, wantClips) {
		t.Errorf("made clips %q; want the H.264 8-bit and HEVC 10-bit 1080p clips, each once", fake.clips)
	}
	runs := fake.trialRuns()
	wantCaches := []string{nvenc.KernelCache, nvenc.KernelCache, "", ""}
	if len(runs) != 4 || !slices.Equal(fake.kernelCaches, wantCaches) {
		t.Fatalf("ran %q with kernel caches %q; want four runs, NVENC's with the node's cache", runs, fake.kernelCaches)
	}
	for index, run := range runs {
		isOfTheClip := strings.Contains(strings.Join(run, " "), wantClips[index%2])
		isTopQuality := slices.Contains(run, "8000k") && strings.Contains(strings.Join(run, " "), "h=1080")
		if !slices.Contains(run, "-hwaccel") || !isTopQuality || !isOfTheClip {
			t.Errorf("a measure ran %q; want its kind's clip decoded on the card, made into 8000k at 1080p", run)
		}
	}
	trials := newTrials(t, fake, t.TempDir(), testKey(), encode.Software(), nil)
	trials.config.ClipsDir = clipsDir
	if err := trials.Run(t.Context()); err != nil {
		t.Fatal(err)
	}
	for _, wantClip := range wantClips {
		if made := countOf(fake.clips, wantClip); made != 1 {
			t.Errorf("%s was made %d times; want once, the trials finding it made", wantClip, made)
		}
	}
}

// countOf is how many of all are one.
func countOf(all []string, one string) int {
	count := 0
	for _, each := range all {
		if each == one {
			count++
		}
	}
	return count
}

// A measure whose decode on the card fails is measured decoded on the CPU, as a run of chunks would
// then be made, and says so, for the choice to count it against the card (D663 §4).
func TestMeasureForChoice_ACardsDecodeFailureIsMeasuredOnTheCPU(t *testing.T) {
	t.Parallel()
	fake := newFake()
	fake.failsOnGPU = true
	measure := MeasureForChoice(fake, t.TempDir(), fake.clock)
	hevc := encode.FilmKind{Codec: "hevc", BitDepth: 10}
	got := measure(t.Context(), encode.Encoding{Encoder: encode.EncoderVAAPI}, hevc)
	if want := (encode.KindMeasure{FilmKind: hevc, SpeedPercent: 300, Decoding: encode.DecodedOnCPU}); got != want {
		t.Errorf("measured %+v; want the CPU's decode measured after the card's failed, and said", got)
	}
}

// A kind whose clip this FFmpeg has no encoder to make, HEVC without libx265, is not tried, as the
// speed trials do not try it (D663 §4).
func TestMeasureForChoice_AKindThisFFmpegCannotMakeIsNotTried(t *testing.T) {
	t.Parallel()
	fake := newFake()
	fake.encoders = strings.ReplaceAll(allEncoders, "libx265", "libkvazaar")
	measure := MeasureForChoice(fake, t.TempDir(), fake.clock)
	vaapi := encode.Encoding{Encoder: encode.EncoderVAAPI}
	hevc := measure(t.Context(), vaapi, encode.FilmKind{Codec: "hevc", BitDepth: 10})
	if !strings.Contains(hevc.NotTried, "libx265") || hevc.Failure != "" || len(fake.trialRuns()) != 0 {
		t.Errorf("measured HEVC as %+v, running %q; want it not tried, for want of libx265", hevc, fake.trialRuns())
	}
	if h264 := measure(t.Context(), vaapi, encode.FilmKind{Codec: "h264", BitDepth: 8}); h264.SpeedPercent != 300 {
		t.Errorf("measured H.264 as %+v; want it measured", h264)
	}
}
