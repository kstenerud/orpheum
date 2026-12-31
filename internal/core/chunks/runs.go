// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"sync"
	"time"
)

// runTracker knows, for each store, the chunks known made and the runs making more: in memory,
// as a player's requests and the nodes' words arrive. It is what keeps a second run from being
// queued over chunks a run will make (D247 §10). A restart forgets it, and the node's answer for a
// chunk, made or not yet, is the truth it learns again from.
type runTracker struct {
	mutex sync.Mutex
	// storeByDir is each store's chunks and runs, by its directory (StoreDir); guarded by mutex.
	storeByDir map[string]*storeRuns
	// watchesByDir are the watches on a store's file being made (MadeWatch), by its directory; apart
	// from storeByDir, whose stores are forgotten with a run's watcher still waiting. Guarded by mutex.
	watchesByDir map[string]map[*MadeWatch]struct{}
	// timing is how far ahead and how long runs are made, and their speed measured, as last read
	// (chunkTiming); guarded by mutex.
	timing chunkTiming
}

// storeRuns are one store's chunks known made and its runs making more, each by its first chunk.
type storeRuns struct {
	// storeID is its chunk_store row, which its runs' jobs target; 0 until a run of it is asked for.
	storeID    int64
	isMade     map[int]bool
	runByFirst map[int]*run
	// evictedAt is when a run of it was evicted to keep its node's others faster than playback; zero
	// unless it was, until a player's stall asks for it again (D250 §6).
	evictedAt time.Time
	// grid is what its chunks are cut on, by which its players' interests are read (D309); nil until
	// a player asks for it.
	grid *Grid
	// startupMs is its last run's time from being given to its node to its first chunk made, the cost
	// of starting another, and hasStartup whether a run whose start the core saw has made one (D353).
	startupMs  int64
	hasStartup bool
	// failureByChunk is how often its runs failed at each chunk, FFmpeg failing on the source
	// (failures.go); nil until one does.
	failureByChunk map[int]*runFailure
	// lastNoRunPlanned is its latest player's ask that planned no run (NoRunPlanned); nil until one.
	lastNoRunPlanned *NoRunPlanned
	// busy is its runs its node's card refused an encode session in a row (busy.go, D667); zero
	// unless one was.
	busy busyCard
	// busyCardOffersAgainAt is when it is offered again to its players after its node's card stayed too
	// busy to make it (giveUpBusy, D682 §2): until then it refuses them as an evicted store does; zero
	// unless its runs were so given up.
	busyCardOffersAgainAt time.Time
}

// isEvictedAt is whether it refuses its players at now: a run of it was evicted, or its node's card
// gave it up and it is not offered again yet.
func (known *storeRuns) isEvictedAt(now time.Time) bool {
	return !known.evictedAt.IsZero() || now.Before(known.busyCardOffersAgainAt)
}

// run is one run of a store's chunks, first through last, made in order.
type run struct {
	// jobID is its job, once a handler gave it to its node; 0 while it waits in the queue, first or
	// again after its node ended it to be tried again (requeued).
	jobID       int64
	first, last int
	// madeThrough is the last chunk it has made, first-1 before it made any.
	madeThrough int
	// nodeID is the node making it, and startedAt when it was given to it; zero while it is queued.
	nodeID    int64
	startedAt time.Time
	// samples are the film it had made at moments of its progress, oldest first, for its speed.
	samples []speedSample
	// isAwaitingFirstChunk is whether the core saw it given to its node (given) and it has made
	// nothing since: its first sample is its store's startup. A run learned from its progress, after a
	// restart, never is: its start is not known.
	isAwaitingFirstChunk bool
	// playbackID is the playback whose ask queued it, which its node's lines of its chunks name (D761
	// §4); zero for none known, as for one learned from its progress after a restart.
	playbackID int64
}

// willMake is whether the run is still to make chunk n.
func (each *run) willMake(n int) bool { return n > each.madeThrough && n <= each.last }

func newRunTracker() *runTracker {
	return &runTracker{
		storeByDir:   map[string]*storeRuns{},
		watchesByDir: map[string]map[*MadeWatch]struct{}{},
		timing:       startingChunkTiming(),
	}
}

