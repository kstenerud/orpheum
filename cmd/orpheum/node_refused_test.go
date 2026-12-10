// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"errors"
	"io"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// busyCardRunner is a machine whose card refuses NVENC's trial an encode session for its first
// refusals runs, then runs it, each run's time on the node's clock kept.
type busyCardRunner struct {
	clock    *clocktest.Fake
	refusals int
	runAt    []time.Time
}

func (machine *busyCardRunner) RunStreaming(
	_ context.Context, _ execx.Tool, _ confine.Access, arguments []string, _ io.Writer,
) error {
	if !slices.Contains(arguments, "h264_nvenc") {
		return errors.New("no such device")
	}
	machine.runAt = append(machine.runAt, machine.clock.Now())
	if len(machine.runAt) <= machine.refusals {
		return &execx.RunError{
			Tool: execx.FFmpeg, ExitStatus: 234, Err: errors.New("exit status 234"),
			StderrTail: "[h264_nvenc @ 0x5] OpenEncodeSessionEx failed: incompatible client key (21): (no details)",
		}
	}
	return nil
}

// A trial the card refused a session at the start is tried again after a minute, the wait doubling to
// a quarter of an hour, until the card answers; the choice it then makes, NVENC decoding on its card,
// is taken once and the tries end (D668).
func TestTryRefusedAgain_WaitsDoublingToAQuarterHourUntilTheCardAnswers(t *testing.T) {
	t.Parallel()
	started := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	now := clocktest.NewFake(started)
	kernelCache := t.TempDir()
	// Each try runs the trial twice, on the card and then on the CPU: the start's, and six tries again.
	machine := &busyCardRunner{clock: now, refusals: 2 * (1 + 6)}
	unmeasured := func(context.Context, encode.Encoding, encode.FilmKind) encode.KindMeasure {
		return encode.KindMeasure{Failure: "not measured"}
	}
	choice := encode.ChooseEncoder(t.Context(), machine, nil, "", kernelCache, unmeasured)
	var taken []encode.Choice
	trials := refusedTrials{runner: machine, kernelCache: kernelCache, measure: unmeasured}
	tryRefusedAgain(t.Context(), trials, choice, now,
		func(again encode.Choice) { taken = append(taken, again) })
	var waits []time.Duration
	for at := 1; at < len(machine.runAt); at++ {
		if wait := machine.runAt[at].Sub(machine.runAt[at-1]); wait > 0 {
			waits = append(waits, wait)
		}
	}
	want := []time.Duration{
		time.Minute, 2 * time.Minute, 4 * time.Minute, 8 * time.Minute, 15 * time.Minute, 15 * time.Minute,
		15 * time.Minute,
	}
	if !slices.Equal(waits, want) {
		t.Errorf("waited %v between tries; want %v", waits, want)
	}
	onCard := encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: kernelCache}
	if len(taken) != 1 || taken[0].Chosen != onCard || taken[0].IsAnyRefused() {
		t.Errorf("took %+v; want once NVENC decoding on its card, nothing refused", taken)
	}
}

// A node that ends stops trying its refused trials again, and takes no choice after (D668).
func TestTryRefusedAgain_EndsWithTheNode(t *testing.T) {
	t.Parallel()
	now := clocktest.NewFake(time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC))
	machine := &busyCardRunner{clock: now, refusals: 1 << 30}
	unmeasured := func(context.Context, encode.Encoding, encode.FilmKind) encode.KindMeasure {
		return encode.KindMeasure{Failure: "not measured"}
	}
	choice := encode.ChooseEncoder(t.Context(), machine, nil, "", "", unmeasured)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	tryRefusedAgain(ctx, refusedTrials{runner: machine, measure: unmeasured}, choice, now, func(encode.Choice) {
		t.Error("took a choice after the node ended")
	})
	if len(machine.runAt) != 1 {
		t.Errorf("ran the trial %d times; want only the start's one, the node ended", len(machine.runAt))
	}
}
