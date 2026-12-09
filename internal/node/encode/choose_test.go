// SPDX-License-Identifier: AGPL-3.0-or-later

package encode_test

import (
	"context"
	"errors"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/encode"
)

// unmeasured is a measure that measures nothing, for a test of what the trials alone choose.
func unmeasured(context.Context, encode.Encoding) (int, error) {
	return 0, errors.New("not measured in this test")
}

// fakeMeasure is each encoding's speed at the whole pipeline, by "<encoder>@<card>", failing for one
// it does not name, recording each encoding measured and whether its context had a deadline.
type fakeMeasure struct {
	speeds map[string]int

	mutex    sync.Mutex
	measured []string
	// unbounded counts the measures whose context had no deadline.
	unbounded int
}

func (fake *fakeMeasure) measure(ctx context.Context, encoding encode.Encoding) (int, error) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	name := string(encoding.Encoder) + "@" + encoding.Card
	fake.measured = append(fake.measured, name)
	if _, hasDeadline := ctx.Deadline(); !hasDeadline {
		fake.unbounded++
	}
	if speed, isKnown := fake.speeds[name]; isKnown {
		return speed, nil
	}
	return 0, errors.New("the run failed")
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

// Where two GPU candidates work, each is measured at the whole pipeline, within a bound, and the
// faster is chosen though it comes later in the order, each speed kept on its trial for the log
// (D663 §4).
func TestChooseEncoder_TwoWorkingGPUsAreMeasuredAndTheFasterChosen(t *testing.T) {
	t.Parallel()
	machine := &fakeTrialRunner{worksByEncoder: map[string]bool{nvencTried: true, vaapi128: true}}
	fake := &fakeMeasure{speeds: map[string]int{nvencName: 400, vaapi128: 900}}
	choice := encode.ChooseEncoder(t.Context(), machine, []string{card128}, "", "", fake.measure)
	if want := (encode.Encoding{Encoder: encode.EncoderVAAPI, Card: card128}); choice.Chosen != want ||
		!choice.IsMeasured {
		t.Errorf("with NVENC at 400%% and VAAPI at 900%%: %+v; want VAAPI, measured", choice)
	}
	if !slices.Equal(fake.measured, []string{nvencName, vaapi128}) || fake.unbounded != 0 {
		t.Errorf("measured %q, %d unbounded; want NVENC and VAAPI, each within a bound", fake.measured,
			fake.unbounded)
	}
	if choice.Trials[0].SpeedPercent != 400 || choice.Trials[1].SpeedPercent != 900 {
		t.Errorf("trials %+v; want each speed kept on its trial", choice.Trials)
	}
	cards := &fakeTrialRunner{worksByEncoder: map[string]bool{vaapi128: true, vaapi129: true}}
	twoCards := &fakeMeasure{speeds: map[string]int{vaapi128: 300, vaapi129: 700}}
	if chosen := encode.ChooseEncoder(t.Context(), cards, []string{card128, card129}, "", "",
		twoCards.measure).Chosen; chosen.Card != card129 {
		t.Errorf("with the second card the faster: chose %+v; want the second", chosen)
	}
}

// A node with one GPU candidate that works chooses it and measures nothing, so its start is no slower
// than before (D663 §4).
func TestChooseEncoder_OneWorkingGPUIsChosenUnmeasured(t *testing.T) {
	t.Parallel()
	for _, works := range []map[string]bool{
		{nvencTried: true}, {vaapi128: true}, {vaapi128: true, qsvTried: true},
	} {
		fake := &fakeMeasure{speeds: map[string]int{}}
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
	fake := &fakeMeasure{speeds: map[string]int{nvencName: 200, vaapi128: 300, quickSync: 5000}}
	choice := encode.ChooseEncoder(t.Context(), machine, []string{card128}, "", "", fake.measure)
	if choice.Chosen.Encoder != encode.EncoderVAAPI || slices.Contains(fake.measured, quickSync) {
		t.Errorf("chose %+v, measuring %q; want VAAPI, Quick Sync unmeasured", choice.Chosen, fake.measured)
	}
}

// x264 is never measured, nor chosen while a GPU works, however slow the GPUs measure or where every
// measure fails (the owner, 2026-12-09: "if we have a working GPU just use it").
func TestChooseEncoder_X264IsNeverChosenWhileAGPUWorks(t *testing.T) {
	t.Parallel()
	works := map[string]bool{nvencTried: true, vaapi128: true}
	for _, speeds := range []map[string]int{{nvencName: 1, vaapi128: 2}, {}} {
		fake := &fakeMeasure{speeds: speeds}
		choice := encode.ChooseEncoder(t.Context(), &fakeTrialRunner{worksByEncoder: works}, []string{card128}, "", "",
			fake.measure)
		if !choice.Chosen.UsesGPU() || slices.Contains(fake.measured, x264Name) {
			t.Errorf("with GPUs measured %v: chose %+v, measuring %q; want a GPU, x264 unmeasured", speeds,
				choice.Chosen, fake.measured)
		}
	}
}

// A card an admin named is the admin's choice: nothing is measured against it (D599 §2, D663 §4).
func TestChooseEncoder_ANamedCardIsNotMeasuredAgainst(t *testing.T) {
	t.Parallel()
	machine := &fakeTrialRunner{worksByEncoder: map[string]bool{nvencTried: true, vaapi128: true, vaapi129: true}}
	fake := &fakeMeasure{speeds: map[string]int{nvencName: 5000, vaapi128: 4000, vaapi129: 10}}
	choice := encode.ChooseEncoder(t.Context(), machine, []string{card128, card129}, card129, "", fake.measure)
	if want := (encode.Encoding{Encoder: encode.EncoderVAAPI, Card: card129}); choice.Chosen != want ||
		len(fake.measured) != 0 || choice.IsMeasured {
		t.Errorf("with the slowest card named: chose %+v, measuring %q; want the named card, nothing measured",
			choice.Chosen, fake.measured)
	}
}

// On a tie, or where every measure failed, the order decides; a candidate whose measure failed loses
// to one whose measure did not, and says why (D663 §4).
func TestChooseEncoder_ATieOrEveryMeasureFailingKeepsTheOrder(t *testing.T) {
	t.Parallel()
	works := map[string]bool{nvencTried: true, vaapi128: true}
	for _, test := range []struct {
		speeds map[string]int
		want   encode.Encoder
	}{
		{speeds: map[string]int{nvencName: 600, vaapi128: 600}, want: encode.EncoderNVENC},
		{speeds: map[string]int{}, want: encode.EncoderNVENC},
		{speeds: map[string]int{vaapi128: 50}, want: encode.EncoderVAAPI},
	} {
		fake := &fakeMeasure{speeds: test.speeds}
		choice := encode.ChooseEncoder(t.Context(), &fakeTrialRunner{worksByEncoder: works}, []string{card128}, "", "",
			fake.measure)
		if choice.Chosen.Encoder != test.want || !choice.IsMeasured {
			t.Errorf("measured %v: chose %+v; want %s", test.speeds, choice.Chosen, test.want)
		}
		if _, isNVENCMeasured := test.speeds[nvencName]; !isNVENCMeasured &&
			!strings.Contains(choice.Trials[0].MeasureFailure, "the run failed") {
			t.Errorf("NVENC's failed measure is %+v; want why it failed", choice.Trials[0])
		}
	}
}
