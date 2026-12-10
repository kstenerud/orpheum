// SPDX-License-Identifier: AGPL-3.0-or-later

package encode_test

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
)

// pictureOnCPU and pictureOnGPU are a progressive picture decoded on the CPU and on the card.
var (
	pictureOnCPU = encode.Picture{Decoding: encode.DecodedOnCPU}
	pictureOnGPU = encode.Picture{Decoding: encode.DecodedOnGPU}
)

// fakeTrialRunner is a machine whose encoders work or not, as works says, by the encoder's name, or
// "h264_vaapi@<card>" for VAAPI on a card, recording each trial's access and arguments.
type fakeTrialRunner struct {
	worksByEncoder map[string]bool
	// isCUDAScaleFailing is a card whose scale_cuda fails, as a driver without CUDA's would.
	isCUDAScaleFailing bool
	// isCardFull is a card whose encode sessions are all open, refusing every NVENC trial one.
	isCardFull bool
	accesses   []confine.Access
	runs       [][]string
}

func (machine *fakeTrialRunner) RunStreaming(
	_ context.Context, _ execx.Tool, access confine.Access, arguments []string, _ io.Writer,
) error {
	machine.accesses = append(machine.accesses, access)
	machine.runs = append(machine.runs, arguments)
	tried := after(arguments, "-c:v")
	if card, isOnCard := strings.CutPrefix(after(arguments, "-init_hw_device"), "vaapi=va:"); isOnCard {
		tried += "@" + card
	}
	if machine.isCardFull && after(arguments, "-c:v") == "h264_nvenc" {
		return fmt.Errorf("try: %w", errSessionRefused)
	}
	if machine.isCUDAScaleFailing && strings.Contains(after(arguments, "-vf"), "scale_cuda") {
		return errors.New("cannot load libcuda.so.1")
	}
	if machine.worksByEncoder[tried] {
		return nil
	}
	return errors.New("no such device")
}

func TestChooseEncoder_TakesTheFirstHardwareEncoderThatWorksConfinedOrX264(t *testing.T) {
	t.Parallel()
	nvidia := &fakeTrialRunner{worksByEncoder: map[string]bool{"h264_nvenc": true}}
	choice := encode.ChooseEncoder(t.Context(), nvidia, nil, "", "", unmeasured)
	wantUsable := []encode.Encoder{encode.EncoderNVENC, encode.EncoderX264}
	if choice.Chosen.Encoder != encode.EncoderNVENC || !slices.Equal(choice.Usable(), wantUsable) {
		t.Errorf("with NVENC only: %+v; want NVENC, and x264 usable too", choice)
	}
	for _, access := range nvidia.accesses {
		if !access.UsesGPU {
			t.Errorf("a trial ran without the GPU granted: %+v; it would fail confined, as a real encode would", access)
		}
	}
	none := encode.ChooseEncoder(t.Context(), &fakeTrialRunner{worksByEncoder: map[string]bool{}}, nil, "", "",
		unmeasured)
	if none.Chosen.Encoder != encode.EncoderX264 || !slices.Equal(none.Usable(), []encode.Encoder{encode.EncoderX264}) {
		t.Errorf("with no GPU: %+v; want x264 (cut-a §6)", none)
	}
}

// An Intel chip's one path is VAAPI: a node never tries Quick Sync, so one whose VAAPI fails encodes
// with x264 though its h264_qsv would open, and one whose VAAPI works has VAAPI and x264 alone usable
// (D663 §2).
func TestChooseEncoder_QuickSyncIsNeverTriedSoAnIntelChipWithoutVAAPIEncodesInSoftware(t *testing.T) {
	t.Parallel()
	withoutVAAPI := &fakeTrialRunner{worksByEncoder: map[string]bool{"h264_qsv": true}}
	choice := encode.ChooseEncoder(t.Context(), withoutVAAPI, []string{"/dev/dri/renderD128"}, "", "", unmeasured)
	if choice.Chosen != encode.Software() || !slices.Equal(choice.Usable(), []encode.Encoder{encode.EncoderX264}) {
		t.Errorf("an Intel chip whose VAAPI fails: %+v; want x264 alone (D663 §2)", choice)
	}
	for _, run := range withoutVAAPI.runs {
		if codec := after(run, "-c:v"); codec != "h264_nvenc" && codec != "h264_vaapi" {
			t.Errorf("a trial ran %s; want NVENC and VAAPI alone tried (D663 §2)", codec)
		}
	}
	intel := &fakeTrialRunner{worksByEncoder: map[string]bool{"h264_qsv": true, "h264_vaapi": true}}
	choice = encode.ChooseEncoder(t.Context(), intel, nil, "", "", unmeasured)
	want := []encode.Encoder{encode.EncoderVAAPI, encode.EncoderX264}
	if choice.Chosen.Encoder != encode.EncoderVAAPI || !slices.Equal(choice.Usable(), want) {
		t.Errorf("an Intel chip whose VAAPI works: %+v; want VAAPI chosen, and x264 usable too (D663 §2)", choice)
	}
}

