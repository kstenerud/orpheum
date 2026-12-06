// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"context"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// heldClock is a clock whose Sleep waits until its context ends, so a test sees what wakes a wait;
// it says on asleep when a Sleep has begun.
type heldClock struct {
	*clocktest.Fake
	asleep chan struct{}
}

func (held heldClock) Sleep(ctx context.Context, _ time.Duration) error {
	held.asleep <- struct{}{}
	<-ctx.Done()
	return ctx.Err()
}

// madeDir is the store the watches of these tests are on.
const madeDir = "1/chunks-q700k432p/k"

// watchedStore is a service whose clock holds each Sleep, and a file of the store at madeDir.
func watchedStore(chunk int, isInit bool) (*Service, heldClock, StoreFile) {
	held := heldClock{
		Fake: clocktest.NewFake(time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC)), asleep: make(chan struct{}, 1),
	}
	service := &Service{runs: newRunTracker(), clock: held}
	return service, held, StoreFile{storeDir: madeDir, chunk: chunk, isInit: isInit}
}

// isClosed is whether made is closed.
func isClosed(made <-chan struct{}) bool {
	select {
	case <-made:
		return true
	default:
		return false
	}
}

// A watch on a chunk is told when its node says a run made it, and not before: a run's word on the
// chunks before it, or on another store's, says nothing of it (the owner, 2026-12-06).
func TestMadeWatch_IsToldWhenItsChunkIsMadeAndNotBefore(t *testing.T) {
	t.Parallel()
	service, _, file := watchedStore(4, false)
	watch := service.WatchMade(file)
	defer watch.Stop()
	service.runs.madeThrough(madeDir, 3, 3)
	service.runs.madeThrough("1/chunks-q700k432p/other", 3, 5)
	if isClosed(watch.Made()) {
		t.Fatal("a watch on chunk 4 was told by chunk 3 made, or by another store's")
	}
	service.runs.madeThrough(madeDir, 3, 4)
	if !isClosed(watch.Made()) {
		t.Error("a watch on chunk 4 was not told when its run said it made it")
	}
}

// A watch on a store's init is told by any chunk of the store made, a run putting its init first; a
// watch on a chunk is told too when its chunk is served to another player.
func TestMadeWatch_AnInitIsToldByAnyChunkAndAChunkByItsServing(t *testing.T) {
	t.Parallel()
	service, _, init := watchedStore(0, true)
	initWatch := service.WatchMade(init)
	defer initWatch.Stop()
	chunk := init
	chunk.isInit, chunk.chunk = false, 9
	chunkWatch := service.WatchMade(chunk)
	defer chunkWatch.Stop()
	service.runs.madeThrough(madeDir, 7, 7)
	if !isClosed(initWatch.Made()) {
		t.Error("a watch on an init was not told when a run of its store made a chunk")
	}
	if isClosed(chunkWatch.Made()) {
		t.Fatal("a watch on chunk 9 was told by chunk 7 made")
	}
	service.runs.served(madeDir, 9)
	if !isClosed(chunkWatch.Made()) {
		t.Error("a watch on chunk 9 was not told when it was served")
	}
}

// A wait on a watch ends as soon as its chunk is made, not when its time has passed: the request it
// holds asks its node again at once (the owner, 2026-12-06). A stopped watch is forgotten.
func TestMadeWatch_ASleepEndsWhenItsChunkIsMade(t *testing.T) {
	t.Parallel()
	service, held, file := watchedStore(2, false)
	watch := service.WatchMade(file)
	defer watch.Stop()
	slept := make(chan error, 1)
	go func() { slept <- watch.Sleep(t.Context(), time.Minute) }()
	testutil.Receive(t, held.asleep, "the wait to begin")
	service.runs.madeThrough(madeDir, 0, 2)
	if err := testutil.Receive(t, slept, "the wait to end as its chunk is made"); err != nil {
		t.Errorf("a wait woken by its chunk made ended %v; want nil", err)
	}
	// One whose chunk is already made since its watch began does not wait at all.
	if err := watch.Sleep(t.Context(), time.Minute); err != nil {
		t.Errorf("a wait on a chunk already made ended %v; want nil", err)
	}
	watch.Stop()
	other := service.WatchMade(file)
	other.Stop()
	service.runs.mutex.Lock()
	defer service.runs.mutex.Unlock()
	if watching := len(service.runs.watchesByDir); watching != 0 {
		t.Errorf("%d stores still watched after every watch stopped; want none", watching)
	}
}