// storeLocked is a store's chunks and runs, made empty the first time it is named.
func (tracker *runTracker) storeLocked(dir string) *storeRuns {
	known, found := tracker.storeByDir[dir]
	if !found {
		known = &storeRuns{isMade: map[int]bool{}, runByFirst: map[int]*run{}}
		tracker.storeByDir[dir] = known
	}
	return known
}

// isCoveredLocked is whether chunk n is made, or a run of the store will make it.
func (known *storeRuns) isCoveredLocked(n int) bool {
	if known.isMade[n] {
		return true
	}
	for _, each := range known.runByFirst {
		if each.willMake(n) {
			return true
		}
	}
	return false
}

// isCovered is whether chunk n of the store is made, or a run of it will make it.
func (tracker *runTracker) isCovered(dir string, n int) bool {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	return tracker.storeLocked(dir).isCoveredLocked(n)
}

// isOnItsNode is whether a run of the store given to its node is still to make chunk n: one its
// node took before its disk ran out of room, which goes on making it (D543).
func (tracker *runTracker) isOnItsNode(dir string, n int) bool {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	for _, each := range tracker.storeLocked(dir).runByFirst {
		if each.nodeID != 0 && each.willMake(n) {
			return true
		}
	}
	return false
}

// isMadeFromThrough is whether every chunk of the store from first through last is known made.
func (tracker *runTracker) isMadeFromThrough(dir string, first, last int) bool {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	known := tracker.storeLocked(dir)
	for n := first; n <= last; n++ {
		if !known.isMade[n] {
			return false
		}
	}
	return true
}

// plannedRun is a run planCuttingAhead planned, from first through last, and the run waiting in the
// queue it cut, ahead, when isCut.
type plannedRun struct {
	first, last int
	ahead       stoppedRun
	isCut       bool
}

// planCuttingAhead finds the run a player asking for chunk wanted of the store needs, and
// records it on its way: the first chunk of those that start within the timing's lookaheadMs of
// film from wanted's start that is neither made nor to be made by a run, through the earliest of
// its runSpanMs of film, the chunk before the next that is made or to be made, and the grid's
// last. It reports false when every chunk in the look-ahead is made or on its way; for a store
// evicted at now (isEvictedAt), which starts no run until a stall asks for it again (D250 §6) or,
// given up by its busy card, until it is offered again (D682 §2); and for a run
// wants says no player wants (D309). The caller queues the run, and forgets it if it was not
// queued.
//
// It cuts the run of the store waiting in the queue just ahead of wanted (cutQueuedAheadLocked)
// only when it plans a run, which then makes that run's chunks: decided under one hold of the
// lock, and the caller cancels the run cut. Cut before the plan was decided, an ask whose own
// run no player wanted cut the run ahead all the same, and left nothing on its way for the
// player waiting on it (the queue audit, 2026-11-23).
func (tracker *runTracker) planCuttingAhead(
	dir string, grid Grid, wanted int, wants wantedness, now time.Time,
) (plannedRun, bool) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	known := tracker.storeLocked(dir)
	queued, isCut := tracker.cutQueuedAheadLocked(known, grid, wanted)
	first, last, isPlanned := known.planLocked(tracker.timing, grid, wanted, wants, now)
	if isCut && !isPlanned {
		known.runByFirst[queued.first] = queued
	}
	planned := plannedRun{first: first, last: last}
	if isCut && isPlanned {
		planned.ahead = stoppedRun{
			RunSpan: RunSpan{First: queued.first, Last: queued.last, MadeThrough: queued.madeThrough},
			dir:     dir, storeID: known.storeID,
		}
		planned.isCut = true
	}
	return planned, isPlanned
}

// uncut puts back, waiting in the queue, the run of the store planCuttingAhead cut, when the run
// planned in its place is refused before it is queued.
func (tracker *runTracker) uncut(ahead stoppedRun) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	known := tracker.storeLocked(ahead.dir)
	if _, found := known.runByFirst[ahead.First]; !found {
		known.runByFirst[ahead.First] = &run{first: ahead.First, last: ahead.Last, madeThrough: ahead.MadeThrough}
	}
}