func TestChooseEncoder_EachTrialSaysWhyItFailedInFFmpegsWords(t *testing.T) {
	t.Parallel()
	nvidia := &fakeTrialRunner{worksByEncoder: map[string]bool{"h264_nvenc": true}}
	choice := encode.ChooseEncoder(t.Context(), nvidia, nil, "", "", unmeasured)
	if len(choice.Trials) != 2 {
		t.Fatalf("trials %+v; want NVENC's and VAAPI's (D225 §3, D663 §1, §2)", choice.Trials)
	}
	nvenc, vaapi := choice.Trials[0], choice.Trials[1]
	if nvenc.Encoder != encode.EncoderNVENC || nvenc.Failure != "" {
		t.Errorf("NVENC's trial is %+v; want it worked", nvenc)
	}
	if vaapi.Encoder != encode.EncoderVAAPI || !strings.Contains(vaapi.Failure, "no such device") {
		t.Errorf("VAAPI's trial is %+v; want its failure in the words the run gave", vaapi)
	}
}

// A node with only an AMD card encodes on it through VAAPI, which comes after NVENC and before x264
// (D332, D663 §1).
func TestChooseEncoder_AnAMDCardEncodesThroughVAAPIAfterNVENC(t *testing.T) {
	t.Parallel()
	amd := &fakeTrialRunner{worksByEncoder: map[string]bool{"h264_vaapi": true}}
	choice := encode.ChooseEncoder(t.Context(), amd, nil, "", "", unmeasured)
	want := []encode.Encoder{encode.EncoderVAAPI, encode.EncoderX264}
	if choice.Chosen.Encoder != encode.EncoderVAAPI || !slices.Equal(choice.Usable(), want) {
		t.Errorf("with an AMD card: %+v; want VAAPI, and x264 usable too", choice)
	}
	for _, access := range amd.accesses {
		if !access.UsesGPU {
			t.Errorf("a trial ran without the GPU granted: %+v", access)
		}
	}
	nvidiaAndAMD := &fakeTrialRunner{worksByEncoder: map[string]bool{"h264_nvenc": true, "h264_vaapi": true}}
	chosen := encode.ChooseEncoder(t.Context(), nvidiaAndAMD, nil, "", "", unmeasured).Chosen.Encoder
	if chosen != encode.EncoderNVENC {
		t.Errorf("with NVENC and VAAPI: %s, want NVENC first (D332)", chosen)
	}
}

// A chunk's quality on VAAPI scales the picture and then uploads it, with keyframes at the chunk's
// times and nowhere else, as every encoder's (D332, D247 §6).
func TestQualityArguments_OnVAAPIScaleThenUploadWithTheChunksKeyframes(t *testing.T) {
	t.Parallel()
	vaapi := encode.Encoding{Encoder: encode.EncoderVAAPI}.QualityArguments(1500, 480, "0,1.5,4", pictureOnCPU)
	x264 := encode.Software().QualityArguments(1500, 480, "0,1.5,4", pictureOnCPU)
	if got := after(vaapi, "-vf"); got != "setpts=PTS-STARTPTS,scale=-2:480,format=nv12,hwupload" {
		t.Errorf("a VAAPI quality's filter is %q, want its times from its first picture, the scale, then the upload",
			got)
	}
	if after(vaapi, "-init_hw_device") != "vaapi=va" || after(vaapi, "-c:v") != "h264_vaapi" {
		t.Errorf("a VAAPI quality: %q; want its device and h264_vaapi", vaapi)
	}
	for _, flag := range []string{"-b:v", "-maxrate", "-bufsize", "-g", "-force_key_frames", "-profile:v"} {
		if after(vaapi, flag) != after(x264, flag) {
			t.Errorf("a VAAPI quality's %s is %q, x264's %q; want the same", flag, after(vaapi, flag),
				after(x264, flag))
		}
	}
	if slices.Contains(vaapi, "-preset") || slices.Contains(vaapi, "-pix_fmt") {
		t.Errorf("a VAAPI quality names a preset or pixel format: %q", vaapi)
	}
}

