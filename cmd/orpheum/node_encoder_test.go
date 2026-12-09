// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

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
	choice := chooseEncoder(t.Context(), runner, nil, "", instance.kernelCacheDir(),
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
	choice := chooseEncoder(t.Context(), runner, nil, "", filepath.Join(blocker, "cuda-kernels"),
		slog.New(slog.NewTextHandler(&log, nil)))
	if choice.Chosen != (encode.Encoding{Encoder: encode.EncoderNVENC}) ||
		!strings.Contains(log.String(), "kernelCacheUnmade") {
		t.Errorf("chose %+v, logging %q; want NVENC on the CPU, and why", choice.Chosen, log.String())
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
