// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"log/slog"
	"os"
	"path/filepath"
	"strings"

	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/hardware"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// foundGPUs are the machine's GPUs, or the test's.
func (seams nodeSeams) foundGPUs() []nodeproto.GPU {
	if seams.gpus != nil {
		return seams.gpus()
	}
	return hardware.GPUs()
}

// kernelCacheDir is where a node instance keeps the kernels NVENC's trial compiles on its card, which
// each run decoded on the card copies (encode.Encoding.KernelCache, D663 §3): in its cache, since the
// trial compiles them again when gone.
func (instance Instance) kernelCacheDir() string {
	return filepath.Join(instance.CacheDir, "cuda-kernels")
}

// chooseEncoder chooses, once a start, the encoder the node's encodes use: the first hardware one that
// works here, confined, VAAPI on the first of its cards that does, else x264 (cut-a §6, D599 §1); with
// a card named, VAAPI on it when it works, else x264 (D599 §2). NVENC decodes on its card when its
// trial there works, its kernels compiled into kernelCache; a failed one is logged, and NVENC then
// decodes on the CPU (D663 §3).
func chooseEncoder(
	ctx context.Context, runner *execx.Runner, gpus []nodeproto.GPU, namedCard, kernelCache string,
	logger *slog.Logger,
) encode.Choice {
	if err := os.MkdirAll(kernelCache, 0o750); err != nil {
		logger.WarnContext(ctx, "this node has no folder for its card's kernels; NVENC decodes on the CPU",
			slogx.EventKey, "kernelCacheUnmade", "err", err)
		kernelCache = ""
	}
	encoderChoice := encode.ChooseEncoder(ctx, runner, renderNodes(gpus), namedCard, kernelCache)
	for _, trial := range encoderChoice.Trials {
		if trial.OnCardFailure != "" {
			logger.WarnContext(ctx, "NVENC could not decode and scale on its card; it decodes on the CPU",
				slogx.EventKey, "nvencOnCardFailed", "isNvencUsable", trial.Failure == "",
				"why", trial.OnCardFailure)
		}
	}
	logger.InfoContext(ctx, "this node chose its encoder",
		slogx.EventKey, "nodeEncoderChosen", "chosenEncoder", encoderChoice.Chosen.Encoder,
		"chosenCard", encoderChoice.Chosen.Card, "namedCard", namedCard, "usable", encoderChoice.Usable(),
		"hasKernelCache", encoderChoice.Chosen.KernelCache != "")
	return encoderChoice
}

// renderNodes are the cards VAAPI may open among gpus: each render node, in the order found.
func renderNodes(gpus []nodeproto.GPU) []string {
	var cards []string
	for _, gpu := range gpus {
		if strings.HasPrefix(filepath.Base(gpu.DevicePath), "renderD") {
			cards = append(cards, gpu.DevicePath)
		}
	}
	return cards
}
