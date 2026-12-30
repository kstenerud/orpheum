// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"cmp"
	"context"
	"fmt"
	"maps"
	"slices"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// attempt is the core's attempt at a job that the node holds: the job's id, and the token the core
// made for this sending of it, by which the node holds it and every result names it (D238 §2).
type attempt struct {
	jobID int64
	token string
	// work is the work the command asked for, without the bytes it carried, which every result
	// echoes.
	work nodeproto.Work
	// workSeal is the core's seal of work for this node, which every result echoes.
	workSeal string
}

// attemptOf is the attempt a command names.
func attemptOf(command nodeproto.Command) attempt {
	return attempt{
		jobID: command.JobID, token: command.AttemptToken, work: command.WithoutBytes(), workSeal: command.WorkSeal,
	}
}

// named is result naming the attempt it answers, and echoing its work and the work's seal.
func (held attempt) named(result nodeproto.Result) nodeproto.Result {
	result.JobID, result.AttemptToken, result.WorkSeal = held.jobID, held.token, held.workSeal
	work := held.work
	result.Work = &work
	return result
}

// heldWork is one attempt the node holds, by its token: waiting for a slot of its kind and a reader
// of its device, then running, and perhaps paused for play-driven work, or having given way to the
// work that took its room or to a hold-back (D582 §3, §4).
type heldWork struct {
	attempt
	priority int64
	slot     nodeproto.Slot
	// device is the key of the device its run reads, or "" for work that reads none of the media.
	device string
	// isPlayDriven is work a person waits for, to play: it pauses background work on its device to
	// have a reader there (D240 §6).
	isPlayDriven bool
	// isIdle is work whose FFmpeg starts in the idle scheduling class, as its maker says
	// (nodeproto.Work.RunsIdle): a busy machine gives it no processor, so while no play
	// drives it, it is idle background work (isIdleBackground, D750).
	isIdle bool
	// takesRoomOf are the tokens of the attempts whose room it takes (nodeproto.Command.TakesRoomOf).
	takesRoomOf []string
	// yieldsTo are the tokens of the attempts that took its room: while the node holds one, it does
	// not run, unless it is play-driven (D582 §3).
	yieldsTo []string
	// hasGivenWay is running work paused to give way, to the work that took its room or to a
	// hold-back: it holds no slot and no reader until it goes on.
	hasGivenWay bool
	// saysHowFar is a run of chunks, which says how far it is while it runs, as it makes each.
	saysHowFar bool
	// run does the work to its end and says how it ended to the core, on a context a cancel ends.
	run func(ctx context.Context)
	// crashed says to the core that run panicked, with why: the node's own code failed on the
	// work, which ends, and the node goes on.
	crashed func(why string)

	arrival int64 // the order it came in, among work of one priority
	// start runs it on the node's lifetime, which hold was given, and returns what stops it.
	start func() context.CancelFunc
	stop  context.CancelFunc
	// pausing pauses its FFmpeg, which runs on a context carrying it (execx.WithPausing).
	pausing *execx.Pausing
	// playing is whether a play drives it, which its idle FFmpeg that asks leaves the idle class by,
	// on a context carrying it (execx.WithPlaying; D741 §1).
	playing *execx.Playing
	// movement is when it last moved, which its run's context tells (execx.WithMoved).
	movement *movement
	// stalls, for work that reads in the node's own process, a listing or an examining, is told how
	// long its reading has not moved once that is its window (stallStillReads); nil for FFmpeg's
	// work, which execx watches.
	stalls chan time.Duration
}

func (work *heldWork) isRunning() bool { return work.stop != nil }

// isIdleBackground is idle work no play drives. It never holds its device's last free reader, unless
// the device has but the one, and other work waiting for a reader there pauses it (D750 §2, §3).
func (work *heldWork) isIdleBackground() bool { return work.isIdle && !work.isPlayDriven }

// pauses is whether waiting work, finding its device's readers taken, pauses other work reading it:
// play-driven work pauses background work (D240 §6), and work that is not idle background pauses
// idle background work (D750 §3).
func (work *heldWork) pauses(reading *heldWork) bool {
	if work.isPlayDriven {
		return !reading.isPlayDriven
	}
	return !work.isIdleBackground() && reading.isIdleBackground()
}

