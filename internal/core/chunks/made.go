// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"context"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock"
)

// MadeWatch is a watch on a file of a store being made: its node's word that a run made its chunk
// (Progress.ChunksMadeThrough, or the run's end), or the chunk served to another player (Served); for
// an init, any chunk of its store, a run putting its init before its first chunk. The node says so as
// it makes each chunk, so a request waiting for one hears of it at once rather than at its next ask
// of the node (the owner, 2026-12-06). A notice is best effort, as the node's progress is (D234 §5): a waiter still
// asks the node again in time. Started before the node is asked, a notice that comes while it is
// asked is not missed.
type MadeWatch struct {
	tracker *runTracker
	clock   clock.Clock
	dir     string
	// chunk is the chunk it waits for; isInit whether it waits for the store's init instead.
	chunk  int
	isInit bool
	// made is closed at its first notice; wake, when set, is told of it too (Sleep). Both are guarded
	// by the tracker's mutex.
	made chan struct{}
	wake func()
}

// WatchMade starts a watch on file being made. Stop it once done with.
func (service *Service) WatchMade(file StoreFile) *MadeWatch {
	watch := &MadeWatch{
		tracker: service.runs, clock: service.clock, dir: file.storeDir, chunk: file.chunk, isInit: file.isInit,
		made: make(chan struct{}),
	}
	service.runs.watch(watch)
	return watch
}

// Made is closed once the file is known made since the watch started.
func (watch *MadeWatch) Made() <-chan struct{} { return watch.made }

// Sleep waits for wait, or less: until the file is known made since the watch started, at once if
// it is already. It returns ctx's error only when ctx ended, as the clock's Sleep does.
func (watch *MadeWatch) Sleep(ctx context.Context, wait time.Duration) error {
	sleeping, wake := context.WithCancel(ctx)
	defer wake()
	if !watch.tracker.wakeOnMade(watch, wake) {
		return ctx.Err()
	}
	defer watch.tracker.wakeOnMade(watch, nil)
	if err := watch.clock.Sleep(sleeping, wait); err != nil && ctx.Err() != nil {
		return ctx.Err()
	}
	return nil
}

// Stop ends the watch: kept, a watch on a file never made stayed with its store's until the core
// stopped.
func (watch *MadeWatch) Stop() {
	watch.tracker.mutex.Lock()
	defer watch.tracker.mutex.Unlock()
	watch.tracker.unwatchLocked(watch)
}

// watch starts watch.
func (tracker *runTracker) watch(watch *MadeWatch) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	watching := tracker.watchesByDir[watch.dir]
	if watching == nil {
		watching = map[*MadeWatch]struct{}{}
		tracker.watchesByDir[watch.dir] = watching
	}
	watching[watch] = struct{}{}
}

// unwatchLocked ends watch. Locked by its caller.
func (tracker *runTracker) unwatchLocked(watch *MadeWatch) {
	watching := tracker.watchesByDir[watch.dir]
	delete(watching, watch)
	if len(watching) == 0 {
		delete(tracker.watchesByDir, watch.dir)
	}
}

// wakeOnMade has wake told when watch's file is made, nil for no one, and says false when it is
// already: then wake is not kept.
func (tracker *runTracker) wakeOnMade(watch *MadeWatch, wake func()) bool {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	select {
	case <-watch.made:
		return false
	default:
		watch.wake = wake
		return true
	}
}

// tellMadeLocked tells the watches on the store at dir that chunks first through last are made: each
// waiting for one of them, and each waiting for its init, which a run puts before its first chunk.
// Each is told once, and ends. Locked by its caller.
func (tracker *runTracker) tellMadeLocked(dir string, first, last int) {
	if first > last {
		return
	}
	for watch := range tracker.watchesByDir[dir] {
		if !watch.isInit && (watch.chunk < first || watch.chunk > last) {
			continue
		}
		close(watch.made)
		if watch.wake != nil {
			watch.wake()
		}
		tracker.unwatchLocked(watch)
	}
}
