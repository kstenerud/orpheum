// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"log/slog"
	"sync/atomic"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// TestNeededLoops_ALoopThatPanicsStartsAgainAfreshAndTheOthersRunOn checks that a loop the core needs
// that panics is logged, started again with a ticker of its own, and that the loops beside it run on
// (the owner, 2026-12-11: a stray panic must not bring the server down).
func TestNeededLoops_ALoopThatPanicsStartsAgainAfreshAndTheOthersRunOn(t *testing.T) {
	t.Parallel()
	ctx, cancel := context.WithCancel(t.Context())
	var logged testutil.Log
	loops := &neededLoops{
		ctx: ctx, logger: slog.New(slog.NewTextHandler(&logged, nil)),
		clock: clocktest.NewFake(time.Date(2026, 12, 11, 0, 0, 0, 0, time.UTC)),
	}
	ticks := make(chan (<-chan time.Time), 2)
	var runs atomic.Int32
	loops.start("thePanicker", everyTick(time.Hour, func(ctx context.Context, tick <-chan time.Time) {
		ticks <- tick
		if runs.Add(1) == 1 {
			panic("a stray panic")
		}
		<-ctx.Done()
	}))
	besideRan := make(chan struct{})
	loops.start("theOneBeside", func(ctx context.Context) { close(besideRan); <-ctx.Done() })
	testutil.Receive(t, besideRan, "the loop beside it to run")
	first := testutil.Receive(t, ticks, "the loop's first run")
	second := testutil.Receive(t, ticks, "the loop's run after its panic")
	if first == second {
		t.Error("the restarted loop was given the ticker of the run that panicked; want one of its own")
	}
	logged.AwaitEvent(t, "loopRestarting", "work=thePanicker")
	cancel()
	loops.group.Wait()
}
