// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"log/slog"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/hardware"
	"github.com/kstenerud/orpheum/internal/node/speedtrial"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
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
// works, its kernels compiled into the settings' kernel cache; a failed one is logged (logProbes), and
// NVENC then decodes on the CPU (D663 §3).
func chooseEncoder(
	ctx context.Context, runner *execx.Runner, gpus []nodeproto.GPU, settings encoderSettings, logger *slog.Logger,
) encode.Choice {
	kernelCache, err := kernelCacheMade(settings.kernelCache)
	if err != nil {
		logger.WarnContext(ctx, "this node has no folder for its card's kernels; NVENC decodes on the CPU",
			slogx.EventKey, "kernelCacheUnmade", "err", err)
	}
	measure := speedtrial.MeasureForChoice(runner, settings.clipsDir, settings.clock)
	encoderChoice := encode.ChooseEncoder(ctx, runner, renderNodes(gpus), settings.namedCard, kernelCache, measure)
	if encoderChoice.IsMeasured {
		logEncodersMeasured(ctx, encoderChoice, logger)
	}
	logProbes(ctx, encoderChoice, logger)
	logger.InfoContext(ctx, "this node chose its encoder",
		slogx.EventKey, "nodeEncoderChosen", "chosenEncoder", encoderChoice.Chosen.Encoder,
		"chosenCard", encoderChoice.Chosen.Card, "namedCard", settings.namedCard, "usable", encoderChoice.Usable(),
		"hasKernelCache", encoderChoice.Chosen.KernelCache != "", "isMeasured", encoderChoice.IsMeasured)
	return encoderChoice
}

// logProbes says what the node's probing for an encoder did not find, as a probe's miss is said
// (go.md §10): each at DEBUG, with what the probe got back, and at WARN only what the node is the
// worse for: NVENC working but decoding on the CPU (D663 §3), and no GPU encoder working at all, so
// that every picture is encoded in software. A machine with no NVIDIA card warned of NVENC's failed
// trial on its card at each start (production's node, 2026-12-10). A card that refused NVENC's trial a
// session, its sessions all open, is busy, not broken, and said at INFO (D663).
func logProbes(ctx context.Context, encoderChoice encode.Choice, logger *slog.Logger) {
	for _, trial := range encoderChoice.Trials {
		if trial.Failure != "" {
			logger.DebugContext(ctx, "probed for an encoder and did not find it working here",
				slogx.EventKey, "encoderProbeMissed", "encoder", trial.Encoder, "card", trial.Card,
				"why", trial.Failure, "onCardWhy", trial.OnCardFailure)
			continue
		}
		if trial.IsSessionRefused {
			logger.InfoContext(ctx, "the card refused NVENC's trial an encode session, its sessions all open; "+
				"NVENC is taken as working, decoding on the CPU, and a run the card refuses is made by x264",
				slogx.EventKey, "nvencTrialSessionRefused", "why", trial.OnCardFailure)
			continue
		}
		if trial.OnCardFailure != "" {
			logger.WarnContext(ctx, "NVENC could not decode and scale on its card; it decodes on the CPU",
				slogx.EventKey, "nvencOnCardFailed", "why", trial.OnCardFailure)
		}
	}
	if encoderChoice.Chosen.Encoder == encode.EncoderX264 {
		logger.WarnContext(ctx, "no GPU encoder works on this node; it encodes every picture in software, "+
			"which is slower",
			slogx.EventKey, "nodeEncodesInSoftware", "namedCard", encoderChoice.Named,
			"probed", len(encoderChoice.Trials))
	}
}

// logEncodersMeasured says, where the node chose between two or more GPU candidates by measuring
// them, for each one each kind's speed at the whole pipeline and where it was decoded, or why it
// measured none, so an admin sees why it chose as it did: the most kinds decoded on the card, then the
// fastest at its slowest (D663 §4).
func logEncodersMeasured(ctx context.Context, encoderChoice encode.Choice, logger *slog.Logger) {
	var measured []string
	for _, trial := range encoderChoice.Trials {
		if len(trial.Measures) == 0 {
			continue
		}
		name := string(trial.Encoder)
		if trial.Card != "" {
			name += "@" + trial.Card
		}
		kinds := make([]string, 0, len(trial.Measures))
		for _, measure := range trial.Measures {
			kinds = append(kinds, kindMeasured(measure))
		}
		measured = append(measured, name+": "+strings.Join(kinds, "; "))
	}
	logger.InfoContext(ctx, "this node measured its working GPU encoders and chose the one that keeps the most "+
		"decoding on its card, then the fastest",
		slogx.EventKey, "nodeEncodersMeasured", "chosenEncoder", encoderChoice.Chosen.Encoder,
		"chosenCard", encoderChoice.Chosen.Card, "measured", measured)
}