// A chunk's quality on VAAPI decoded on the GPU is decoded on the run's device with each picture
// left on the card, and scaled there to the same -2 width, made 8-bit NV12, with no upload; its
// rates and keyframes are the same as decoded on the CPU (the owner, 2026-11-27).
func TestQualityArguments_OnVAAPIDecodedOnTheGPUScaleOnTheCard(t *testing.T) {
	t.Parallel()
	onGPU := encode.Encoding{Encoder: encode.EncoderVAAPI}.QualityArguments(1500, 480, "0,1.5,4", pictureOnGPU)
	onCPU := encode.Encoding{Encoder: encode.EncoderVAAPI}.QualityArguments(1500, 480, "0,1.5,4", pictureOnCPU)
	if got := after(onGPU, "-vf"); got != "setpts=PTS-STARTPTS,scale_vaapi=w=-2:h=480:format=nv12" {
		t.Errorf("a quality decoded on the GPU is filtered %q; want its times from its first picture, then "+
			"scaled on the card to NV12", got)
	}
	at := slices.Index(onGPU, "-vf")
	cpuAt := slices.Index(onCPU, "-vf")
	if !slices.Equal(onGPU[:at], onCPU[:cpuAt]) || !slices.Equal(onGPU[at+2:], onCPU[cpuAt+2:]) {
		t.Errorf("decoded on the GPU %q, on the CPU %q; want them to differ only in the filter", onGPU, onCPU)
	}
	vaapiEncoding := encode.Encoding{Encoder: encode.EncoderVAAPI}
	if got := vaapiEncoding.DecodeArguments(encode.DecodedOnGPU); !slices.Equal(got, []string{
		"-hwaccel", "vaapi", "-hwaccel_device", "va", "-hwaccel_output_format", "vaapi",
	}) {
		t.Errorf("a VAAPI decode's input options are %q; want VAAPI on the run's device, kept on the card", got)
	}
	for _, encoder := range []encode.Encoder{
		encode.EncoderX264, encode.EncoderNVENC, encode.EncoderVAAPI,
	} {
		if got := (encode.Encoding{Encoder: encoder}).DecodeArguments(encode.DecodedOnCPU); got != nil {
			t.Errorf("%s decoding on the CPU has input options %q; want none", encoder, got)
		}
	}
	for _, encoder := range []encode.Encoder{encode.EncoderX264, encode.EncoderNVENC} {
		if got := (encode.Encoding{Encoder: encoder}).DecodeArguments(encode.DecodedOnGPU); got != nil {
			t.Errorf("%s has GPU decode options %q; want none, as only VAAPI, and NVENC with a kernel cache, "+
				"decode on the GPU", encoder, got)
		}
		if !slices.Equal(encode.Encoding{Encoder: encoder}.QualityArguments(1500, 480, "0,4", pictureOnGPU),
			encode.Encoding{Encoder: encoder}.QualityArguments(1500, 480, "0,4", pictureOnCPU)) {
			t.Errorf("%s's quality changes with where it is decoded; want it untouched", encoder)
		}
	}
	if got := after(encode.Software().QualityArguments(1500, 480, "0,4", pictureOnCPU), "-vf"); got !=
		"setpts=PTS-STARTPTS,scale=-2:480" {
		t.Errorf("x264's filter is %q; want it as before", got)
	}
}

