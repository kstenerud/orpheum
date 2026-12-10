// SPDX-License-Identifier: AGPL-3.0-or-later

package encode

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// Encoder is the H.264 encoder an encode uses: of NVENC and VAAPI, the one that works or the one of
// those that do measured best, else x264 (D663 §1, §2, §4, D332).
type Encoder string

// The encoders, in the order a node tries them. Their names are the hello's capabilities (cut-a
// §4): what the node found it can use.
const (
	EncoderNVENC Encoder = nodeproto.EncoderNVENC
	EncoderVAAPI Encoder = nodeproto.EncoderVAAPI
	EncoderX264  Encoder = nodeproto.EncoderX264
)

// Encoding is the encoder an encode uses and, on VAAPI, the card it opens: a render node's path, or
// empty for FFmpeg's own first one (D332 §2, D599).
type Encoding struct {
	Encoder

	Card string
	// KernelCache is, on NVENC, the node's own folder its trial compiled scale_cuda's kernel into,
	// on the card, at the node's start (ChooseEncoder): NVENC's encodes are decoded and scaled on the
	// card, each run with a copy of it (KernelCacheCopy, D663 §3). Empty where that trial failed, or
	// the node named no folder, and NVENC's encodes decode on the CPU.
	KernelCache string
}

// Software is the encoding every node can fall back on: x264 on the CPU, which needs no trial (D332 §1).
func Software() Encoding {
	return Encoding{Encoder: EncoderX264}
}

// sessionRefused is what FFmpeg's NVENC prints when the card opens it no encode session
// (libavcodec/nvenc.c, nvenc_print_error), whatever the driver's reason after it: a consumer card's
// limit of sessions open at once is reached, said "incompatible client key (21)" by driver 580.196 on
// an RTX 3090, which opens eight, and "out of memory (10)" by others (idiosyncrasies.md, D663).
const sessionRefused = "OpenEncodeSessionEx failed"

// IsSessionRefused is whether err is FFmpeg failing because the card refused its encoder a session:
// the card is busy with other encodes, its own or another program's, not unable to make the picture.
// A run so refused is not the card failing to decode its film (internal/node/chunks, D663).
func IsSessionRefused(err error) bool {
	var failure *execx.RunError
	return errors.As(err, &failure) && strings.Contains(failure.StderrTail, sessionRefused)
}

// candidates are the encodings a node tries, in order (D663 §1, §2, D599 §1): NVENC, then VAAPI on
// each card, and on the named one though the node did not find it, which its trial then fails, or on
// FFmpeg's own first card where it found none; x264 needs no trial. An Intel chip's one path is VAAPI:
// Quick Sync is retired (D663 §2), as FFmpeg's Quick Sync on Linux runs on a VAAPI device
// (libavutil/hwcontext_qsv.c), so a machine whose Quick Sync works has a VAAPI that does, and only a
// VAAPI encode decodes and scales on the card (DecodesOnGPU): production's i3-N305 chose Quick Sync
// and decoded every picture on its processors, at 0.7 of real time under three encodes (2026-12-09).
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
	return tried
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

// nvdecDecodes is whether codec, by the name FFmpeg's probe gives it, is one the pinned FFmpeg (8.1)
// has an NVDEC decoder for (its libavcodec/hwaccels.h, the _nvdec entries); a card decodes those of
// them it offers, at the profiles it offers: not H.264 High 10, which no NVIDIA card does.
func nvdecDecodes(codec string) bool {
	switch codec {
	case "av1", "h264", "hevc", "mjpeg", "mpeg1video", "mpeg2video", "mpeg4", "vc1", "vp8", "vp9", "wmv3":
		return true
	}
	return false
}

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
// GPU it is encoded on: on VAAPI, of a codec FFmpeg decodes through it; on NVENC whose trial on the
// card passed (KernelCache), of a codec FFmpeg decodes through NVDEC (D663 §3). Kept on the card, an
// HEVC Main 10 picture at 1080p encoded at 5.94 times real time on production's Celeron J3455, not
// 2.65 decoded and scaled on its four cores, and at 432p at 11.4, not 3.09, on a tenth of the CPU
// (the owner, 2026-11-27: "We should be using the hardware available to us for as much as we can").
// An x264 encode decodes on the CPU as before.
func (encoding Encoding) DecodesOnGPU(codec string) bool {
	switch encoding.Encoder {
	case EncoderVAAPI:
		return vaapiDecodes(codec)
	case EncoderNVENC:
		return encoding.isNVENCOnCard() && nvdecDecodes(codec)
	case EncoderX264:
	}
	return false
}