// planLocked is planCuttingAhead's plan, its tracker locked. A run stops before a chunk given up on
// (isGivenUpLocked): FFmpeg would fail there again, and the run be counted failed once more for
// nothing; that chunk is refused its player when asked for (refuseGivenUp).
func (known *storeRuns) planLocked(
	timing chunkTiming, grid Grid, wanted int, wants wantedness, now time.Time,
) (first, last int, isPlanned bool) {
	if known.isEvictedAt(now) {
		return 0, 0, false
	}
	lookUntilMs := grid.StartsMs[wanted] + timing.lookaheadMs
	first = -1
	for n := wanted; n <= grid.lastChunk() && grid.StartsMs[n] < lookUntilMs; n++ {
		if !known.isCoveredLocked(n) {
			first = n
			break
		}
	}
	if first < 0 {
		return 0, 0, false
	}
	spanUntilMs := grid.StartsMs[first] + timing.runSpanMs
	last = first
	for last < grid.lastChunk() && grid.StartsMs[last+1] < spanUntilMs && !known.isCoveredLocked(last+1) &&
		!known.isGivenUpLocked(last+1) {
		last++
	}
	planned := &run{first: first, last: last, madeThrough: first - 1}
	if !wants(known, planned) {
		return 0, 0, false
	}
	known.runByFirst[first] = planned
	return first, last, true
}

// RunSpan is a run of a store's chunks as the core knows it: its first and last chunk, and the last
// it has made, First-1 before it made any.
type RunSpan struct {
	First, Last, MadeThrough int
}

// hasRun is whether any run of the store is on its way.
func (tracker *runTracker) hasRun(dir string) bool {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	return len(tracker.storeLocked(dir).runByFirst) > 0
}

// covering is the run of the store whose chunks include chunk n, and whether there is one.
func (tracker *runTracker) covering(dir string, n int) (RunSpan, bool) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	for _, each := range tracker.storeLocked(dir).runByFirst {
		if n >= each.first && n <= each.last {
			return RunSpan{First: each.first, Last: each.last, MadeThrough: each.madeThrough}, true
		}
	}
	return RunSpan{}, false
}

// earliest is the run of the store from its earliest chunk, and whether it has any.
func (tracker *runTracker) earliest(dir string) (RunSpan, bool) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	var found *run
	for _, each := range tracker.storeLocked(dir).runByFirst {
		if found == nil || each.first < found.first {
			found = each
		}
	}
	if found == nil {
		return RunSpan{}, false
	}
	return RunSpan{First: found.first, Last: found.last, MadeThrough: found.madeThrough}, true
}

// begin records a run on nodeID at now, as its progress says it is: one the core gave it, or one a
// core started again learns. Its caller asks first whether its job was cancelled (takeProgress).
func (tracker *runTracker) begin(dir string, first, last int, jobID, nodeID int64, now time.Time) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	tracker.beginLocked(dir, first, last, jobID, nodeID, now)
}

// given records a run its handler is giving to nodeID at now (begin): one planned, or one its job
// tried again after it ended. One given for the first time awaits its first chunk, whose time is its
// store's startup (D353).
func (tracker *runTracker) given(dir string, first, last int, jobID, nodeID int64, now time.Time) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	if each, isStarted := tracker.beginLocked(dir, first, last, jobID, nodeID, now); isStarted {
		each.isAwaitingFirstChunk = true
	}
}

// beginLocked is begin, its tracker locked: the run, and whether it started at now.
func (tracker *runTracker) beginLocked(
	dir string, first, last int, jobID, nodeID int64, now time.Time,
) (each *run, isStarted bool) {
	known := tracker.storeLocked(dir)
	each, found := known.runByFirst[first]
	if !found {
		each = &run{first: first, madeThrough: first - 1}
		known.runByFirst[first] = each
	}
	each.jobID, each.last, each.nodeID = jobID, last, nodeID
	if each.startedAt.IsZero() {
		each.startedAt = now
		return each, true
	}
	return each, false
}

