// SPDX-License-Identifier: AGPL-3.0-or-later

package encode_test

import (
	"context"
	"errors"
	"io"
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
	accesses       []confine.Access
	runs           [][]string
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
	if machine.worksByEncoder[tried] {
		return nil
	}
	return errors.New("no such device")
}

func TestChooseEncoder_TakesTheFirstHardwareEncoderThatWorksConfinedOrX264(t *testing.T) {
	t.Parallel()
	nvidia := &fakeTrialRunner{worksByEncoder: map[string]bool{"h264_nvenc": true}}
	choice := encode.ChooseEncoder(t.Context(), nvidia, nil, "")
	wantUsable := []encode.Encoder{encode.EncoderNVENC, encode.EncoderX264}
	if choice.Chosen.Encoder != encode.EncoderNVENC || !slices.Equal(choice.Usable(), wantUsable) {
		t.Errorf("with NVENC only: %+v; want NVENC, and x264 usable too", choice)
	}
	for _, access := range nvidia.accesses {
		if !access.UsesGPU {
			t.Errorf("a trial ran without the GPU granted: %+v; it would fail confined, as a real encode would", access)
		}
	}
	none := encode.ChooseEncoder(t.Context(), &fakeTrialRunner{worksByEncoder: map[string]bool{}}, nil, "")
	if none.Chosen.Encoder != encode.EncoderX264 || !slices.Equal(none.Usable(), []encode.Encoder{encode.EncoderX264}) {
		t.Errorf("with no GPU: %+v; want x264 (cut-a §6)", none)
	}
	both := &fakeTrialRunner{worksByEncoder: map[string]bool{"h264_qsv": true, "h264_nvenc": true}}
	if chosen := encode.ChooseEncoder(t.Context(), both, nil, "").Chosen.Encoder; chosen != encode.EncoderNVENC {
		t.Errorf("with Quick Sync and NVENC: %s, want NVENC first (D663 §1)", chosen)
	}
	// An Intel chip new enough for Quick Sync: VAAPI, which alone decodes and scales on the chip.
	intel := &fakeTrialRunner{worksByEncoder: map[string]bool{"h264_qsv": true, "h264_vaapi": true}}
	choice = encode.ChooseEncoder(t.Context(), intel, nil, "")
	wantUsable = []encode.Encoder{encode.EncoderVAAPI, encode.EncoderQuickSync, encode.EncoderX264}
	if choice.Chosen.Encoder != encode.EncoderVAAPI || !slices.Equal(choice.Usable(), wantUsable) {
		t.Errorf("with Quick Sync and VAAPI: %+v; want VAAPI chosen, Quick Sync usable after it (D663 §1)", choice)
	}
}

func TestChooseEncoder_EachTrialSaysWhyItFailedInFFmpegsWords(t *testing.T) {
	t.Parallel()
	nvidia := &fakeTrialRunner{worksByEncoder: map[string]bool{"h264_nvenc": true}}
	choice := encode.ChooseEncoder(t.Context(), nvidia, nil, "")
	if len(choice.Trials) != 3 {
		t.Fatalf("trials %+v; want NVENC's, VAAPI's and Quick Sync's (D225 §3, D663 §1)", choice.Trials)
	}
	nvenc, vaapi, quickSync := choice.Trials[0], choice.Trials[1], choice.Trials[2]
	if quickSync.Encoder != encode.EncoderQuickSync || !strings.Contains(quickSync.Failure, "no such device") {
		t.Errorf("Quick Sync's trial is %+v; want its failure in the words the run gave", quickSync)
	}
	if nvenc.Encoder != encode.EncoderNVENC || nvenc.Failure != "" {
		t.Errorf("NVENC's trial is %+v; want it worked", nvenc)
	}
	if vaapi.Encoder != encode.EncoderVAAPI || !strings.Contains(vaapi.Failure, "no such device") {
		t.Errorf("VAAPI's trial is %+v; want its failure in the words the run gave", vaapi)
	}
}

