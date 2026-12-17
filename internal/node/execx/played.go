// SPDX-License-Identifier: AGPL-3.0-or-later

package execx

import (
	"context"
	"errors"
	"sync"
)

// belowPlayNice is the nice a played run that would otherwise be idle starts at (D741 §1): in the
// normal class, so the background work in the idle class gives way to it, and below the node's own,
// at which a film's chunks are made, so a machine short of processors gives them first.
const belowPlayNice = 5

// ErrPlayed is the end of an idle run stopped because a play came to drive its work
// (WatchedRun.LeavesIdleWhenPlayed): its caller starts it again, from where it was, and it starts
// below playback.
var ErrPlayed = errors.New("the idle run was stopped for a play that now drives its work")

// Playing is whether a play drives the work a watched run is made for, which a run asking
// LeavesIdleWhenPlayed is started and stopped by (D741 §1). The zero value is work not played.
type Playing struct {
	mutex    sync.Mutex
	isPlayed bool // guarded by mutex
	// endIdle stops the idle run going on, when one is; nil when none. Guarded by mutex.
	endIdle func()
}

// playingKey is the context key a Playing travels under.
type playingKey struct{}

// WithPlaying is ctx carrying playing, which every watched run made on it that asks
// LeavesIdleWhenPlayed is started and stopped by: the work need not know it was played.
func WithPlaying(ctx context.Context, playing *Playing) context.Context {
	return context.WithValue(ctx, playingKey{}, playing)
}

// playingOf is the Playing ctx carries, or nil.
func playingOf(ctx context.Context) *Playing {
	if playing, isPlaying := ctx.Value(playingKey{}).(*Playing); isPlaying {
		return playing
	}
	return nil
}

// Set says whether a play drives the work now. Coming to be played stops the idle run going on, with
// ErrPlayed, so it is started again below playback; an unprivileged process cannot leave the idle
// class. One no longer played goes on as it is.
func (playing *Playing) Set(isPlayed bool) {
	playing.mutex.Lock()
	defer playing.mutex.Unlock()
	playing.isPlayed = isPlayed
	if isPlayed && playing.endIdle != nil {
		playing.endIdle()
		playing.endIdle = nil
	}
}

// IsPlayed is whether a play drives the work now.
func (playing *Playing) IsPlayed() bool {
	playing.mutex.Lock()
	defer playing.mutex.Unlock()
	return playing.isPlayed
}

// runClass is the scheduling class a run's tool starts in.
type runClass int

const (
	classNormal runClass = iota
	classIdle
	classBelowPlay
)

// classFor is the class run starts in, on the context it runs on: an idle run asking
// LeavesIdleWhenPlayed whose work is played starts below playback, and one not yet played runs on a
// context its work's coming to be played ends, with ErrPlayed as its cause. Release, when the run
// has ended, forgets it.
func classFor(ctx context.Context, run WatchedRun) (runCtx context.Context, class runClass, release func()) {
	if !run.IsIdle {
		return ctx, classNormal, func() {}
	}
	playing := playingOf(ctx)
	if !run.LeavesIdleWhenPlayed || playing == nil {
		return ctx, classIdle, func() {}
	}
	playing.mutex.Lock()
	defer playing.mutex.Unlock()
	if playing.isPlayed {
		return ctx, classBelowPlay, func() {}
	}
	runCtx, stop := context.WithCancelCause(ctx)
	playing.endIdle = func() { stop(ErrPlayed) }
	return runCtx, classIdle, func() {
		playing.mutex.Lock()
		defer playing.mutex.Unlock()
		playing.endIdle = nil
		stop(nil)
	}
}

// playedOr is err, or ErrPlayed where the run was stopped for its work's coming to be played.
func playedOr(runCtx context.Context, err error) error {
	if errors.Is(context.Cause(runCtx), ErrPlayed) {
		return ErrPlayed
	}
	return err
}