// isReading is whether it holds a reader of its device: running, not paused.
func (work *heldWork) isReading() bool { return work.isRunning() && !work.pausing.IsPaused() }

// workList is the work the node holds, in memory (D238 §3): each job waits until a slot of its kind
// is free and a reader of its device, and starts before the others waiting at a lower priority and,
// at one priority, before those that came after it (D234 §3). Idle background work leaves its
// device's last reader free (D750 §2). Play-driven work that finds its device's readers taken pauses
// background work reading it, and other work that is not idle background pauses the idle background
// work, which continues once there is room again (D240 §6, D750 §3). A cancel stops a running job, or
// drops a waiting one before it starts.
type workList struct {
	clock clock.Clock
	mutex sync.Mutex
	// limits are how many of each kind run at once, and how many read each device at once, as the
	// core names them; a device not named has the table's default (nodeproto.Limits). Guarded by
	// mutex.
	limits nodeproto.Limits
	// running counts running and paused alike, of which hasFreeSlot leaves out what gave way; guarded
	// by mutex.
	running  map[nodeproto.Slot]int
	held     []*heldWork // guarded by mutex: waiting and running
	arrivals int64       // guarded by mutex
	// changed is closed and replaced at each change of what runs, for work waiting to be continued.
	// Guarded by mutex.
	changed chan struct{}
	// heldBackUntil is when the hold-back the core last told ends, and heldBelow the priority below
	// which it holds work that is not play-driven (D582 §4). Guarded by mutex.
	heldBackUntil time.Time
	heldBelow     int64
	// runs counts the work started and not yet returned, so that the node, told to stop, ends only
	// after its runs have: an FFmpeg run still writing as the node's caller removes what it wrote
	// into is a run outliving its node (endRuns).
	runs sync.WaitGroup
}

func newWorkList(capacity nodeproto.Capacity, clockSource clock.Clock) *workList {
	return &workList{
		clock: clockSource, limits: nodeproto.Limits{Capacity: capacity}, running: map[nodeproto.Slot]int{},
		changed: make(chan struct{}),
	}
}

// endRuns waits until every run started has returned. Each runs on the node's lifetime and returns
// once that ends, a stalled read included, which a run leaves behind rather than waits for
// (answerUnlessStalled), so the caller waits for it only after ending that lifetime.
func (list *workList) endRuns() { list.runs.Wait() }

// setReaderLimits takes the core's limits on each device's readers, and starts what they make room
// for.
func (list *workList) setReaderLimits(limits map[string]int) {
	list.mutex.Lock()
	defer list.mutex.Unlock()
	list.limits.DeviceReaders = maps.Clone(limits)
	list.startDue()
}

// hold takes a job and starts what is due. It reports false, holding nothing, for an attempt it
// holds already: a command the core sent again. It says, as isWaiting, whether the job waits for a
// slot or a reader.
func (list *workList) hold(ctx context.Context, work heldWork) (isHeld, isWaiting bool) {
	list.mutex.Lock()
	defer list.mutex.Unlock()
	if list.find(work.token) != nil {
		return false, false
	}
	list.arrivals++
	work.arrival = list.arrivals
	work.pausing, work.playing, work.movement = &execx.Pausing{}, &execx.Playing{}, newMovement(list.clock)
	work.playing.Set(work.isPlayDriven)
	added := &work
	added.start = func() context.CancelFunc {
		runCtx, stop := context.WithCancel(execx.WithPlaying(execx.WithMeasured(
			execx.WithMoved(execx.WithPausing(ctx, added.pausing), added.movement.moved), added.movement.measured),
			added.playing))
		// A job is a unit of work of its own: a panic in its work, the node's own code reading what
		// FFmpeg said or wrote, ends that job, said to the core as crashed, and not the node, which held
		// everyone else's (the owner, 2026-10-05). Its finish and its report run guarded too.
		list.runs.Add(1)
		guard.GoCall(func() error {
			defer list.runs.Done()
			defer list.finish(added)
			ran := guard.Call(func() error { added.run(runCtx); return nil })
			if panicked, isPanic := guard.PanicOf(ran); isPanic && added.crashed != nil {
				added.crashed(fmt.Sprintf("%v\n%s", panicked.Value, panicked.Stack))
			}
			return nil
		}, func(error) {})
		return stop
	}
	list.held = append(list.held, added)
	list.yieldTo(added.token, added.takesRoomOf)
	list.startDue()
	return true, !added.isRunning()
}