// A chunk's forced keyframes are IDR pictures on every encoder that needs a flag for it, as a chunk
// can start only on one.
func TestQualityArguments_ForcedKeyframesAreIDRsOnNVENC(t *testing.T) {
	t.Parallel()
	nvenc := encode.Encoding{Encoder: encode.EncoderNVENC}
	if got := after(nvenc.QualityArguments(1500, 480, "0,4", pictureOnCPU), "-forced-idr"); got != "1" {
		t.Errorf("NVENC's -forced-idr is %q, want 1", got)
	}
}

// after is what follows flag in arguments, or "" when flag is absent.
func after(arguments []string, flag string) string {
	if at := slices.Index(arguments, flag); at >= 0 && at+1 < len(arguments) {
		return arguments[at+1]
	}
	return ""
}

// A node with several cards tries VAAPI on each in turn, after NVENC, and encodes on the first whose
// trial works (D599 §1, D663 §1); each card's trial is on the page.
func TestChooseEncoder_TriesVAAPIOnEachCardAndTakesTheFirstThatWorks(t *testing.T) {
	t.Parallel()
	cards := []string{"/dev/dri/renderD128", "/dev/dri/renderD129", "/dev/dri/renderD130"}
	machine := &fakeTrialRunner{worksByEncoder: map[string]bool{
		"h264_vaapi@/dev/dri/renderD129": true, "h264_vaapi@/dev/dri/renderD130": true,
	}}
	choice := encode.ChooseEncoder(t.Context(), machine, cards, "", "", unmeasured)
	want := encode.Encoding{Encoder: encode.EncoderVAAPI, Card: "/dev/dri/renderD129"}
	if choice.Chosen != want {
		t.Errorf("with the second and third cards working: chose %+v, want the second (D599 §1)", choice.Chosen)
	}
	var tried []string
	for _, trial := range choice.Trials {
		tried = append(tried, string(trial.Encoder)+"@"+trial.Card)
	}
	wantTried := []string{
		"h264_nvenc@", "h264_vaapi@/dev/dri/renderD128",
		"h264_vaapi@/dev/dri/renderD129", "h264_vaapi@/dev/dri/renderD130",
	}
	if !slices.Equal(tried, wantTried) {
		t.Errorf("tried %q; want NVENC, then VAAPI on each card in turn", tried)
	}
	if failure := choice.Trials[1].Failure; !strings.Contains(failure, "/dev/dri/renderD128") {
		t.Errorf("the first card's failure is %q; want it to name the card", failure)
	}
	if usable := choice.Usable(); !slices.Equal(usable, []encode.Encoder{encode.EncoderVAAPI, encode.EncoderX264}) {
		t.Errorf("usable %q; want VAAPI once, and x264", usable)
	}
}

// A card an admin names is the only hardware a node encodes on: VAAPI on it when its trial works,
// else software, never another card nor NVENC (D599 §2). One the node did not find is
// tried, and fails.
func TestChooseEncoder_ANamedCardIsUsedOrTheNodeEncodesInSoftware(t *testing.T) {
	t.Parallel()
	cards := []string{"/dev/dri/renderD128", "/dev/dri/renderD129"}
	everything := map[string]bool{
		"h264_nvenc": true, "h264_vaapi@/dev/dri/renderD128": true, "h264_vaapi@/dev/dri/renderD129": true,
	}
	named := encode.ChooseEncoder(t.Context(), &fakeTrialRunner{worksByEncoder: everything}, cards,
		"/dev/dri/renderD129", "", unmeasured)
	if want := (encode.Encoding{Encoder: encode.EncoderVAAPI, Card: "/dev/dri/renderD129"}); named.Chosen != want ||
		named.Named != "/dev/dri/renderD129" {
		t.Errorf("with the second card named and working: %+v; want VAAPI on it", named)
	}
	failing := map[string]bool{"h264_nvenc": true, "h264_vaapi@/dev/dri/renderD128": true}
	failed := encode.ChooseEncoder(t.Context(), &fakeTrialRunner{worksByEncoder: failing}, cards,
		"/dev/dri/renderD129", "", unmeasured)
	if failed.Chosen != encode.Software() {
		t.Errorf("with the named card failing: chose %+v; want software, not another (D599 §2)", failed.Chosen)
	}
	if len(failed.Trials) != 3 {
		t.Errorf("trials %+v; want every one still run, for the page", failed.Trials)
	}
	gone := encode.ChooseEncoder(t.Context(), &fakeTrialRunner{worksByEncoder: everything}, cards,
		"/dev/dri/renderD131", "", unmeasured)
	isNamed := func(trial encode.Trial) bool { return trial.Card == "/dev/dri/renderD131" }
	namedAt := slices.IndexFunc(gone.Trials, isNamed)
	if gone.Chosen.Encoder != encode.EncoderX264 || namedAt < 0 || gone.Trials[namedAt].Failure == "" {
		t.Errorf("with a named card the node did not find: %+v; want it tried, failed, and software", gone)
	}
}

