// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// testEncoderSettings choose an encoder Automatically, NVENC's kernels compiled into kernelCache, and
// any two working GPU candidates measured on a clip in a folder of the test's by a clock that stands
// still, so they tie and the order decides.
func testEncoderSettings(t *testing.T, kernelCache string) encoderSettings {
	t.Helper()
	return encoderSettings{
		kernelCache: kernelCache, clipsDir: t.TempDir(),
		clock: clocktest.NewFake(time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)),
	}
}

// encodersListed is ffmpeg -encoders' output naming the encoders the choice's clips are made with.
const encodersListed = ` V..... = Video
 ------
 V....D libx264              H.264 / AVC / MPEG-4 AVC / MPEG-4 part 10 (codec h264)
 V....D libx265              H.265 / HEVC (codec hevc)
`

// A node where two GPU candidates work, here NVENC and VAAPI on FFmpeg's first card, measures each at
// the whole pipeline on the H.264 and HEVC clips it makes once in the speed trials' folder, and its
// log says it chose by measuring, with each one's speed on each kind and where it decoded it (D663 §4).
func TestChooseEncoder_TwoWorkingGPUsAreMeasuredOnAClipAndLogged(t *testing.T) {
	t.Parallel()
	fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{FFmpegStdout: encodersListed})
	runner, err := execx.NewRunner(fake.Directory)
	if err != nil {
		t.Fatal(err)
	}
	settings := testEncoderSettings(t, filepath.Join(t.TempDir(), "cuda-kernels"))
	var log bytes.Buffer
	choice := chooseEncoder(t.Context(), runner, nil, settings, slog.New(slog.NewTextHandler(&log, nil)))
	if !choice.IsMeasured || choice.Chosen.Encoder != encode.EncoderNVENC {
		t.Errorf("chose %+v; want NVENC, measured, first of a tie", choice)
	}
	clips, err := os.ReadDir(settings.clipsDir)
	if err != nil || len(clips) == 0 {
		t.Errorf("the clips folder holds %v, %v; want the measure's clip", clips, err)
	}
	for _, want := range []string{
		"isMeasured=true", "logEvent=nodeEncodersMeasured", "h264_nvenc: h264 8-bit ", "h264_vaapi: h264 8-bit ",
		"% decoded on gpu; hevc 10-bit ",
	} {
		if !strings.Contains(log.String(), want) {
			t.Errorf("the log says %q; want %q in it", log.String(), want)
		}
	}
}

// The node makes the folder NVENC's trial compiles its card's kernels into, in its cache, and on a
// card where that trial works NVENC is chosen decoding there, with that folder (D663 §3).
func TestChooseEncoder_NVENCOnItsCardIsChosenWithTheNodesKernelCache(t *testing.T) {
	t.Parallel()
	fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{})
	runner, err := execx.NewRunner(fake.Directory)
	if err != nil {
		t.Fatal(err)
	}
	instance := Instance{CacheDir: t.TempDir()}
	var log bytes.Buffer
	choice := chooseEncoder(t.Context(), runner, nil, testEncoderSettings(t, instance.kernelCacheDir()),
		slog.New(slog.NewTextHandler(&log, nil)))
	want := encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: filepath.Join(instance.CacheDir, "cuda-kernels")}
	if choice.Chosen != want {
		t.Errorf("chose %+v; want %+v", choice.Chosen, want)
	}
	if info, err := os.Stat(want.KernelCache); err != nil || !info.IsDir() {
		t.Errorf("the kernel cache's folder is %v, %v; want it made", info, err)
	}
	if !strings.Contains(log.String(), "hasKernelCache=true") {
		t.Errorf("the log says %q; want the choice to say NVENC has its kernel cache", log.String())
	}
}

// A node whose kernel cache's folder cannot be made still chooses NVENC, decoding on the CPU, and
// says why (D663 §3).
func TestChooseEncoder_WithoutAKernelCacheNVENCDecodesOnTheCPU(t *testing.T) {
	t.Parallel()
	fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{})
	runner, err := execx.NewRunner(fake.Directory)
	if err != nil {
		t.Fatal(err)
	}
	blocker := filepath.Join(t.TempDir(), "file")
	if err := os.WriteFile(blocker, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	var log bytes.Buffer
	choice := chooseEncoder(t.Context(), runner, nil, testEncoderSettings(t, filepath.Join(blocker, "cuda-kernels")),
		slog.New(slog.NewTextHandler(&log, nil)))
	if choice.Chosen != (encode.Encoding{Encoder: encode.EncoderNVENC}) ||
		!strings.Contains(log.String(), "kernelCacheUnmade") {
		t.Errorf("chose %+v, logging %q; want NVENC on the CPU, and why", choice.Chosen, log.String())
	}
}