// yieldTo records that the attempt of token took the room of those of tokens it holds. The caller
// holds the mutex.
func (list *workList) yieldTo(token string, tokens []string) {
	for _, yielding := range tokens {
		if work := list.find(yielding); work != nil && work.token != token && !slices.Contains(work.yieldsTo, token) {
			work.yieldsTo = append(work.yieldsTo, token)
		}
	}
}

// holdBack pauses the work below a priority, and starts none of it, for lasting
// from now by the node's own clock, replacing the hold that stood; none lifts it (D582 §4). The work
// goes on at the hold's end, which a timer on ctx, the node's lifetime, brings.
func (list *workList) holdBack(ctx context.Context, lasting time.Duration, below int64) {
	list.mutex.Lock()
	defer list.mutex.Unlock()
	list.heldBackUntil, list.heldBelow = list.clock.Now().Add(lasting), below
	list.startDue()
	if lasting <= 0 {
		return
	}
	timer := list.clock.NewTimer(lasting)
	guard.GoCall(func() error {
		defer timer.Stop()
		select {
		case <-ctx.Done():
		case <-timer.C():
			list.mutex.Lock()
			defer list.mutex.Unlock()
			list.startDue()
		}
		return nil
	}, func(error) {})
}

// mustGiveWay is whether work may not run now: held back, or its room taken by an attempt the node
// still holds. Play-driven work gives its room to nothing. The caller holds the mutex.
func (list *workList) mustGiveWay(work *heldWork) bool {
	if work.priority < list.heldBelow && list.clock.Now().Before(list.heldBackUntil) {
		return true // a played film's trickplay run too, play-driven at a background priority (D580)
	}
	if work.isPlayDriven {
		return false
	}
	work.yieldsTo = slices.DeleteFunc(work.yieldsTo, func(token string) bool { return list.find(token) == nil })
	return len(work.yieldsTo) > 0
}

// giveWay pauses the running work that must give way, which lets go of its slot and its reader until
// it goes on from where it was (continuePaused). The caller holds the mutex.
func (list *workList) giveWay(ordered []*heldWork) {
	for _, work := range ordered {
		if !work.isRunning() || work.hasGivenWay || !list.mustGiveWay(work) {
			continue
		}
		work.hasGivenWay = true
		if !work.pausing.IsPaused() {
			work.pausing.Pause()
			work.movement.pause()
		}
	}
}

// byPriority is held work, the highest priority first and, at one priority, the first to come.
func byPriority(first, second *heldWork) int {
	return cmp.Or(cmp.Compare(second.priority, first.priority), cmp.Compare(first.arrival, second.arrival))
}

// startDue pauses the running work that must give way, continues the paused work there is room for
// again, then starts each waiting job that need not give way, whose
// kind has a free slot and whose device a free reader, the highest priority first. Waiting work
// pauses the work it outranks on its device for a reader (heldWork.pauses): play-driven work the
// background work, and work that is not idle background the idle background work (D750 §3).
// Play-driven work starts even when another's play-driven work still reads there or fills its slot:
// one person's watching never waits for another's (the owner's choice, 2026-10-05 and 06, D240 §6),
// as a lower quality made for one viewer did for the whole of another's run. The caller holds the
// mutex.
func (list *workList) startDue() {
	ordered := slices.Clone(list.held)
	slices.SortFunc(ordered, byPriority)
	list.giveWay(ordered)
	list.continuePaused(ordered)
	for _, work := range ordered {
		if work.isRunning() || list.mustGiveWay(work) || (!list.hasFreeSlot(work) && !work.isPlayDriven) {
			continue
		}
		if !list.hasFreeReader(work) {
			list.pauseFor(work, ordered)
		}
		if !list.hasFreeReader(work) && !work.isPlayDriven {
			continue
		}
		list.running[work.slot]++
		work.stop = work.start()
	}
	close(list.changed)
	list.changed = make(chan struct{})
}