// A VAAPI encode opens the card it names, and FFmpeg's own first one when it names none (D599).
func TestQualityArguments_OnVAAPIOpenTheEncodingsCard(t *testing.T) {
	t.Parallel()
	onCard := encode.Encoding{Encoder: encode.EncoderVAAPI, Card: "/dev/dri/renderD129"}
	if got := after(onCard.QualityArguments(1500, 480, "0", pictureOnCPU), "-init_hw_device"); got !=
		"vaapi=va:/dev/dri/renderD129" {
		t.Errorf("VAAPI on the second card opens %q; want that card", got)
	}
	if got := after(encode.Encoding{Encoder: encode.EncoderVAAPI}.QualityArguments(1500, 480, "0",
		pictureOnCPU), "-init_hw_device"); got != "vaapi=va" {
		t.Errorf("VAAPI on no card opens %q; want FFmpeg's own", got)
	}
}

// A quality of a picture coded as interlaced fields weaves each frame's fields into one picture first,
// one picture out for each in, on every encoder; on VAAPI on the CPU, then uploaded, never scaled on
// the card, whose filter takes no picture in memory. A progressive picture's is as it was (D645).
func TestQualityArguments_AnInterlacedPictureIsDeinterlacedFirst(t *testing.T) {
	t.Parallel()
	want := map[encode.Encoder]string{
		encode.EncoderX264:  "bwdif=mode=send_frame:parity=auto:deint=all,setpts=PTS-STARTPTS,scale=-2:480",
		encode.EncoderNVENC: "bwdif=mode=send_frame:parity=auto:deint=all,setpts=PTS-STARTPTS,scale=-2:480",
		encode.EncoderVAAPI: "bwdif=mode=send_frame:parity=auto:deint=all,setpts=PTS-STARTPTS,scale=-2:480," +
			"format=nv12,hwupload",
	}
	for encoder, filter := range want {
		encoding := encode.Encoding{Encoder: encoder}
		for _, decoding := range []encode.Decoding{encode.DecodedOnCPU, encode.DecodedOnGPU} {
			woven := encoding.QualityArguments(1500, 480, "0,4", encode.Picture{Decoding: decoding, IsInterlaced: true})
			if got := after(woven, "-vf"); got != filter {
				t.Errorf("%s decoded on the %s: an interlaced picture is filtered %q, want %q", encoder, decoding, got,
					filter)
			}
		}
		plain := encoding.QualityArguments(1500, 480, "0,4", pictureOnCPU)
		if strings.Contains(after(plain, "-vf"), "bwdif") {
			t.Errorf("%s: a progressive picture is deinterlaced: %q", encoder, plain)
		}
	}
}

// nvencOnCard is NVENC decoding and scaling on its card, its kernels in a cache.
var nvencOnCard = encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: "/cache/cuda-kernels"}

