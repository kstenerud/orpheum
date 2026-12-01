// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"log/slog"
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

// chooseEncoder chooses, once a start, the encoder the node's encodes use: the first hardware one that
// works here, confined, VAAPI on the first of its cards that does, else x264 (cut-a §6, D599 §1); with
// a card named, VAAPI on it when it works, else x264 (D599 §2).
func chooseEncoder(
	ctx context.Context, runner *execx.Runner, gpus []nodeproto.GPU, namedCard string, logger *slog.Logger,
) encode.Choice {
	encoderChoice := encode.ChooseEncoder(ctx, runner, renderNodes(gpus), namedCard)
	logger.InfoContext(ctx, "this node chose its encoder",
		slogx.EventKey, "nodeEncoderChosen", "chosenEncoder", encoderChoice.Chosen.Encoder,
		"chosenCard", encoderChoice.Chosen.Card, "namedCard", namedCard, "usable", encoderChoice.Usable())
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
