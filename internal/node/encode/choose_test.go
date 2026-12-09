// SPDX-License-Identifier: AGPL-3.0-or-later

package encode_test

import (
	"context"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/encode"
)

// unmeasured is a measure that measures nothing, for a test of what the trials alone choose.
func unmeasured(context.Context, encode.Encoding, encode.FilmKind) encode.KindMeasure {
	return encode.KindMeasure{Failure: "not measured in this test"}
}

// kindsMeasured are one candidate's measures by codec: "h264" for H.264 8-bit, "hevc" for HEVC 10-bit.
type kindsMeasured map[string]encode.KindMeasure

// onCard is a kind measured at speed, decoded on the card.
func onCard(speed int) encode.KindMeasure {
	return encode.KindMeasure{SpeedPercent: speed, Decoding: encode.DecodedOnGPU}
}

// onCPU is a kind measured at speed, the card's decode having failed over to the CPU's.
func onCPU(speed int) encode.KindMeasure {
	return encode.KindMeasure{SpeedPercent: speed, Decoding: encode.DecodedOnCPU}
}

// bothOnCard is a candidate that decodes both kinds on its card, each at speed.
func bothOnCard(speed int) kindsMeasured {
	return kindsMeasured{"h264": onCard(speed), "hevc": onCard(speed)}
}

// fakeMeasure is each encoding's measure on each kind, by "<encoder>@<card>" then codec, failing for
// one it does not name, recording each measured as "<encoder>@<card>/<codec>-<bit depth>" and
// whether its context had a deadline.
type fakeMeasure struct {
	measures map[string]kindsMeasured

	mutex    sync.Mutex
	measured []string
	// unbounded counts the measures whose context had no deadline.
	unbounded int
}

func (fake *fakeMeasure) measure(ctx context.Context, encoding encode.Encoding, kind encode.FilmKind,
) encode.KindMeasure {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	name := string(encoding.Encoder) + "@" + encoding.Card
	fake.measured = append(fake.measured, name+"/"+kind.Codec+"-"+strconv.Itoa(kind.BitDepth))
	if _, hasDeadline := ctx.Deadline(); !hasDeadline {
		fake.unbounded++
	}
	if measure, isKnown := fake.measures[name][kind.Codec]; isKnown {
		return measure
	}
	return encode.KindMeasure{Failure: "the run failed"}
}