// A chunk's quality on NVENC whose trial on the card passed, decoded on the GPU, is decoded by NVDEC
// with each picture left on the card, scaled there by scale_cuda to the same -2 width in 8-bit NV12,
// and handed to the encoder there, with no pixel format; its rates and keyframes are the same as
// decoded on the CPU, which is as before (D663 §3).
func TestQualityArguments_OnNVENCOnItsCardDecodedOnTheGPUScaleOnTheCard(t *testing.T) {
	t.Parallel()
	onGPU := nvencOnCard.QualityArguments(1500, 480, "0,1.5,4", pictureOnGPU)
	onCPU := nvencOnCard.QualityArguments(1500, 480, "0,1.5,4", pictureOnCPU)
	if got := after(onGPU, "-vf"); got != "setpts=PTS-STARTPTS,scale_cuda=w=-2:h=480:format=nv12" {
		t.Errorf("NVENC decoded on its card is filtered %q; want its times from its first picture, then "+
			"scaled on the card to NV12", got)
	}
	if slices.Contains(onGPU, "-pix_fmt") || after(onGPU, "-c:v") != "h264_nvenc" ||
		after(onGPU, "-preset") != "p4" || after(onGPU, "-forced-idr") != "1" {
		t.Errorf("NVENC decoded on its card: %q; want h264_nvenc p4 with IDR keyframes and no pixel format", onGPU)
	}
	for _, flag := range []string{"-b:v", "-maxrate", "-bufsize", "-g", "-force_key_frames", "-profile:v"} {
		if after(onGPU, flag) != after(onCPU, flag) {
			t.Errorf("NVENC decoded on its card has %s %q, on the CPU %q; want the same", flag,
				after(onGPU, flag), after(onCPU, flag))
		}
	}
	plain := encode.Encoding{Encoder: encode.EncoderNVENC}.QualityArguments(1500, 480, "0,1.5,4", pictureOnCPU)
	if !slices.Equal(onCPU, plain) || after(onCPU, "-pix_fmt") != "yuv420p" {
		t.Errorf("NVENC decoded on the CPU is %q; want it as before, %q", onCPU, plain)
	}
	if got := nvencOnCard.DecodeArguments(encode.DecodedOnGPU); !slices.Equal(got, []string{
		"-hwaccel", "cuda", "-hwaccel_output_format", "cuda",
	}) {
		t.Errorf("NVENC's decode on its card has input options %q; want CUDA's, kept on the card", got)
	}
	if got := nvencOnCard.DecodeArguments(encode.DecodedOnCPU); got != nil {
		t.Errorf("NVENC decoding on the CPU has input options %q; want none", got)
	}
	interlaced := encode.Picture{Decoding: encode.DecodedOnGPU, IsInterlaced: true}
	if got := after(nvencOnCard.QualityArguments(1500, 480, "0,4", interlaced), "-vf"); got !=
		"bwdif=mode=send_frame:parity=auto:deint=all,setpts=PTS-STARTPTS,scale=-2:480" {
		t.Errorf("an interlaced picture on NVENC on its card is filtered %q; want it woven and scaled on the "+
			"CPU (D645)", got)
	}
}

// NVENC whose trial on its card passed decodes there what FFmpeg has an NVDEC decoder for, and
// nothing else; NVENC without a kernel cache decodes everything on the CPU (D663 §3).
func TestDecodesOnGPU_NVENCOnItsCardDecodesWhatNVDECDecodes(t *testing.T) {
	t.Parallel()
	for _, codec := range []string{
		"av1", "h264", "hevc", "mjpeg", "mpeg1video", "mpeg2video", "mpeg4", "vc1", "vp8", "vp9", "wmv3",
	} {
		if !nvencOnCard.DecodesOnGPU(codec) {
			t.Errorf("NVENC on its card decodes %s on the CPU; want the card", codec)
		}
		if (encode.Encoding{Encoder: encode.EncoderNVENC}).DecodesOnGPU(codec) {
			t.Errorf("NVENC without a kernel cache decodes %s on the card; want the CPU", codec)
		}
	}
	for _, codec := range []string{"rv40", "prores", "theora", ""} {
		if nvencOnCard.DecodesOnGPU(codec) {
			t.Errorf("NVENC on its card decodes %q there; FFmpeg has no NVDEC decoder for it", codec)
		}
	}
	if (encode.Encoding{Encoder: encode.EncoderX264, KernelCache: "/cache"}).DecodesOnGPU("hevc") {
		t.Errorf("x264 decodes on the GPU; want the CPU")
	}
}