// A node with only an AMD card encodes on it through VAAPI, which comes after NVENC and before
// Quick Sync and x264 (D332, D663 §1).
func TestChooseEncoder_AnAMDCardEncodesThroughVAAPIAfterNVENC(t *testing.T) {
	t.Parallel()
	amd := &fakeTrialRunner{worksByEncoder: map[string]bool{"h264_vaapi": true}}
	choice := encode.ChooseEncoder(t.Context(), amd, nil, "")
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
	chosen := encode.ChooseEncoder(t.Context(), nvidiaAndAMD, nil, "").Chosen.Encoder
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
	if got := encode.EncoderVAAPI.DecodeArguments(encode.DecodedOnGPU); !slices.Equal(got, []string{
		"-hwaccel", "vaapi", "-hwaccel_device", "va", "-hwaccel_output_format", "vaapi",
	}) {
		t.Errorf("a VAAPI decode's input options are %q; want VAAPI on the run's device, kept on the card", got)
	}
	for _, encoder := range []encode.Encoder{
		encode.EncoderX264, encode.EncoderQuickSync, encode.EncoderNVENC, encode.EncoderVAAPI,
	} {
		if got := encoder.DecodeArguments(encode.DecodedOnCPU); got != nil {
			t.Errorf("%s decoding on the CPU has input options %q; want none", encoder, got)
		}
	}
	for _, encoder := range []encode.Encoder{encode.EncoderX264, encode.EncoderQuickSync, encode.EncoderNVENC} {
		if got := encoder.DecodeArguments(encode.DecodedOnGPU); got != nil {
			t.Errorf("%s has GPU decode options %q; want none, as only VAAPI decodes on the GPU", encoder, got)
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
// can start only on one (Quick Sync's lacked it, 2026-10-23).
func TestQualityArguments_ForcedKeyframesAreIDRsOnQuickSyncAndNVENC(t *testing.T) {
	t.Parallel()
	quickSync := encode.Encoding{Encoder: encode.EncoderQuickSync}
	if got := after(quickSync.QualityArguments(1500, 480, "0,4", pictureOnCPU), "-forced_idr"); got != "1" {
		t.Errorf("Quick Sync's -forced_idr is %q, want 1", got)
	}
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

// A node with several cards tries VAAPI on each in turn, after NVENC and before Quick Sync, and
// encodes on the first whose trial works (D599 §1, D663 §1); each card's trial is on the page.
func TestChooseEncoder_TriesVAAPIOnEachCardAndTakesTheFirstThatWorks(t *testing.T) {
	t.Parallel()
	cards := []string{"/dev/dri/renderD128", "/dev/dri/renderD129", "/dev/dri/renderD130"}
	machine := &fakeTrialRunner{worksByEncoder: map[string]bool{
		"h264_vaapi@/dev/dri/renderD129": true, "h264_vaapi@/dev/dri/renderD130": true,
	}}
	choice := encode.ChooseEncoder(t.Context(), machine, cards, "")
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
		"h264_vaapi@/dev/dri/renderD129", "h264_vaapi@/dev/dri/renderD130", "h264_qsv@",
	}
	if !slices.Equal(tried, wantTried) {
		t.Errorf("tried %q; want NVENC, VAAPI on each card in turn, then Quick Sync", tried)
	}
	if failure := choice.Trials[1].Failure; !strings.Contains(failure, "/dev/dri/renderD128") {
		t.Errorf("the first card's failure is %q; want it to name the card", failure)
	}
	if usable := choice.Usable(); !slices.Equal(usable, []encode.Encoder{encode.EncoderVAAPI, encode.EncoderX264}) {
		t.Errorf("usable %q; want VAAPI once, and x264", usable)
	}
}

// A card an admin names is the only hardware a node encodes on: VAAPI on it when its trial works,
// else software, never another card nor Quick Sync or NVENC (D599 §2). One the node did not find is
// tried, and fails.
func TestChooseEncoder_ANamedCardIsUsedOrTheNodeEncodesInSoftware(t *testing.T) {
	t.Parallel()
	cards := []string{"/dev/dri/renderD128", "/dev/dri/renderD129"}
	everything := map[string]bool{
		"h264_qsv": true, "h264_nvenc": true, "h264_vaapi@/dev/dri/renderD128": true,
		"h264_vaapi@/dev/dri/renderD129": true,
	}
	named := encode.ChooseEncoder(t.Context(), &fakeTrialRunner{worksByEncoder: everything}, cards,
		"/dev/dri/renderD129")
	if want := (encode.Encoding{Encoder: encode.EncoderVAAPI, Card: "/dev/dri/renderD129"}); named.Chosen != want ||
		named.Named != "/dev/dri/renderD129" {
		t.Errorf("with the second card named and working: %+v; want VAAPI on it", named)
	}
	failing := map[string]bool{"h264_qsv": true, "h264_nvenc": true, "h264_vaapi@/dev/dri/renderD128": true}
	failed := encode.ChooseEncoder(t.Context(), &fakeTrialRunner{worksByEncoder: failing}, cards,
		"/dev/dri/renderD129")
	if failed.Chosen != encode.Software() {
		t.Errorf("with the named card failing: chose %+v; want software, not another (D599 §2)", failed.Chosen)
	}
	if len(failed.Trials) != 4 {
		t.Errorf("trials %+v; want every one still run, for the page", failed.Trials)
	}
	gone := encode.ChooseEncoder(t.Context(), &fakeTrialRunner{worksByEncoder: everything}, cards,
		"/dev/dri/renderD131")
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
		encode.EncoderX264:      "bwdif=mode=send_frame:parity=auto:deint=all,setpts=PTS-STARTPTS,scale=-2:480",
		encode.EncoderQuickSync: "bwdif=mode=send_frame:parity=auto:deint=all,setpts=PTS-STARTPTS,scale=-2:480",
		encode.EncoderNVENC:     "bwdif=mode=send_frame:parity=auto:deint=all,setpts=PTS-STARTPTS,scale=-2:480",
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