// measuredNames are the candidates fake measured, each once, in order.
func (fake *fakeMeasure) measuredNames() []string {
	var names []string
	for _, measured := range fake.measured {
		name, _, _ := strings.Cut(measured, "/")
		if !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	return names
}

const (
	nvencName  = "h264_nvenc@"
	card128    = "/dev/dri/renderD128"
	card129    = "/dev/dri/renderD129"
	vaapi128   = "h264_vaapi@" + card128
	vaapi129   = "h264_vaapi@" + card129
	quickSync  = "h264_qsv@"
	x264Name   = "libx264@"
	nvencTried = "h264_nvenc"
	qsvTried   = "h264_qsv"
)

// Where two GPU candidates work, each is measured at the whole pipeline on H.264 8-bit and HEVC
// 10-bit, each kind within a bound, and, both decoding both on their cards, the faster is chosen
// though it comes later in the order, each kind's measure kept on its trial for the log (D663 §4).
func TestChooseEncoder_TwoWorkingGPUsAreMeasuredAndTheFasterChosen(t *testing.T) {
	t.Parallel()
	machine := &fakeTrialRunner{worksByEncoder: map[string]bool{nvencTried: true, vaapi128: true}}
	fake := &fakeMeasure{measures: map[string]kindsMeasured{nvencName: bothOnCard(400), vaapi128: bothOnCard(900)}}
	choice := encode.ChooseEncoder(t.Context(), machine, []string{card128}, "", "", fake.measure)
	if want := (encode.Encoding{Encoder: encode.EncoderVAAPI, Card: card128}); choice.Chosen != want ||
		!choice.IsMeasured {
		t.Errorf("with NVENC at 400%% and VAAPI at 900%%: %+v; want VAAPI, measured", choice)
	}
	wantMeasured := []string{nvencName + "/h264-8", nvencName + "/hevc-10", vaapi128 + "/h264-8", vaapi128 + "/hevc-10"}
	if !slices.Equal(fake.measured, wantMeasured) || fake.unbounded != 0 {
		t.Errorf("measured %q, %d unbounded; want NVENC and VAAPI each on both kinds, each within a bound",
			fake.measured, fake.unbounded)
	}
	wantHEVC := encode.KindMeasure{
		FilmKind: encode.FilmKind{Codec: "hevc", BitDepth: 10}, SpeedPercent: 900, Decoding: encode.DecodedOnGPU,
	}
	if len(choice.Trials[0].Measures) != 2 || len(choice.Trials[1].Measures) != 2 ||
		choice.Trials[1].Measures[1] != wantHEVC {
		t.Errorf("trials %+v; want each kind's measure kept on its trial", choice.Trials)
	}
	cards := &fakeTrialRunner{worksByEncoder: map[string]bool{vaapi128: true, vaapi129: true}}
	twoCards := &fakeMeasure{measures: map[string]kindsMeasured{vaapi128: bothOnCard(300), vaapi129: bothOnCard(700)}}
	if chosen := encode.ChooseEncoder(t.Context(), cards, []string{card128, card129}, "", "",
		twoCards.measure).Chosen; chosen.Card != card129 {
		t.Errorf("with the second card the faster: chose %+v; want the second", chosen)
	}
}

// A card that decodes both kinds on itself beats one that decodes only H.264 there, however fast that
// one is: the owner's old PC's Haswell graphics, first, made H.264 to 1080p at 8000k in 1.65 s of a
// 12 s clip and cannot decode HEVC; its AMD card made H.264 in 1.82 s and HEVC 10-bit in 1.83 s
// (2026-12-09). The Haswell's HEVC on the processors is set here faster than the card's, to show the
// card's decode still wins (the owner, 2026-12-09: "Leave the CPU free for other stuff", D663 §4).
func TestChooseEncoder_ACardDecodingBothKindsBeatsAFasterOneDecodingOne(t *testing.T) {
	t.Parallel()
	machine := &fakeTrialRunner{worksByEncoder: map[string]bool{vaapi128: true, vaapi129: true}}
	fake := &fakeMeasure{measures: map[string]kindsMeasured{
		vaapi128: {"h264": onCard(727), "hevc": onCPU(900)},
		vaapi129: {"h264": onCard(659), "hevc": onCard(656)},
	}}
	choice := encode.ChooseEncoder(t.Context(), machine, []string{card128, card129}, "", "", fake.measure)
	if choice.Chosen.Card != card129 {
		t.Errorf("with the first card decoding HEVC on the CPU: chose %+v; want the second, decoding both",
			choice.Chosen)
	}
}

// Among candidates decoding as many kinds on their cards, the one whose slowest kind is the faster
// wins, though the other is faster at H.264 and first in the order: a node is as good as its worst
// usual film (D663 §4).
func TestChooseEncoder_AmongEqualCardDecodesTheFasterSlowestKindWins(t *testing.T) {
	t.Parallel()
	machine := &fakeTrialRunner{worksByEncoder: map[string]bool{nvencTried: true, vaapi128: true}}
	fake := &fakeMeasure{measures: map[string]kindsMeasured{
		nvencName: {"h264": onCard(1000), "hevc": onCard(300)},
		vaapi128:  bothOnCard(500),
	}}
	choice := encode.ChooseEncoder(t.Context(), machine, []string{card128}, "", "", fake.measure)
	if choice.Chosen.Encoder != encode.EncoderVAAPI {
		t.Errorf("with NVENC at 1000%% and 300%%, VAAPI at 500%% and 500%%: chose %+v; want VAAPI", choice.Chosen)
	}
	cpuBoth := &fakeMeasure{measures: map[string]kindsMeasured{
		nvencName: {"h264": onCPU(200), "hevc": onCPU(200)},
		vaapi128:  {"h264": onCPU(400), "hevc": onCPU(300)},
	}}
	chosen := encode.ChooseEncoder(t.Context(), machine, []string{card128}, "", "", cpuBoth.measure).Chosen
	if chosen.Encoder != encode.EncoderVAAPI {
		t.Errorf("with neither decoding on its card: chose %+v; want the faster at its slowest, VAAPI", chosen)
	}
}

// Where this FFmpeg cannot make the HEVC clip (no libx265), the kind is not tried, and every
// candidate is ranked on H.264 alone, as though HEVC had never been asked (D663 §4).
func TestChooseEncoder_WithoutTheHEVCClipEveryCandidateIsRankedOnH264Alone(t *testing.T) {
	t.Parallel()
	notTried := encode.KindMeasure{NotTried: "this FFmpeg has no libx265 encoder to make the clip with"}
	machine := &fakeTrialRunner{worksByEncoder: map[string]bool{nvencTried: true, vaapi128: true}}
	fake := &fakeMeasure{measures: map[string]kindsMeasured{
		nvencName: {"h264": onCard(300), "hevc": notTried},
		vaapi128:  {"h264": onCard(600), "hevc": notTried},
	}}
	choice := encode.ChooseEncoder(t.Context(), machine, []string{card128}, "", "", fake.measure)
	if choice.Chosen.Encoder != encode.EncoderVAAPI {
		t.Errorf("with HEVC not tried, NVENC's H.264 at 300%% and VAAPI's at 600%%: chose %+v; want VAAPI",
			choice.Chosen)
	}
	if hevc := choice.Trials[1].Measures[1]; hevc.NotTried == "" || hevc.Failure != "" {
		t.Errorf("VAAPI's HEVC measure is %+v; want it not tried, not failed", hevc)
	}
}

// A node with one GPU candidate that works chooses it and measures nothing, so its start is no slower
// than before (D663 §4).
func TestChooseEncoder_OneWorkingGPUIsChosenUnmeasured(t *testing.T) {
	t.Parallel()
	for _, works := range []map[string]bool{
		{nvencTried: true}, {vaapi128: true}, {vaapi128: true, qsvTried: true},
	} {
		fake := &fakeMeasure{}
		choice := encode.ChooseEncoder(t.Context(), &fakeTrialRunner{worksByEncoder: works}, []string{card128}, "", "",
			fake.measure)
		if len(fake.measured) != 0 || choice.IsMeasured || choice.Chosen.Encoder == encode.EncoderX264 {
			t.Errorf("with %v working: chose %+v, measuring %q; want it chosen, nothing measured", works,
				choice.Chosen, fake.measured)
		}
	}
}

// Quick Sync is never measured, nor chosen while VAAPI works, however fast it would measure: on a chip
// it works on, VAAPI does too, and alone decodes and scales there (D663 §1, §2).
func TestChooseEncoder_QuickSyncNeverBeatsAWorkingVAAPI(t *testing.T) {
	t.Parallel()
	machine := &fakeTrialRunner{worksByEncoder: map[string]bool{nvencTried: true, vaapi128: true, qsvTried: true}}
	fake := &fakeMeasure{measures: map[string]kindsMeasured{
		nvencName: bothOnCard(200), vaapi128: bothOnCard(300), quickSync: bothOnCard(5000),
	}}
	choice := encode.ChooseEncoder(t.Context(), machine, []string{card128}, "", "", fake.measure)
	if choice.Chosen.Encoder != encode.EncoderVAAPI || slices.Contains(fake.measuredNames(), quickSync) {
		t.Errorf("chose %+v, measuring %q; want VAAPI, Quick Sync unmeasured", choice.Chosen, fake.measured)
	}
}

// x264 is never measured, nor chosen while a GPU works, however slow the GPUs measure or where every
// measure fails (the owner, 2026-12-09: "if we have a working GPU just use it").
func TestChooseEncoder_X264IsNeverChosenWhileAGPUWorks(t *testing.T) {
	t.Parallel()
	works := map[string]bool{nvencTried: true, vaapi128: true}
	for _, measures := range []map[string]kindsMeasured{{nvencName: bothOnCard(1), vaapi128: bothOnCard(2)}, {}} {
		fake := &fakeMeasure{measures: measures}
		choice := encode.ChooseEncoder(t.Context(), &fakeTrialRunner{worksByEncoder: works}, []string{card128}, "", "",
			fake.measure)
		if !choice.Chosen.UsesGPU() || slices.Contains(fake.measuredNames(), x264Name) {
			t.Errorf("with GPUs measured %v: chose %+v, measuring %q; want a GPU, x264 unmeasured", measures,
				choice.Chosen, fake.measured)
		}
	}
}

// A card an admin named is the admin's choice: nothing is measured against it (D599 §2, D663 §4).
func TestChooseEncoder_ANamedCardIsNotMeasuredAgainst(t *testing.T) {
	t.Parallel()
	machine := &fakeTrialRunner{worksByEncoder: map[string]bool{nvencTried: true, vaapi128: true, vaapi129: true}}
	fake := &fakeMeasure{measures: map[string]kindsMeasured{
		nvencName: bothOnCard(5000), vaapi128: bothOnCard(4000), vaapi129: bothOnCard(10),
	}}
	choice := encode.ChooseEncoder(t.Context(), machine, []string{card128, card129}, card129, "", fake.measure)
	if want := (encode.Encoding{Encoder: encode.EncoderVAAPI, Card: card129}); choice.Chosen != want ||
		len(fake.measured) != 0 || choice.IsMeasured {
		t.Errorf("with the slowest card named: chose %+v, measuring %q; want the named card, nothing measured",
			choice.Chosen, fake.measured)
	}
}

// On a tie, or where every measure failed, the order decides; a candidate whose measure failed loses
// to one whose measure did not, its failed kinds decoded nowhere at no speed, and says why (D663 §4).
func TestChooseEncoder_ATieOrEveryMeasureFailingKeepsTheOrder(t *testing.T) {
	t.Parallel()
	works := map[string]bool{nvencTried: true, vaapi128: true}
	for _, test := range []struct {
		measures map[string]kindsMeasured
		want     encode.Encoder
	}{
		{
			measures: map[string]kindsMeasured{nvencName: bothOnCard(600), vaapi128: bothOnCard(600)},
			want:     encode.EncoderNVENC,
		},
		{measures: map[string]kindsMeasured{}, want: encode.EncoderNVENC},
		{measures: map[string]kindsMeasured{vaapi128: bothOnCard(50)}, want: encode.EncoderVAAPI},
		{
			measures: map[string]kindsMeasured{nvencName: {"h264": onCard(900)}, vaapi128: {"h264": onCPU(50)}},
			want:     encode.EncoderNVENC,
		},
	} {
		fake := &fakeMeasure{measures: test.measures}
		choice := encode.ChooseEncoder(t.Context(), &fakeTrialRunner{worksByEncoder: works}, []string{card128}, "", "",
			fake.measure)
		if choice.Chosen.Encoder != test.want || !choice.IsMeasured {
			t.Errorf("measured %v: chose %+v; want %s", test.measures, choice.Chosen, test.want)
		}
		if _, isNVENCMeasured := test.measures[nvencName]; !isNVENCMeasured {
			failed := choice.Trials[0].Measures[0]
			isWhy := strings.Contains(failed.Failure, "the run failed")
			if !isWhy || failed.SpeedPercent != 0 || failed.Decoding != "" {
				t.Errorf("NVENC's failed measure is %+v; want why it failed, decoded nowhere", failed)
			}
		}
	}
}