// NVENC is tried first scaled on its card, uploaded there, with the node's kernel cache granted, and
// chosen so when that works; where scale_cuda fails it is tried with the picture on the CPU, chosen
// so, and the failure kept for the log; with no cache it is not tried on its card (D663 §3).
func TestChooseEncoder_NVENCIsTriedOnItsCardWithItsKernelCacheFirst(t *testing.T) {
	t.Parallel()
	const cache = "/cache/cuda-kernels"
	works := map[string]bool{"h264_nvenc": true}
	card := &fakeTrialRunner{worksByEncoder: works}
	choice := encode.ChooseEncoder(t.Context(), card, nil, "", cache, unmeasured)
	if choice.Chosen != (encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: cache}) ||
		choice.Trials[0].OnCardFailure != "" {
		t.Errorf("with NVENC working on its card: %+v; want it chosen with its kernel cache", choice)
	}
	if card.accesses[0].KernelCache != cache || !card.accesses[0].UsesGPU ||
		!strings.Contains(after(card.runs[0], "-vf"), "hwupload_cuda,setpts=PTS-STARTPTS,scale_cuda=") {
		t.Errorf("NVENC's first trial ran %q with %+v; want the picture uploaded and scaled on the card, "+
			"its kernel cache granted", card.runs[0], card.accesses[0])
	}
	noCUDA := &fakeTrialRunner{worksByEncoder: works, isCUDAScaleFailing: true}
	fallen := encode.ChooseEncoder(t.Context(), noCUDA, nil, "", cache, unmeasured)
	if fallen.Chosen != (encode.Encoding{Encoder: encode.EncoderNVENC}) || fallen.Trials[0].Failure != "" ||
		!strings.Contains(fallen.Trials[0].OnCardFailure, "libcuda") {
		t.Errorf("with scale_cuda failing: %+v; want NVENC on the CPU, the card's failure kept", fallen)
	}
	if noCUDA.accesses[1].KernelCache != "" || slices.Contains(noCUDA.runs[1], "hwupload_cuda") {
		t.Errorf("NVENC's second trial ran %q with %+v; want it plain", noCUDA.runs[1], noCUDA.accesses[1])
	}
	uncached := &fakeTrialRunner{worksByEncoder: works}
	plain := encode.ChooseEncoder(t.Context(), uncached, nil, "", "", unmeasured)
	if plain.Chosen != (encode.Encoding{Encoder: encode.EncoderNVENC}) ||
		strings.Contains(strings.Join(uncached.runs[0], " "), "cuda") {
		t.Errorf("with no kernel cache: %+v, first trial %q; want NVENC tried and chosen plain", plain,
			uncached.runs[0])
	}
}

// errSessionRefused is FFmpeg failing as an RTX 3090 on driver 580.196 does when its eight encode
// sessions are all open (D663).
var errSessionRefused = &execx.RunError{
	Tool: execx.FFmpeg, ExitStatus: 234, Err: errors.New("exit status 234"),
	StderrTail: "[h264_nvenc @ 0x5] OpenEncodeSessionEx failed: incompatible client key (21): (no details)\n" +
		"[vost#0:0/h264_nvenc @ 0x6] Error while opening encoder - maybe incorrect parameters",
}

// A card whose encode sessions are all open at the node's start is busy, not broken: NVENC is taken as
// working, decoding on the CPU, its trial saying the refusal and no failure, and chosen over x264, so a
// later run finds the card's sessions free (D663).
func TestChooseEncoder_ACardRefusingNVENCsTrialASessionIsBusyNotBroken(t *testing.T) {
	t.Parallel()
	full := &fakeTrialRunner{worksByEncoder: map[string]bool{"h264_nvenc": true}, isCardFull: true}
	choice := encode.ChooseEncoder(t.Context(), full, nil, "", "/cache/cuda-kernels", unmeasured)
	wantUsable := []encode.Encoder{encode.EncoderNVENC, encode.EncoderX264}
	if choice.Chosen != (encode.Encoding{Encoder: encode.EncoderNVENC}) || choice.Trials[0].Failure != "" ||
		!choice.Trials[0].IsSessionRefused || !slices.Equal(choice.Usable(), wantUsable) {
		t.Errorf("with the card's sessions all open: %+v; want NVENC chosen, decoding on the CPU, its trial "+
			"refused a session and not failed", choice)
	}
	if len(full.runs) < 2 || after(full.runs[1], "-c:v") != "h264_nvenc" {
		t.Errorf("NVENC was tried %q; want on its card, then with the picture on the CPU", full.runs)
	}
	broken := encode.ChooseEncoder(t.Context(), &fakeTrialRunner{worksByEncoder: map[string]bool{}}, nil, "",
		"/cache/cuda-kernels", unmeasured)
	if broken.Chosen.Encoder != encode.EncoderX264 || broken.Trials[0].IsSessionRefused ||
		broken.Trials[0].Failure == "" {
		t.Errorf("with NVENC failing otherwise: %+v; want it failed, and x264 chosen", broken)
	}
}