// continuePaused continues the paused work, by priority, whose device has a reader free again for it
// and no work waiting for one there that would pause it (heldWork.pauses), and paused work raised to
// play-driven since at once: one person's watching never waits for another's (D240 §6), and
// background work a second person came to play waited paused for the first person's play to end.
// Work that gave way goes on once it need not, and its slot is free again besides. The caller holds
// the mutex.
func (list *workList) continuePaused(ordered []*heldWork) {
	waiting := list.waitingForAReader(ordered)
	for _, work := range ordered {
		if !work.isRunning() || !work.pausing.IsPaused() || list.mustGiveWay(work) {
			continue
		}
		isWanted := slices.ContainsFunc(waiting, func(waiter *heldWork) bool {
			return waiter.device == work.device && waiter.pauses(work)
		})
		hasRoom := !isWanted && list.hasFreeReader(work)
		if work.hasGivenWay {
			hasRoom = hasRoom && list.hasFreeSlot(work)
		}
		if work.isPlayDriven || hasRoom {
			work.hasGivenWay = false
			work.pausing.Continue()
			work.movement.resume()
		}
	}
}

// waitingForAReader is the work not yet started, its slot free, that may pause work on its device for a
// reader: play-driven work, and work not idle background that need not give way (D750 §3). The caller
// holds the mutex.
func (list *workList) waitingForAReader(ordered []*heldWork) []*heldWork {
	var waiting []*heldWork
	for _, work := range ordered {
		if work.isRunning() || work.device == "" || !list.hasFreeSlot(work) {
			continue
		}
		if work.isPlayDriven || (!work.isIdleBackground() && !list.mustGiveWay(work)) {
			waiting = append(waiting, work)
		}
	}
	return waiting
}

// hasFreeSlot is whether a slot of the work's kind is free: always, for work that holds none, a listing
// or an examining, which waits only for its device's reader. Work that gave way holds none. The
// caller holds the mutex.
func (list *workList) hasFreeSlot(work *heldWork) bool {
	if work.slot == "" {
		return true
	}
	inSlot := list.running[work.slot]
	for _, other := range list.held {
		if other.slot == work.slot && other.hasGivenWay {
			inSlot--
		}
	}
	return inSlot < list.limits.SlotCount(work.slot)
}

// hasFreeReader is whether work's device has a reader free for it: always, for work that reads none.
// Idle background work leaves the last one free, for a scan, a look or a play, unless the device has
// but the one, which it may take until other work waits for it (D750 §2, §3). The caller holds the
// mutex.
func (list *workList) hasFreeReader(work *heldWork) bool {
	if work.device == "" {
		return true
	}
	limit := list.limits.ReaderCount(work.device)
	if work.isIdleBackground() && limit > 1 {
		limit--
	}
	reading := 0
	for _, other := range list.held {
		if other.device == work.device && other.isReading() {
			reading++
		}
	}
	return reading < limit
}

// pauseFor pauses the work reading waiting's device that it outranks there (heldWork.pauses), the
// lowest priority first, until there is a reader free for it. The caller holds the mutex.
func (list *workList) pauseFor(waiting *heldWork, ordered []*heldWork) {
	for _, work := range slices.Backward(ordered) {
		if list.hasFreeReader(waiting) {
			return
		}
		if work.device == waiting.device && work.isReading() && waiting.pauses(work) {
			work.pausing.Pause()
			work.movement.pause()
		}
	}
}