// kindMeasured is one kind's measure as the log says it: "hevc 10-bit 183% decoded on gpu", or why it
// was not tried or failed.
func kindMeasured(measure encode.KindMeasure) string {
	kind := measure.Codec + " " + strconv.Itoa(measure.BitDepth) + "-bit "
	switch {
	case measure.NotTried != "":
		return kind + "not tried: " + measure.NotTried
	case measure.Failure != "":
		return kind + "failed: " + measure.Failure
	}
	return kind + strconv.Itoa(measure.SpeedPercent) + "% decoded on " + string(measure.Decoding)
}

// kernelCacheMade is folder, made if it is missing, for NVENC's kernels compiled on its card; empty
// when it cannot be made, with why, so NVENC decodes on the CPU (D663 §3).
func kernelCacheMade(folder string) (string, error) {
	if err := os.MkdirAll(folder, 0o750); err != nil {
		return "", err
	}
	return folder, nil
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

// nodeCapabilities are what the node found it has: its confinement, per mechanism, the encoder
// trials that chose its encoder, how fast that encoder makes the lowest quality (D457), the GPU
// devices it sees (D225 §3), and whether its FFmpeg reads each film through the node (D330).
type nodeCapabilities struct {
	confinement   []confine.State
	encoderChoice encode.Choice
	// encodeSpeedPercent is the chosen encoder's speed on the lowest quality, in percent of real
	// time; zero when its trial measured none.
	encodeSpeedPercent int
	// isEncodeSpeedRefused is whether the card refused the speed measure an encode session, its
	// sessions all open, so it is measured again later (D668's waits).
	isEncodeSpeedRefused  bool
	gpus                  []nodeproto.GPU
	readsFilmsThroughNode bool
}

// encoderSettings are what choosing an encoder takes from the node's configuration: the card an
// admin named, the folder NVENC's trial compiles its card's kernels into (D663 §3), and the speed
// trials' clips folder and the clock two or more working GPU candidates are measured with (D663 §4).
type encoderSettings struct {
	namedCard, kernelCache, clipsDir string
	clock                            clock.Clock
}

// encoderSettings are instance's settings for choosing an encoder, with namedCard the card an admin
// named: its own kernel cache and speed trials' clips folder, and the system's clock, or the test's.
func (seams nodeSeams) encoderSettings(instance Instance, namedCard string) encoderSettings {
	var measureClock clock.Clock = clock.System{}
	if seams.encoderClock != nil {
		measureClock = seams.encoderClock
	}
	return encoderSettings{
		namedCard: namedCard, kernelCache: instance.kernelCacheDir(), clipsDir: instance.speedTrialClipsDir(),
		clock: measureClock,
	}
}

// detectCapabilities finds what the node has, given its confinement, its GPUs and its encoder
// settings: its encoder, and whether its FFmpeg reads films through the node, when runner then
// streams them (streamFilmsIfAble).
func detectCapabilities(
	ctx context.Context, runner *execx.Runner, confinement []confine.State, gpus []nodeproto.GPU,
	settings encoderSettings, logger *slog.Logger,
) nodeCapabilities {
	encoderChoice := chooseEncoder(ctx, runner, gpus, settings, logger)
	encodeSpeedPercent, isEncodeSpeedRefused := measureEncodeSpeed(ctx, runner, encoderChoice.Chosen, logger)
	return nodeCapabilities{
		confinement: confinement, encoderChoice: encoderChoice,
		encodeSpeedPercent: encodeSpeedPercent, isEncodeSpeedRefused: isEncodeSpeedRefused, gpus: gpus,
		readsFilmsThroughNode: streamFilmsIfAble(ctx, runner, logger),
	}
}

// measureEncodeSpeed is how fast the chosen encoder makes the lowest quality here, in percent of
// real time, for the core to judge whether this node can encode for a player at all (D457); zero,
// logged, when its trial measured none. A measure the card refused an encode session, its sessions
// all open (encode.IsSessionRefused), is a busy card, not a broken one, and said at INFO (go.md §10,
// D663), isRefused, and measured again later as a refused trial is (D668); any other failure is a
// warning.
func measureEncodeSpeed(
	ctx context.Context, runner *execx.Runner, chosen encode.Encoding, logger *slog.Logger,
) (percent int, isRefused bool) {
	percent, err := encode.MeasureSpeed(ctx, runner, chosen)
	switch {
	case err != nil && encode.IsSessionRefused(err):
		logger.InfoContext(ctx, "the card refused the speed measure an encode session, its sessions all open; "+
			"it is measured again later",
			slogx.EventKey, "encodeSpeedMeasureSessionRefused", "chosenEncoder", chosen.Encoder, "err", err)
		return 0, true
	case err != nil:
		logger.WarnContext(ctx, "this node could not measure how fast it encodes",
			slogx.EventKey, "encodeSpeedMeasureFailed", "chosenEncoder", chosen.Encoder,
			"err", err)
		return 0, false
	}
	logger.InfoContext(ctx, "this node measured how fast it encodes the lowest quality",
		slogx.EventKey, "encodeSpeedMeasured",
		"chosenEncoder", chosen.Encoder, "chosenCard", chosen.Card, "realTimePercent", percent)
	return percent, false
}