// A run's copy of the kernel cache is a new folder inside the run's own, holding the cache's files,
// written to without touching the node's; an encoding without a cache copies nothing (D663 §3).
func TestKernelCacheCopy_IsTheRunsOwnWritableCopy(t *testing.T) {
	t.Parallel()
	master := t.TempDir()
	if err := os.MkdirAll(filepath.Join(master, "ComputeCache", "a"), 0o750); err != nil {
		t.Fatal(err)
	}
	kernel := filepath.Join("ComputeCache", "a", "kernel")
	if err := os.WriteFile(filepath.Join(master, kernel), []byte("compiled"), 0o600); err != nil {
		t.Fatal(err)
	}
	run := t.TempDir()
	copied, err := encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: master}.KernelCacheCopy(run)
	if err != nil || filepath.Dir(copied) != run {
		t.Fatalf("copied to %q, %v; want a folder inside the run's", copied, err)
	}
	if got, err := os.ReadFile(filepath.Join(copied, kernel)); err != nil || string(got) != "compiled" {
		t.Errorf("the copy holds %q, %v; want the cache's kernel", got, err)
	}
	if err := os.WriteFile(filepath.Join(copied, kernel), []byte("spoilt"), 0o600); err != nil {
		t.Errorf("the run cannot write its copy: %v", err)
	}
	if got, err := os.ReadFile(filepath.Join(master, kernel)); err != nil || string(got) != "compiled" {
		t.Errorf("the node's cache holds %q, %v after a run wrote its copy; want it untouched", got, err)
	}
	for _, encoding := range []encode.Encoding{{Encoder: encode.EncoderNVENC}, {Encoder: encode.EncoderVAAPI}} {
		if copied, err := encoding.KernelCacheCopy(run); copied != "" || err != nil {
			t.Errorf("%+v copied %q, %v; want nothing", encoding, copied, err)
		}
	}
}

// A card's refusal of an encode session is known by what FFmpeg's NVENC prints, in either driver's
// words, and nothing else is: an RTX 3090 on driver 580.196 opens eight sessions and refuses the
// ninth so (D663).
func TestIsSessionRefused_IsNVENCsOpenEncodeSessionExFailing(t *testing.T) {
	t.Parallel()
	refusal := func(stderr string) error {
		return &execx.RunError{
			Tool: execx.FFmpeg, ExitStatus: 234, Err: errors.New("exit status 234"), StderrTail: stderr,
		}
	}
	for _, words := range []string{
		"[h264_nvenc @ 0x5] OpenEncodeSessionEx failed: incompatible client key (21): (no details)\n" +
			"[vost#0:0/h264_nvenc @ 0x6] Error while opening encoder - maybe incorrect parameters",
		"[h264_nvenc @ 0x5] OpenEncodeSessionEx failed: out of memory (10): (no details)",
	} {
		if !encode.IsSessionRefused(fmt.Errorf("make chunks of 7/x: %w", refusal(words))) {
			t.Errorf("%q is not a refused session; want one", words)
		}
	}
	for _, err := range []error{
		refusal("[hevc @ 0x5] No support for codec hevc profile 2."),
		refusal("Error while opening encoder - maybe incorrect parameters such as bit_rate"),
		errors.New("OpenEncodeSessionEx failed"),
		nil,
	} {
		if encode.IsSessionRefused(err) {
			t.Errorf("%v is a refused session; want only FFmpeg's NVENC saying so", err)
		}
	}
}