// A probe that finds nothing is no warning (go.md §10): production's node, which has no NVIDIA card,
// warned of NVENC's trial at each start (2026-12-10). What the node is the worse for is.
func TestChooseEncoder_AProbesMissIsSaidAtDebugAndNoGPUEncoderAtAllIsAWarning(t *testing.T) {
	t.Parallel()
	fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{ExitStatus: 1, Stderr: "no such device"})
	runner, err := execx.NewRunner(fake.Directory)
	if err != nil {
		t.Fatal(err)
	}
	var log bytes.Buffer
	handler := slog.NewTextHandler(&log, &slog.HandlerOptions{Level: slog.LevelDebug})
	choice := chooseEncoder(t.Context(), runner, nil, testEncoderSettings(t, t.TempDir()), slog.New(handler))
	if choice.Chosen.Encoder != encode.EncoderX264 {
		t.Fatalf("chose %+v; want x264, no trial working", choice.Chosen)
	}
	var warned, missed []string
	for line := range strings.SplitSeq(log.String(), "\n") {
		switch {
		case strings.Contains(line, "level=WARN"):
			warned = append(warned, line)
		case strings.Contains(line, "level=DEBUG") && strings.Contains(line, "encoderProbeMissed"):
			missed = append(missed, line)
		}
	}
	if len(warned) != 1 || !strings.Contains(warned[0], "nodeEncodesInSoftware") {
		t.Errorf("warned %q; want only that the node encodes in software", warned)
	}
	if len(missed) == 0 || !strings.Contains(missed[0], "no such device") {
		t.Errorf("said of its missed probes %q; want each at DEBUG with what it got back", missed)
	}
}

// A card whose encode sessions are all open at the node's start is busy, not broken (D663): NVENC is
// chosen, decoding on the CPU, and the refusal said at INFO, no warning of it (go.md §10).
func TestChooseEncoder_ACardRefusingNVENCsTrialASessionIsChosenAndSaidAtInfo(t *testing.T) {
	t.Parallel()
	fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{
		ExitStatus: 234,
		Stderr:     "[h264_nvenc @ 0x5] OpenEncodeSessionEx failed: incompatible client key (21): (no details)",
	})
	runner, err := execx.NewRunner(fake.Directory)
	if err != nil {
		t.Fatal(err)
	}
	var log bytes.Buffer
	choice := chooseEncoder(t.Context(), runner, nil, testEncoderSettings(t, t.TempDir()),
		slog.New(slog.NewTextHandler(&log, nil)))
	if choice.Chosen != (encode.Encoding{Encoder: encode.EncoderNVENC}) {
		t.Errorf("chose %+v; want NVENC, decoding on the CPU", choice.Chosen)
	}
	if strings.Contains(log.String(), "level=WARN") ||
		!strings.Contains(log.String(), "level=INFO msg=\"the card refused NVENC's trial") ||
		!strings.Contains(log.String(), "logEvent=nvencTrialSessionRefused") {
		t.Errorf("logged %q; want the refusal at INFO and no warning", log.String())
	}
}

// A speed measure the card refused an encode session, its sessions all open, is a busy card, not a
// broken one: said at INFO, no warning of it (go.md §10); seen on the GPU test machine's start with
// its card's sessions all held (2026-12-10). A measure failing for a reason of its own still warns.
func TestMeasureEncodeSpeed_ACardRefusingTheMeasureASessionIsSaidAtInfo(t *testing.T) {
	t.Parallel()
	nvenc := encode.Encoding{Encoder: encode.EncoderNVENC}
	for _, test := range []struct {
		name, stderr, wantLevel, wantEvent string
	}{
		{
			name:      "refused",
			stderr:    "[h264_nvenc @ 0x5] OpenEncodeSessionEx failed: incompatible client key (21): (no details)",
			wantLevel: "level=INFO", wantEvent: "logEvent=encodeSpeedMeasureSessionRefused",
		},
		{
			name: "failed", stderr: "no such device",
			wantLevel: "level=WARN", wantEvent: "logEvent=encodeSpeedMeasureFailed",
		},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{ExitStatus: 234, Stderr: test.stderr})
			runner, err := execx.NewRunner(fake.Directory)
			if err != nil {
				t.Fatal(err)
			}
			var log bytes.Buffer
			percent, isRefused := measureEncodeSpeed(t.Context(), runner, nvenc,
				slog.New(slog.NewTextHandler(&log, nil)))
			if isRefused != (test.wantLevel == "level=INFO") {
				t.Errorf("said the measure refused: %v; want it only of a refused session", isRefused)
			}
			if percent != 0 || !strings.Contains(log.String(), test.wantLevel) ||
				!strings.Contains(log.String(), test.wantEvent) {
				t.Errorf("measured %d%%, logging %q; want none, said %s as %s", percent, log.String(),
					test.wantLevel, test.wantEvent)
			}
			if test.wantLevel == "level=INFO" && strings.Contains(log.String(), "level=WARN") {
				t.Errorf("logged %q; want no warning of a busy card", log.String())
			}
		})
	}
}

// The speed trials hold for whether NVENC decodes on its card, which a start may change: a film
// decoded there is made at another speed (D663 §3).
func TestSpeedTrialKey_SaysWhetherNVENCDecodesOnItsCard(t *testing.T) {
	t.Parallel()
	hello := nodeproto.Hello{FFmpegVersion: "8.1", FFmpegSha256: "aa"}
	onCard := speedTrialKey(hello, encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: "/cache"})
	onCPU := speedTrialKey(hello, encode.Encoding{Encoder: encode.EncoderNVENC})
	if !onCard.IsNVENCDecodedOnCard || onCPU.IsNVENCDecodedOnCard || onCard.FFmpegVersion != "8.1" ||
		onCard.Encoder != encode.EncoderNVENC || onCard.QualityRecipe != nodeproto.QualityRecipe {
		t.Errorf("the keys are %+v on the card and %+v on the CPU; want them to differ there", onCard, onCPU)
	}
}
