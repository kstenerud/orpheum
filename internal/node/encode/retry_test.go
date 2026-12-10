// SPDX-License-Identifier: AGPL-3.0-or-later

package encode_test

import (
	"testing"

	"github.com/kstenerud/orpheum/internal/node/encode"
)

// kernelCache is the node's kernel cache in these tests.
const kernelCache = "/cache/cuda-kernels"

// A trial the card refused a session at the start, tried again once the card's sessions free, is the
// card's true answer: NVENC decodes on its card, its kernel cache warmed, from then on (D668).
func TestTryRefusedAgain_ATrialRefusedAtTheStartTriedOnceTheCardIsFreeDecodesOnTheCard(t *testing.T) {
	t.Parallel()
	machine := &fakeTrialRunner{worksByEncoder: map[string]bool{nvencTried: true}, isCardFull: true}
	started := encode.ChooseEncoder(t.Context(), machine, nil, "", kernelCache, unmeasured)
	if !started.IsAnyRefused() {
		t.Fatalf("the start's choice %+v; want its NVENC trial refused", started)
	}
	machine.isCardFull = false
	again := encode.TryRefusedAgain(t.Context(), machine, started, kernelCache, unmeasured)
	want := encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: kernelCache}
	if again.Chosen != want || again.IsAnyRefused() || again.Trials[0].OnCardFailure != "" {
		t.Errorf("tried again with the card free: %+v; want NVENC decoding on its card, nothing refused", again)
	}
}

// A trial refused again leaves the choice as it was, to be tried again later, and a card that fails
// for a reason of its own once free is the answer: NVENC fails and the node encodes with x264 (D668).
func TestTryRefusedAgain_RefusedAgainIsUnchangedAndAFailureOfItsOwnIsTheAnswer(t *testing.T) {
	t.Parallel()
	machine := &fakeTrialRunner{worksByEncoder: map[string]bool{nvencTried: true}, isCardFull: true}
	started := encode.ChooseEncoder(t.Context(), machine, nil, "", kernelCache, unmeasured)
	runsAtStart := len(machine.runs)
	again := encode.TryRefusedAgain(t.Context(), machine, started, kernelCache, unmeasured)
	if !again.IsAnyRefused() || again.Chosen != started.Chosen || len(machine.runs) == runsAtStart {
		t.Errorf("refused again: %+v; want the trial tried again, still refused, and the choice as it was", again)
	}
	broken := &fakeTrialRunner{worksByEncoder: map[string]bool{}}
	failed := encode.TryRefusedAgain(t.Context(), broken, started, kernelCache, unmeasured)
	if failed.IsAnyRefused() || failed.Trials[0].Failure == "" || failed.Chosen != encode.Software() {
		t.Errorf("failing once free: %+v; want NVENC failed, nothing refused, and x264 chosen", failed)
	}
}

// Of two working GPUs, NVENC refused a session at the start measured nothing and lost the choice; tried
// again once free, both are measured afresh and NVENC, decoding on its card and the faster, is chosen
// (D663 §4, D668).
func TestTryRefusedAgain_ARefusedCardIsMeasuredOnceFreeAndChosenWhenItIsTheBetter(t *testing.T) {
	t.Parallel()
	machine := &fakeTrialRunner{worksByEncoder: map[string]bool{nvencTried: true, vaapi128: true}, isCardFull: true}
	busy := &fakeMeasure{measures: map[string]kindsMeasured{vaapi128: bothOnCard(400)}}
	started := encode.ChooseEncoder(t.Context(), machine, []string{card128}, "", kernelCache, busy.measure)
	if started.Chosen.Encoder != encode.EncoderVAAPI {
		t.Fatalf("the start chose %+v; want VAAPI, NVENC's measure failing on the busy card", started.Chosen)
	}
	machine.isCardFull = false
	free := &fakeMeasure{measures: map[string]kindsMeasured{nvencName: bothOnCard(900), vaapi128: bothOnCard(400)}}
	again := encode.TryRefusedAgain(t.Context(), machine, started, kernelCache, free.measure)
	want := encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: kernelCache}
	if again.Chosen != want || !again.IsMeasured || len(free.measured) != 4 {
		t.Errorf("tried again with the card free: chose %+v, measured %q; want NVENC on its card, both measured",
			again.Chosen, free.measured)
	}
	if len(again.Trials[0].Measures) != 2 || len(again.Trials[1].Measures) != 2 {
		t.Errorf("trials %+v; want each measured afresh, the start's measures not kept beside", again.Trials)
	}
}