// waitWhilePaused waits while the work holding token is paused, for work that reads in the node's own
// process, between one file and the next, until ctx ends (D240 §6).
func (list *workList) waitWhilePaused(ctx context.Context, token string) error {
	for {
		list.mutex.Lock()
		work := list.find(token)
		isPaused := work != nil && work.pausing.IsPaused()
		changed := list.changed
		list.mutex.Unlock()
		if !isPaused {
			return nil
		}
		select {
		case <-ctx.Done():
			return fmt.Errorf("waiting to be continued: %w", ctx.Err())
		case <-changed:
		}
	}
}

// finish forgets a job whose run ended, frees its slot and starts what is due.
func (list *workList) finish(work *heldWork) {
	list.mutex.Lock()
	defer list.mutex.Unlock()
	// stop is set under the mutex once the run has begun, which may end before then.
	work.stop()
	list.running[work.slot]--
	list.remove(work.token)
	list.startDue()
}

// cancel stops a running attempt, or drops a waiting one before it starts. It reports whether the
// attempt was held.
func (list *workList) cancel(token string) bool {
	list.mutex.Lock()
	defer list.mutex.Unlock()
	work := list.find(token)
	if work == nil {
		return false
	}
	if work.isRunning() {
		work.stop()
	} else {
		list.remove(token)
		list.startDue()
	}
	return true
}

// reprioritize gives a held attempt its job's new priority, play-driven or not, and starts what is
// due: work no person waits for any more takes its place among the background work, and pauses
// nothing more (D234 §3).
func (list *workList) reprioritize(token string, priority int64, isPlayDriven bool, takesRoomOf []string) {
	list.mutex.Lock()
	defer list.mutex.Unlock()
	if work := list.find(token); work != nil {
		work.priority, work.isPlayDriven = priority, isPlayDriven
		work.playing.Set(isPlayDriven)
		list.yieldTo(token, takesRoomOf)
		list.startDue()
	}
}

// heldState is where an attempt the node holds is, and how long it has not moved.
type heldState struct {
	attempt
	isRunning, isPaused, saysHowFar bool
	sinceMoved                      time.Duration
	// fraction is how much of its whole a run has said it has done (execx.Measured), or nil.
	fraction *float64
}

// states are where the attempts the node holds are, in no order. Waiting work moves when the work
// running does, so a wait lasts only while something ahead of it moves (D233 §5); with nothing
// running, it has not moved since it was held.
func (list *workList) states() []heldState {
	list.mutex.Lock()
	defer list.mutex.Unlock()
	states := make([]heldState, 0, len(list.held))
	runningSinceMoved, isAnyRunning := time.Duration(0), false
	for _, work := range list.held {
		if work.isRunning() {
			since := work.movement.sinceMoved()
			if !isAnyRunning || since < runningSinceMoved {
				runningSinceMoved = since
			}
			isAnyRunning = true
		}
	}
	for _, work := range list.held {
		since := work.movement.sinceMoved()
		if !work.isRunning() && isAnyRunning {
			since = min(since, runningSinceMoved)
		}
		states = append(states, heldState{
			attempt: work.attempt, isRunning: work.isRunning(), isPaused: work.isRunning() && work.pausing.IsPaused(),
			saysHowFar: work.saysHowFar, sinceMoved: since, fraction: work.movement.measure(),
		})
	}
	return states
}

// stallStillReads tells each running job that reads in the node's own process, and is not paused,
// that it has stalled once it has not moved for window: its reading waits on its disk, which the
// node cannot stop (D233 §10).
func (list *workList) stallStillReads(window time.Duration) {
	list.mutex.Lock()
	defer list.mutex.Unlock()
	for _, work := range list.held {
		if work.stalls == nil || !work.isRunning() || work.pausing.IsPaused() {
			continue
		}
		if since := work.movement.sinceMoved(); since >= window {
			select {
			case work.stalls <- since:
			default:
			}
		}
	}
}

// find is the held attempt of a token, or nil. The caller holds the mutex.
func (list *workList) find(token string) *heldWork {
	for _, work := range list.held {
		if work.token == token {
			return work
		}
	}
	return nil
}

// remove forgets a held attempt. The caller holds the mutex.
func (list *workList) remove(token string) {
	list.held = slices.DeleteFunc(list.held, func(work *heldWork) bool { return work.token == token })
}