// isNVENCOnCard is whether the encoding is NVENC decoding and scaling on its card: its trial there
// passed, and warmed the kernel cache its runs copy.
func (encoding Encoding) isNVENCOnCard() bool {
	return encoding.Encoder == EncoderNVENC && encoding.KernelCache != ""
}

// DecodeArguments are an encode's input options, before its film: decoded on the GPU, by VAAPI on
// the run's device (vaapiDevice) or by NVDEC through CUDA, each picture left on the card; none on the
// CPU. Where the card cannot open the decoder for the picture's codec or profile, FFmpeg fails the
// run at its first picture: VAAPI's falls back to a decode on the CPU, whose picture in memory
// scale_vaapi cannot take, and CUDA's says the hardware lacks the capability (H.264 High 10). The
// maker then runs it again decoded on the CPU (internal/node/chunks, idiosyncrasies.md).
func (encoding Encoding) DecodeArguments(decoding Decoding) []string {
	switch {
	case decoding != DecodedOnGPU:
		return nil
	case encoding.Encoder == EncoderVAAPI:
		return []string{"-hwaccel", "vaapi", "-hwaccel_device", "va", "-hwaccel_output_format", "vaapi"}
	case encoding.isNVENCOnCard():
		return []string{"-hwaccel", "cuda", "-hwaccel_output_format", "cuda"}
	}
	return nil
}

// kernelCacheName is the folder, inside a run's own, its copy of the kernel cache is made in.
const kernelCacheName = "kernels"

// KernelCacheCopy copies the encoding's kernel cache into a new folder inside folder, one a run
// already writes and that is removed when it ends, and returns the copy's path, for one run decoded
// on its card to read and write as its own (confine.Access.KernelCache): CUDA ignores a cache it
// cannot write, and compiles scale_cuda's kernel at every start, 2.5 s, and a run reading a hostile
// film can spoil only its own copy, never the node's (D663 §3). Nothing, and "", for an encoding
// without one.
func (encoding Encoding) KernelCacheCopy(folder string) (string, error) {
	if !encoding.isNVENCOnCard() {
		return "", nil
	}
	copied := filepath.Join(folder, kernelCacheName)
	if err := os.CopyFS(copied, os.DirFS(encoding.KernelCache)); err != nil {
		return "", fmt.Errorf("copy the kernel cache for a run: %w", err)
	}
	return copied, nil
}

// cudaScale scales a picture on the NVIDIA card to height lines with its shape and makes it NV12,
// 8-bit, as vaapiScale does, so a picture decoded on the card comes out the size, sample aspect
// ratio and keyframes of one decoded on the CPU (measured on an RTX 3090, 2026-12-09, for H.264, HEVC
// Main 10, MPEG-2, MPEG-4 Part 2, VP9, AV1, odd sizes and 2160p).
func cudaScale(height int) string {
	return "scale_cuda=w=-2:h=" + strconv.Itoa(height) + ":format=nv12"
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
// DecodingOf); x264's encodes decode every picture there.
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
// decoded on the CPU is scaled on the CPU and uploaded, on its card; on NVENC on its card one decoded
// on the GPU is scaled there by cudaScale and reaches the encoder there, in no pixel format; the
// other encoders take one decoded on the CPU. A picture coded as interlaced fields, decoded on the CPU, is deinterlaced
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
		return slices.Concat(vaapiDevice(encoding.Card), []string{codecFlag, "h264_vaapi", filterFlag, filter}, rates)
	}
	codec, preset, pixelFormat, extra := "libx264", "veryfast", "yuv420p", []string{"-sc_threshold", "0"}
	if encoding.isNVENCOnCard() && picture.Decoding == DecodedOnGPU && !picture.IsInterlaced {
		return slices.Concat(
			[]string{codecFlag, "h264_nvenc", "-preset", "p4", filterFlag, startAtZero + "," + cudaScale(height)},
			rates, nvencIDR(),
		)
	}
	if encoder == EncoderNVENC {
		codec, preset, extra = "h264_nvenc", "p4", nvencIDR()
	}
	return slices.Concat(
		[]string{codecFlag, codec, "-preset", preset, filterFlag, scale, "-pix_fmt", pixelFormat}, rates, extra,
	)
}

