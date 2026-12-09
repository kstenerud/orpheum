// SPDX-License-Identifier: AGPL-3.0-or-later

package encode

import (
	"context"
	"fmt"
	"io"
	"slices"
	"strconv"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// Encoder is the H.264 encoder an encode uses: NVENC, else VAAPI, else Quick Sync, else x264 (D663 §1,
// D332).
type Encoder string

// The encoders, in the order a node tries them. Their names are the hello's capabilities (cut-a
// §4): what the node found it can use.
const (
	EncoderQuickSync Encoder = nodeproto.EncoderQuickSync
	EncoderNVENC     Encoder = nodeproto.EncoderNVENC
	EncoderVAAPI     Encoder = nodeproto.EncoderVAAPI
	EncoderX264      Encoder = nodeproto.EncoderX264
)

// Encoding is the encoder an encode uses and, on VAAPI, the card it opens: a render node's path, or
// empty for FFmpeg's own first one (D332 §2, D599).
type Encoding struct {
	Encoder

	Card string
}

// Software is the encoding every node can fall back on: x264 on the CPU, which needs no trial (D332 §1).
func Software() Encoding {
	return Encoding{Encoder: EncoderX264}
}

// candidates are the encodings a node tries, in order (D663 §1, D599 §1): NVENC, then VAAPI on each
// card, and on the named one though the node did not find it, which its trial then fails, or on
// FFmpeg's own first card where it found none, then Quick Sync; x264 needs no trial. VAAPI comes
// before Quick Sync because only a VAAPI encode decodes and scales on the card (DecodesOnGPU), and
// FFmpeg's Quick Sync on Linux runs on a VAAPI device (libavutil/hwcontext_qsv.c), so a machine
// whose Quick Sync works has a VAAPI that does: production's i3-N305 chose Quick Sync and decoded
// every picture on its processors, at 0.7 of real time under three encodes (2026-12-09).
func candidates(cards []string, named string) []Encoding {
	tried := []Encoding{{Encoder: EncoderNVENC}}
	if named != "" && !slices.Contains(cards, named) {
		cards = append(slices.Clone(cards), named)
	}
	if len(cards) == 0 {
		tried = append(tried, Encoding{Encoder: EncoderVAAPI})
	}
	for _, card := range cards {
		tried = append(tried, Encoding{Encoder: EncoderVAAPI, Card: card})
	}
	return append(tried, Encoding{Encoder: EncoderQuickSync})
}

// vaapiDevice opens FFmpeg's own VAAPI device for the run, on card, or FFmpeg's first render node
// when it names none, and makes it the one filters upload to (D332 §2, D599).
func vaapiDevice(card string) []string {
	device := "vaapi=va"
	if card != "" {
		device += ":" + card
	}
	return []string{"-init_hw_device", device, "-filter_hw_device", "va"}
}

// startAtZero is the filter that starts an encode's times at its first picture, as a copied
// picture's start at its first keyframe, so its forced keyframes and the segment muxer's cuts count
// from the same picture. FFmpeg forces a keyframe at the first picture shown at or after each time
// of -force_key_frames on its own clock, from the file's start, while the segment muxer counts its
// cuts from its first packet (idiosyncrasies.md): a picture starting after the file does, as an
// MP4's empty edit delays one for a sound starting before it, had every keyframe forced that much
// earlier than its cut, which missed it, so an encode from the film's start never made chunk 0
// (file 1282's picture 105 ms after its sound, staging, 2026-11-26). A run sought into the film
// starts within a picture of zero, and is moved that little.
const startAtZero = "setpts=PTS-STARTPTS"

// vaapiUpload converts a picture to NV12 and uploads it to the card, which h264_vaapi encodes from.
const vaapiUpload = "format=nv12,hwupload"

// Decoding is where an encode's picture is decoded and scaled: on the CPU, as every encode's was, or
// on the GPU, the picture kept on the card from the decoder to the encoder.
type Decoding string

// The places an encode's picture is decoded, as a run's log line names them (decodedOn).
const (
	DecodedOnCPU Decoding = "cpu"
	DecodedOnGPU Decoding = "gpu"
)

// vaapiDecodes is whether codec, by the name FFmpeg's probe gives it, is one the pinned FFmpeg (8.1)
// has a VAAPI decoder for (its libavcodec/hwaccels.h); a card decodes those of them its driver
// offers, at the profiles it offers.
func vaapiDecodes(codec string) bool {
	switch codec {
	case "av1", "h263", "h264", "hevc", "mjpeg", "mpeg2video", "mpeg4", "vc1", "vp8", "vp9", "vvc", "wmv3":
		return true
	}
	return false
}

// DecodesOnGPU is whether an encode of a picture in codec is first tried decoded and scaled on the
// GPU it is encoded on: on VAAPI, of a codec FFmpeg decodes through it. Kept on the card, an HEVC
// Main 10 picture at 1080p encoded at 5.94 times real time on production's Celeron J3455, not 2.65
// decoded and scaled on its four cores, and at 432p at 11.4, not 3.09, on a tenth of the CPU (the
// owner, 2026-11-27: "We should be using the hardware available to us for as much as we can").
// Quick Sync's, NVENC's and x264's encodes decode on the CPU as before.
func (encoder Encoder) DecodesOnGPU(codec string) bool {
	return encoder == EncoderVAAPI && vaapiDecodes(codec)
}

// DecodeArguments are an encode's input options, before its film: decoded on the GPU, by VAAPI on
// the run's device (vaapiDevice), each picture left on the card; none on the CPU. Where the card
// cannot open the decoder for the picture's codec or profile, FFmpeg decodes on the CPU by itself
// and hands the filter a picture in memory, which scale_vaapi cannot take: the run fails at its first
// picture, and the maker runs it again decoded on the CPU (internal/node/chunks, idiosyncrasies.md).
func (encoder Encoder) DecodeArguments(decoding Decoding) []string {
	if encoder != EncoderVAAPI || decoding != DecodedOnGPU {
		return nil
	}
	return []string{"-hwaccel", "vaapi", "-hwaccel_device", "va", "-hwaccel_output_format", "vaapi"}
}

// vaapiScale scales a picture on the card to height lines with its shape and makes it NV12, 8-bit,
// as h264_vaapi takes it, reckoning a -2 width and the sample aspect ratio as the CPU's scale does
// (FFmpeg's ff_scale_eval_dimensions and ff_scale_adjust_dimensions), so a picture decoded on the GPU
// comes out the size and shape of one decoded on the CPU (idiosyncrasies.md).
func vaapiScale(height int) string {
	return "scale_vaapi=w=-2:h=" + strconv.Itoa(height) + ":format=nv12"
}

// UsesGPU is whether an encode with it opens the GPU, which its confinement must grant.
func (encoder Encoder) UsesGPU() bool { return encoder != EncoderX264 }

// Picture is the picture an encode reads: where it is decoded, and whether it is coded as interlaced
// fields, which the encode weaves into frames before all else (execx.Deinterlace, D645). An
// interlaced picture is decoded on the CPU, where its fields are woven (internal/node/chunks'
// DecodingOf); Quick Sync's, NVENC's and x264's encodes decode every picture there.
type Picture struct {
	Decoding     Decoding
	IsInterlaced bool
}

// cpuFilters are a picture's filters on the CPU before it is scaled: its fields woven into frames
// where it is interlaced, then its times started at its first picture (startAtZero).
func (picture Picture) cpuFilters() string {
	if picture.IsInterlaced {
		return execx.Deinterlace + "," + startAtZero
	}
	return startAtZero
}

// QualityArguments are the encoding's video arguments for a chunk's quality (D247 §6): 8-bit H.264
// at kbps, its peak at most 1.5 times that, scaled to height with the source's shape, and keyframes
// at keyframesAt, a list of seconds from its first picture, and nowhere else, so its chunks cut where
// the copied picture's do (slow-links.md §10). Its times start at its first picture (startAtZero).
// On VAAPI a picture decoded on the GPU (DecodeArguments) is scaled there by vaapiScale, and one
// decoded on the CPU is scaled on the CPU and uploaded, on its card; the other encoders take one
// decoded on the CPU. A picture coded as interlaced fields, decoded on the CPU, is deinterlaced
// before all else, one frame out for each in, so its rate and keyframes are the source's (D645).
func (encoding Encoding) QualityArguments(kbps, height int, keyframesAt string, picture Picture) []string {
	encoder := encoding.Encoder
	rate := func(kbps int) string { return strconv.Itoa(kbps) + "k" }
	scale := picture.cpuFilters() + ",scale=-2:" + strconv.Itoa(height)
	rates := []string{
		"-profile:v", "high", "-b:v", rate(kbps), "-maxrate", rate(kbps * 3 / 2), "-bufsize", rate(2 * kbps),
		"-g", "100000", "-force_key_frames", keyframesAt,
	}
	if encoder == EncoderVAAPI {
		// It has no preset, and the scaled picture reaches it on the card rather than in a pixel format.
		filter := scale + "," + vaapiUpload
		if picture.Decoding == DecodedOnGPU && !picture.IsInterlaced {
			filter = startAtZero + "," + vaapiScale(height)
		}
		return slices.Concat(vaapiDevice(encoding.Card), []string{codecFlag, "h264_vaapi", "-vf", filter}, rates)
	}
	codec, preset, pixelFormat, extra := "libx264", "veryfast", "yuv420p", []string{"-sc_threshold", "0"}
	switch encoder {
	case EncoderQuickSync:
		// Without it, Quick Sync makes a forced keyframe an I picture but not an IDR, which no chunk can
		// start on (measured on an i3-N305, 2026-10-23).
		codec, pixelFormat, extra = "h264_qsv", "nv12", []string{"-forced_idr", "1"}
	case EncoderNVENC:
		codec, preset, extra = "h264_nvenc", "p4", []string{"-forced-idr", "1"}
	case EncoderVAAPI, EncoderX264:
	}
	return slices.Concat(
		[]string{codecFlag, codec, "-preset", preset, "-vf", scale, "-pix_fmt", pixelFormat}, rates, extra,
	)
}

// codecFlag names a stream's codec on FFmpeg's command line.
const codecFlag = "-c:v"

// trialTimeout bounds one encoder's trial: a GPU that hangs is not one to encode with.

// A trial encodes its test picture as a chunk of a low quality is encoded.
const (
	trialKbps   = 1000
	trialHeight = 360
)
const trialTimeout = 30 * time.Second

// Trial is one hardware encoder's trial on this machine, on a card for VAAPI: it worked, or Failure
// says why, in FFmpeg's words (D225 §3).
type Trial struct {
	Encoding
	Failure string
}

// Choice is the encoding a node encodes chunks with, the card an admin named that chose it, and the
// trials that chose it.
type Choice struct {
	Chosen Encoding
	// Named is the card an admin named (D599 §2), empty for Automatic.
	Named  string
	Trials []Trial
}

// Usable is every encoder the node can use: the hardware ones whose trial worked, each once, and x264.
func (choice Choice) Usable() []Encoder {
	var usable []Encoder
	for _, trial := range choice.Trials {
		if trial.Failure == "" && !slices.Contains(usable, trial.Encoder) {
			usable = append(usable, trial.Encoder)
		}
	}
	return append(usable, EncoderX264)
}

// TrialRunner runs an encoder's trial to its end, streaming its stdout: execx.Runner.
type TrialRunner interface {
	RunStreaming(
		ctx context.Context, tool execx.Tool, access confine.Access, arguments []string, stdout io.Writer,
	) error
}

// ChooseEncoder tries each hardware encoder, VAAPI on each of cards, the machine's render nodes,
// encoding a second of test picture confined as a run of chunks is, and chooses the first that
// works, or x264 when none does (D332 §1, D599 §1). With a card named, it chooses VAAPI on that card
// when its trial works and x264 when it does not, never another (D599 §2); every trial still runs,
// for the System page.
func ChooseEncoder(ctx context.Context, runner TrialRunner, cards []string, named string) Choice {
	choice := Choice{Chosen: Software(), Named: named}
	for _, candidate := range candidates(cards, named) {
		trial := Trial{Encoding: candidate}
		if err := tryEncoder(ctx, runner, candidate); err != nil {
			trial.Failure = err.Error()
		} else if choice.Chosen.Encoder == EncoderX264 && (named == "" || candidate.Card == named) {
			choice.Chosen = candidate
		}
		choice.Trials = append(choice.Trials, trial)
	}
	return choice
}

// tryEncoder encodes a second of generated test picture with encoding, to nothing.
func tryEncoder(ctx context.Context, runner TrialRunner, encoding Encoding) error {
	ctx, cancel := context.WithTimeout(ctx, trialTimeout)
	defer cancel()
	arguments := append([]string{
		"-v", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=1",
	}, encoding.QualityArguments(trialKbps, trialHeight, "0", Picture{Decoding: DecodedOnCPU})...)
	arguments = append(arguments, "-f", "null", "-")
	err := runner.RunStreaming(ctx, execx.FFmpeg, confine.Access{UsesGPU: true}, arguments, io.Discard)
	if err != nil {
		if encoding.Card != "" {
			return fmt.Errorf("try %s on %s: %w", encoding.Encoder, encoding.Card, err)
		}
		return fmt.Errorf("try %s: %w", encoding.Encoder, err)
	}
	return nil
}