// madeThrough records that the run of the store from first has made every chunk through last.
func (tracker *runTracker) madeThrough(dir string, first, last int) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	known := tracker.storeLocked(dir)
	for chunk := first; chunk <= last; chunk++ {
		known.isMade[chunk] = true
	}
	if each, found := known.runByFirst[first]; found && last > each.madeThrough {
		each.madeThrough = last
	}
	tracker.tellMadeLocked(dir, first, last)
}

// forget forgets the run of the store from first: it ended, or was never queued.
func (tracker *runTracker) forget(dir string, first int) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	delete(tracker.storeLocked(dir).runByFirst, first)
}

// cancelLocked forgets the run of known from first, being cancelled: its caller cancels its job, whose
// row then holds it as cancelled, so no progress of it takes it as running again (takeProgress).
// Locked by its caller.
func (tracker *runTracker) cancelLocked(known *storeRuns, first int) {
	delete(known.runByFirst, first)
}

// requeued records that the run of the store from first went back to the queue: its node ended it,
// to be tried again, or it was never given to one. It waits as a run first queued does, no job on a
// node, so an ask for its chunks asks the queue again (plannedNone) and no cancel marks its job.
func (tracker *runTracker) requeued(dir string, first int) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	if each, found := tracker.storeLocked(dir).runByFirst[first]; found {
		each.jobID, each.nodeID = 0, 0
	}
}

// served records chunk n of the store made: its node served it.
func (tracker *runTracker) served(dir string, n int) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	tracker.storeLocked(dir).isMade[n] = true
	tracker.tellMadeLocked(dir, n, n)
}

// unmade forgets that a chunk of the store is made, its node having answered that it does not have
// it: never made, or found missing or damaged against its record and dropped (D392 §4), so a player's
// ask makes it again. A run of the store that has made it since is believed: the node is asked again.
func (tracker *runTracker) unmade(dir string, chunk int) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	known := tracker.storeLocked(dir)
	for _, each := range known.runByFirst {
		if chunk >= each.first && chunk <= each.madeThrough {
			return
		}
	}
	delete(known.isMade, chunk)
}

// waitingFor is the run of the store that will make chunk wanted, or the first chunk after it within
// the timing's lookaheadMs that is not made, while that run waits in the queue (no job given to a
// node, jobID 0); false when the chunk is made, or the run making it is on a node.
func (tracker *runTracker) waitingFor(dir string, grid Grid, wanted int) (RunSpan, bool) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	known := tracker.storeLocked(dir)
	lookUntilMs := grid.StartsMs[wanted] + tracker.timing.lookaheadMs
	for n := wanted; n <= grid.lastChunk() && grid.StartsMs[n] < lookUntilMs; n++ {
		if known.isMade[n] {
			continue
		}
		for _, each := range known.runByFirst {
			if each.willMake(n) {
				return RunSpan{First: each.first, Last: each.last, MadeThrough: each.madeThrough}, each.jobID == 0
			}
		}
		return RunSpan{}, false
	}
	return RunSpan{}, false
}

// making is the chunk_store row of the store, and whether a run of it is on its way.
func (tracker *runTracker) making(dir string) (storeID int64, isMaking bool) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	known := tracker.storeLocked(dir)
	return known.storeID, len(known.runByFirst) > 0
}

// queuedFor records that the run of the store from first was queued for playbackID's ask.
func (tracker *runTracker) queuedFor(dir string, first int, playbackID int64) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	if each, found := tracker.storeLocked(dir).runByFirst[first]; found {
		each.playbackID = playbackID
	}
}

// playbackOf is the playback whose ask queued the run of the store from first; zero for none known.
func (tracker *runTracker) playbackOf(dir string, first int) int64 {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	if each, found := tracker.storeLocked(dir).runByFirst[first]; found {
		return each.playbackID
	}
	return 0
}

// knowStoreID records the chunk_store row of the store.
func (tracker *runTracker) knowStoreID(dir string, storeID int64) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	tracker.storeLocked(dir).storeID = storeID
}
