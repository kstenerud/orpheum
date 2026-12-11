// SPDX-License-Identifier: AGPL-3.0-or-later

package guard

import (
	"context"
	"log/slog"
	"sync"
	"time"
)

// Restart waits: a loop that panics runs again after the first, doubling with each panic in a row
// to the most, so a loop that panics at once neither spins nor floods the log (a line a minute at
// most); a run that lasted the most without panicking starts the waits over.
const (
	firstRestartWait = time.Second
	mostRestartWait  = time.Minute
)

// Clock is what a restarting loop reads and waits on: internal/platform/clock's Clock is one, and a
// test's clocktest.Fake.
type Clock interface {
	Now() time.Time
	Sleep(ctx context.Context, wait time.Duration) error
}

// Go starts work, one-shot work, on a goroutine of its own, guarded as Run: a panic is logged and
// counted, and the goroutine ends. It is the one way to start a goroutine (TestArch_NoBareGoStatement).
func Go(ctx context.Context, logger *slog.Logger, name string, work func()) {
	go Run(ctx, logger, name, work)
}

// GoCall starts work on a goroutine of its own and hands what it answers to answered, a panic in it
// answered as Call answers one: for work whose waiter already takes its failure and says it where it
// says the work's errors, in a package with no logger of its own (the store's, the dialler's). The
// answered func is the hand-over alone (a channel's send, a field's write), which cannot panic.
func GoCall(work func() error, answered func(error)) {
	go func() { answered(Call(work)) }()
}

// Loop runs work, a loop the program needs for as long as ctx lasts, on the calling goroutine. A
// panic in it is logged and counted as Run's, and work is called again after a growing wait (one
// second doubling to a minute, from the clock), so its state is built again by the call rather than
// reused half written: work keeps what it must rebuild (its ticker, its maps) inside itself. Loop
// returns once work returns without a panic, or ctx ends.
func Loop(ctx context.Context, logger *slog.Logger, clock Clock, name string, work func(context.Context)) {
	wait := firstRestartWait
	for ctx.Err() == nil {
		started := clock.Now()
		if !Run(ctx, logger, name, func() { work(ctx) }) {
			return
		}
		if clock.Now().Sub(started) >= mostRestartWait {
			wait = firstRestartWait
		}
		logger.ErrorContext(ctx, "a loop the program needs panicked; it starts again after a wait",
			eventKey, "loopRestarting", "work", name, "wait", wait)
		if clock.Sleep(ctx, wait) != nil {
			return
		}
		wait = min(2*wait, mostRestartWait)
	}
}

// AfterFunc calls work on its own goroutine once wait has passed, guarded as Run, as time.AfterFunc
// does; the timer it answers stops it.
func AfterFunc(ctx context.Context, logger *slog.Logger, name string, wait time.Duration, work func()) *time.Timer {
	return time.AfterFunc(wait, func() { Run(ctx, logger, name, work) })
}

// AfterContext calls work on its own goroutine once ctx ends, guarded as Run, as context.AfterFunc
// does; the stop it answers stops it, and says whether it did.
func AfterContext(ctx context.Context, logger *slog.Logger, name string, work func()) (stop func() bool) {
	return context.AfterFunc(ctx, func() { Run(context.WithoutCancel(ctx), logger, name, work) })
}

// Group is a sync.WaitGroup whose goroutines are started guarded: Go's one-shot work and Loop's
// restarting loops, waited for by Wait. The zero Group is ready.
type Group struct {
	running sync.WaitGroup
}

// Go starts one-shot work in the group, guarded as Run.
func (group *Group) Go(ctx context.Context, logger *slog.Logger, name string, work func()) {
	group.running.Go(func() { Run(ctx, logger, name, work) })
}

// Loop starts a loop the program needs in the group, restarted after a panic as Loop restarts it.
func (group *Group) Loop(
	ctx context.Context, logger *slog.Logger, clock Clock, name string, work func(context.Context),
) {
	group.running.Go(func() { Loop(ctx, logger, clock, name, work) })
}

// Wait waits until every goroutine the group started has returned.
func (group *Group) Wait() { group.running.Wait() }