// nvencIDR makes NVENC's forced keyframes IDR pictures, which a chunk can start on.
func nvencIDR() []string { return []string{"-forced-idr", "1"} }

// codecFlag names a stream's codec on FFmpeg's command line.
const codecFlag = "-c:v"

// filterFlag names a stream's filter graph on FFmpeg's command line.
const filterFlag = "-vf"

// generatedInput is FFmpeg's input of a picture it generates from source, a lavfi graph, with only
// its errors written.
func generatedInput(source string) []string {
	return []string{"-v", "error", "-f", "lavfi", "-i", source}
}

// trialTimeout bounds one encoder's trial: a GPU that hangs is not one to encode with.

// A trial encodes its test picture as a chunk of a low quality is encoded.
const (
	trialKbps   = 1000
	trialHeight = 360
)
const trialTimeout = 30 * time.Second

// Trial is one hardware encoder's trial on this machine, on a card for VAAPI: it worked, or Failure
// says why, in FFmpeg's words (D225 §3). NVENC's is tried decoded and scaled on its card first, and
// OnCardFailure says why that failed where NVENC then worked with the picture on the CPU (D663 §3).
//
// Where two or more GPU candidates worked, each was measured for the choice (Choice.IsMeasured, D663
// §4): Measures are its measure on each of the kinds the choice measures by (MeasuredKinds).
//
// A trial the card refused an encode session, its sessions all open (IsSessionRefused), says nothing
// of whether NVENC works: the card is busy, not broken. NVENC is then taken as working, with no
// Failure, decoding on the CPU as where its trial on the card failed, and IsSessionRefused says so; a
// run the card refuses is made by the software encoder (internal/node/chunks, D663).
type Trial struct {
	Encoding
	Failure          string
	OnCardFailure    string
	IsSessionRefused bool
	Measures         []KindMeasure
}

