// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"log/slog"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/hardware"
	"github.com/kstenerud/orpheum/internal/node/speedtrial"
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

// chooseEncoder chooses, once a start, the encoder the node's encodes use: the hardware one that works
// here, confined, else x264 (cut-a §6, D599 §1); where two or more GPU candidates work, the fastest at
// the whole pipeline on a clip made in the speed trials' clips folder (D663 §4); with a card named,
// VAAPI on it when it works, else x264 (D599 §2). NVENC decodes on its card when its trial there
// works, its kernels compiled into the settings' kernel cache; a failed one is logged, and NVENC then
// decodes on the CPU (D663 §3).
func chooseEncoder(
	ctx context.Context, runner *execx.Runner, gpus []nodeproto.GPU, settings encoderSettings, logger *slog.Logger,
) encode.Choice {
	kernelCache := settings.kernelCache
	if err := os.MkdirAll(kernelCache, 0o750); err != nil {
		logger.WarnContext(ctx, "this node has no folder for its card's kernels; NVENC decodes on the CPU",
			slogx.EventKey, "kernelCacheUnmade", "err", err)
		kernelCache = ""
	}
	measure := speedtrial.MeasureForChoice(runner, settings.clipsDir, settings.clock)
	encoderChoice := encode.ChooseEncoder(ctx, runner, renderNodes(gpus), settings.namedCard, kernelCache, measure)
	if encoderChoice.IsMeasured {
		logEncodersMeasured(ctx, encoderChoice, logger)
	}
	for _, trial := range encoderChoice.Trials {
		if trial.OnCardFailure != "" {
			logger.WarnContext(ctx, "NVENC could not decode and scale on its card; it decodes on the CPU",
				slogx.EventKey, "nvencOnCardFailed", "isNvencUsable", trial.Failure == "",
				"why", trial.OnCardFailure)
		}
	}
	logger.InfoContext(ctx, "this node chose its encoder",
		slogx.EventKey, "nodeEncoderChosen", "chosenEncoder", encoderChoice.Chosen.Encoder,
		"chosenCard", encoderChoice.Chosen.Card, "namedCard", settings.namedCard, "usable", encoderChoice.Usable(),
		"hasKernelCache", encoderChoice.Chosen.KernelCache != "", "isMeasured", encoderChoice.IsMeasured)
	return encoderChoice
}

// logEncodersMeasured says, where the node chose between two or more GPU candidates by measuring
// them, each one's speed at the whole pipeline or why it measured none, so an admin sees why it chose
// as it did (D663 §4).
func logEncodersMeasured(ctx context.Context, encoderChoice encode.Choice, logger *slog.Logger) {
	var measured []string
	for _, trial := range encoderChoice.Trials {
		if trial.SpeedPercent == 0 && trial.MeasureFailure == "" {
			continue
		}
		name := string(trial.Encoder)
		if trial.Card != "" {
			name += "@" + trial.Card
		}
		if trial.MeasureFailure != "" {
			measured = append(measured, name+": "+trial.MeasureFailure)
		} else {
			measured = append(measured, name+": "+strconv.Itoa(trial.SpeedPercent)+"%")
		}
	}
	logger.InfoContext(ctx, "this node measured its working GPU encoders and chose the fastest",
		slogx.EventKey, "nodeEncodersMeasured", "chosenEncoder", encoderChoice.Chosen.Encoder,
		"chosenCard", encoderChoice.Chosen.Card, "realTimePercents", measured)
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