// Choice is the encoding a node encodes chunks with, the card an admin named that chose it, and the
// trials that chose it.
type Choice struct {
	Chosen Encoding
	// Named is the card an admin named (D599 §2), empty for Automatic.
	Named  string
	Trials []Trial
	// IsMeasured is whether the choice was made by measuring the GPU candidates that worked, two or
	// more of them (D663 §4), not by their order alone.
	IsMeasured bool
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

// FilmKind is a kind of film a GPU candidate is measured on: its picture's codec, by the name
// FFmpeg's probe gives it, and bit depth, at 1080p.
type FilmKind struct {
	Codec    string
	BitDepth int
}

// MeasuredKinds are the kinds two or more working GPU candidates are measured on (D663 §4): H.264 at
// 8 bits, the most usual film, and HEVC at 10 bits, which a card without an HEVC decoder sends to the
// processors where another card decodes it.
func MeasuredKinds() []FilmKind {
	const h264, hevc = "h264", "hevc"
	return []FilmKind{{Codec: h264, BitDepth: 8}, {Codec: hevc, BitDepth: 10}}
}

// KindMeasure is one GPU candidate's measure on one kind: how fast it made the whole pipeline, a coded
// film's picture decoded, scaled and encoded as a run of chunks would at the kind's top quality, in
// percent of real time, and where the picture was decoded, the card's decode failing over to the CPU's
// as a run's does; or Failure says why it measured none; or NotTried says why this FFmpeg could not
// make the kind's clip, and every candidate is then ranked without the kind.
type KindMeasure struct {
	FilmKind
	Decoding     Decoding
	SpeedPercent int
	Failure      string
	NotTried     string
}

// isDecodedOnCard is whether the kind was measured decoded on the card.
func (measure KindMeasure) isDecodedOnCard() bool {
	return measure.Failure == "" && measure.NotTried == "" && measure.Decoding == DecodedOnGPU
}

// Measure is encoding's measure on kind: speedtrial.MeasureForChoice. It is run only to choose
// between two or more GPU candidates that work (ChooseEncoder, D663 §4).
type Measure func(ctx context.Context, encoding Encoding, kind FilmKind) KindMeasure

// measureTimeout bounds one candidate's measure on one kind, the kind's clip's making with the first
// candidate's: a GPU that has not made a few seconds of film in it is not one to choose by its speed.
// It bounds each kind, not the candidate, so a slow processor making the HEVC clip takes no time from
// the H.264 measure.
const measureTimeout = 2 * time.Minute

// ChooseEncoder tries each hardware encoder, VAAPI on each of cards, the machine's render nodes,
// encoding a second of test picture confined as a run of chunks is, and chooses among those that work,
// or x264 when none does (D332 §1, D599 §1). With a card named, it chooses VAAPI on that card when its
// trial works and x264 when it does not, never another, and measures nothing (D599 §2); every trial
// still runs, for the System page. NVENC is tried first scaled on its card, its kernel compiled into
// kernelCache, a folder of the node's own (tryOnCard); where that fails, or kernelCache is empty, it
// is tried with the picture on the CPU, and encodes so (D663 §3). Of the GPU candidates that work,
// NVENC and VAAPI on each card, one is chosen as it is, unmeasured; two or more are each measured and
// the one chosen that decodes the most of the measured kinds on its card, then the fastest at its
// slowest kind (chooseMeasured, D663 §4). Software, x264, is chosen only when no GPU works (the owner,
// 2026-12-09: "if we have a working GPU just use it").
func ChooseEncoder(
	ctx context.Context, runner TrialRunner, cards []string, named, kernelCache string, measure Measure,
) Choice {
	choice := Choice{Named: named}
	for _, candidate := range candidates(cards, named) {
		choice.Trials = append(choice.Trials, tryCandidate(ctx, runner, candidate, kernelCache))
	}
	return choose(ctx, choice, measure)
}

// IsAnyRefused is whether a trial of the choice was refused an encode session by its card, its
// sessions all open (Trial.IsSessionRefused): what it says of NVENC is a guess until it is tried again
// (TryRefusedAgain, D668).
func (choice Choice) IsAnyRefused() bool {
	return slices.ContainsFunc(choice.Trials, func(trial Trial) bool { return trial.IsSessionRefused })
}

// TryRefusedAgain tries again each trial of choice its card refused an encode session, as the node's
// start tried it (tryCandidate), with the same kernel cache, so a busy moment at the start does not
// fix the node's answer for its life (D668). Where every one is refused again, it is choice as it was,
// nothing measured, to be tried again later (IsAnyRefused). Otherwise each such trial has its answer,
// working, on its card or not, or failed for a reason of its own, and the encoding is chosen again
// from the trials as the start chose (choose): measured afresh where two or more GPU candidates work,
// so a card the refusal kept from its measure is measured.
func TryRefusedAgain(
	ctx context.Context, runner TrialRunner, choice Choice, kernelCache string, measure Measure,
) Choice {
	trials := slices.Clone(choice.Trials)
	isAnswered := false
	for index, trial := range trials {
		if !trial.IsSessionRefused {
			continue
		}
		trials[index] = tryCandidate(ctx, runner, Encoding{Encoder: trial.Encoder, Card: trial.Card}, kernelCache)
		isAnswered = isAnswered || !trials[index].IsSessionRefused
	}
	if !isAnswered {
		return choice
	}
	for index := range trials {
		trials[index].Measures = nil
	}
	choice.Trials = trials
	return choose(ctx, choice, measure)
}

// choose is choice with the encoding its trials choose (ChooseEncoder): VAAPI on the card an admin
// named when its trial works, else x264; with none named, the one GPU candidate that works, or of two
// or more the one measured best (chooseMeasured), else x264.
func choose(ctx context.Context, choice Choice, measure Measure) Choice {
	choice.Chosen, choice.IsMeasured = Software(), false
	named := choice.Named
	if named != "" {
		isNamed := func(trial Trial) bool { return trial.Failure == "" && trial.Card == named }
		if at := slices.IndexFunc(choice.Trials, isNamed); at >= 0 {
			choice.Chosen = choice.Trials[at].Encoding
		}
		return choice
	}
	var measured []int
	for trialIndex, trial := range choice.Trials {
		if trial.Failure == "" {
			measured = append(measured, trialIndex)
		}
	}
	switch {
	case len(measured) > 1:
		choice.Chosen, choice.IsMeasured = chooseMeasured(ctx, choice.Trials, measured, measure), true
	case len(measured) == 1:
		choice.Chosen = choice.Trials[measured[0]].Encoding
	}
	return choice
}

// tryCandidate is candidate's trial: NVENC's first decoded and scaled on its card, its kernel compiled
// into kernelCache, where it names one (tryOnCard), and with the picture on the CPU where that failed
// or it names none, as every other encoder's is (tryEncoder, D663 §3). An NVENC trial the card refused
// a session, its sessions all open, is no failure (Trial.IsSessionRefused).
func tryCandidate(ctx context.Context, runner TrialRunner, candidate Encoding, kernelCache string) Trial {
	trial := Trial{Encoding: candidate}
	err := errNotOnCard
	if candidate.Encoder == EncoderNVENC && kernelCache != "" {
		onCard := Encoding{Encoder: EncoderNVENC, KernelCache: kernelCache}
		if err = tryOnCard(ctx, runner, onCard); err == nil {
			trial.Encoding = onCard
		} else {
			trial.OnCardFailure = err.Error()
		}
	}
	if err != nil {
		trial.IsSessionRefused = IsSessionRefused(err)
		err = tryEncoder(ctx, runner, candidate)
	}
	switch {
	case candidate.Encoder == EncoderNVENC && IsSessionRefused(err):
		// The card is busy, not broken: NVENC is taken as working, decoding on the CPU, and a run the
		// card refuses later is made by the software encoder (internal/node/chunks, D663).
		trial.IsSessionRefused = true
	case err != nil:
		trial.Failure, trial.IsSessionRefused = err.Error(), false
	}
	return trial
}

// chooseMeasured measures each of trials at measured, the GPU candidates that worked, NVENC and VAAPI
// on each card, in order, on each of MeasuredKinds, keeping the measures on its trial, and is the one
// that ranks first (outranks): on a tie the first in the order. Software, x264, is never measured
// against a GPU that works (the owner, 2026-12-09: "Leave the CPU free for other stuff").
func chooseMeasured(ctx context.Context, trials []Trial, measured []int, measure Measure) Encoding {
	best := measured[0]
	for _, trialIndex := range measured {
		for _, kind := range MeasuredKinds() {
			kindMeasure := measureBounded(ctx, measure, trials[trialIndex].Encoding, kind)
			trials[trialIndex].Measures = append(trials[trialIndex].Measures, kindMeasure)
		}
		if outranks(trials[trialIndex].Measures, trials[best].Measures) {
			best = trialIndex
		}
	}
	return trials[best].Encoding
}

// outranks is whether a candidate measured as measures ranks before one measured as other (D663 §4):
// first by how many of the kinds it decoded on its card, leaving the processors free (the owner,
// 2026-12-09: "Leave the CPU free for other stuff"), then by its slowest kind's speed, as a node is as
// good as its worst usual film. A kind not tried counts for neither; a failed one decoded nowhere, at
// no speed.
func outranks(measures, other []KindMeasure) bool {
	cardDecodes, otherCardDecodes := cardDecodesOf(measures), cardDecodesOf(other)
	if cardDecodes != otherCardDecodes {
		return cardDecodes > otherCardDecodes
	}
	return slowestSpeedOf(measures) > slowestSpeedOf(other)
}

// cardDecodesOf is how many of measures' kinds were decoded on the card.
func cardDecodesOf(measures []KindMeasure) int {
	decodes := 0
	for _, measure := range measures {
		if measure.isDecodedOnCard() {
			decodes++
		}
	}
	return decodes
}

// slowestSpeedOf is the slowest speed of the kinds of measures tried, a failed one's none; of none
// tried, none.
func slowestSpeedOf(measures []KindMeasure) int {
	slowest, isAnyTried := 0, false
	for _, measure := range measures {
		if measure.NotTried != "" {
			continue
		}
		if !isAnyTried || measure.SpeedPercent < slowest {
			slowest, isAnyTried = measure.SpeedPercent, true
		}
	}
	return slowest
}

// measureBounded is measure of encoding on kind within measureTimeout. One that says no speed fails,
// and a failed one, which says what failed, was decoded nowhere and has no speed.
func measureBounded(ctx context.Context, measure Measure, encoding Encoding, kind FilmKind) KindMeasure {
	ctx, cancel := context.WithTimeout(ctx, measureTimeout)
	defer cancel()
	kindMeasure := measure(ctx, encoding, kind)
	kindMeasure.FilmKind = kind
	if kindMeasure.NotTried != "" {
		return kindMeasure
	}
	if kindMeasure.Failure == "" && kindMeasure.SpeedPercent <= 0 {
		kindMeasure.Failure = errMeasuredNoSpeed.Error()
	}
	if kindMeasure.Failure != "" {
		what := string(encoding.Encoder)
		if encoding.Card != "" {
			what += " on " + encoding.Card
		}
		kindMeasure.Failure = "measure " + what + ": " + kindMeasure.Failure
		kindMeasure.Decoding, kindMeasure.SpeedPercent = "", 0
	}
	return kindMeasure
}

// errMeasuredNoSpeed is a measure that ended without a speed.
var errMeasuredNoSpeed = errors.New("measured no speed")

// errNotOnCard is an encoder not tried on its card, which is then tried with the picture on the CPU.
var errNotOnCard = errors.New("not tried on its card")

// trialSource is the generated test picture an encoder's trial encodes: a second of it.
const trialSource = "testsrc2=size=640x360:rate=25:duration=1"

// onCardTrialSource is the generated picture NVENC's trial on its card uploads, larger than the
// trial's quality, so scale_cuda scales it and does not pass it through.
const onCardTrialSource = "testsrc2=size=1280x720:rate=25:duration=1"

// cudaUpload converts a generated picture to NV12 and uploads it to the NVIDIA card, where a picture
// NVDEC decoded already is.
const cudaUpload = "format=nv12,hwupload_cuda"

// tryOnCard encodes a second of generated test picture with NVENC as a quality decoded on the card is
// encoded, uploaded to the card first, to nothing, with its kernel cache granted: it proves scale_cuda
// works on this card and leaves its compiled kernel in the cache, which every run decoded on the card
// copies (KernelCacheCopy, D663 §3). Only this trial, of a generated picture, writes the cache.
func tryOnCard(ctx context.Context, runner TrialRunner, encoding Encoding) error {
	ctx, cancel := context.WithTimeout(ctx, trialTimeout)
	defer cancel()
	quality := encoding.QualityArguments(trialKbps, trialHeight, "0", Picture{Decoding: DecodedOnGPU})
	filter := slices.Index(quality, filterFlag) + 1
	quality[filter] = cudaUpload + "," + quality[filter]
	arguments := slices.Concat(generatedInput(onCardTrialSource), quality,
		[]string{"-f", "null", "-"})
	access := confine.Access{UsesGPU: true, KernelCache: encoding.KernelCache}
	if err := runner.RunStreaming(ctx, execx.FFmpeg, access, arguments, io.Discard); err != nil {
		return fmt.Errorf("try %s scaled on its card: %w", encoding.Encoder, err)
	}
	return nil
}

// tryEncoder encodes a second of generated test picture with encoding, to nothing.
func tryEncoder(ctx context.Context, runner TrialRunner, encoding Encoding) error {
	ctx, cancel := context.WithTimeout(ctx, trialTimeout)
	defer cancel()
	arguments := append(generatedInput(trialSource),
		encoding.QualityArguments(trialKbps, trialHeight, "0", Picture{Decoding: DecodedOnCPU})...)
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
