// SPDX-License-Identifier: AGPL-3.0-or-later

package jobqueue

import (
	"context"
	"errors"
	"slices"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/backoff"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Destination names what a job needs that can be down: a host, a machine, a disk (D231 §5). The
// queue treats it as a name, kept beside a job's target; "" is a job that needs nothing that parks.
type Destination string

// Parking is a destination found down: the failure said nothing about the job's own item.
type Parking struct {
	Destination Destination
	// Reason is why, in a person's words: "unreachable", "the key was refused", "not connected".
	Reason string
	// Since is when it went down, when the failure knows better than now (a node last heard at
	// 14:02); zero is now.
	Since time.Time
	// ProbeAt is when to look again, when the destination named the time itself (a Retry-After);
	// zero is the next step of the probe back-off.
	ProbeAt time.Time
	// AwaitsSignal is a destination no probe can bring back: only Queue.Unpark does, when
	// something outside the queue sees it return (a node's hello, a scan finding a root, a key
	// changed, room made).
	AwaitsSignal bool
	// IsProbeFailure is a failure that was the destination's probe: a person's synchronous call to a
	// parked host counts as one (D231 §6). The queue knows its own probes; a caller outside a job
	// says so here.
	IsProbeFailure bool
	// IsBackPressure is a destination with no room now rather than one that failed: a node's
	// window of work for a disk or a slot is full, and the next to finish makes room. Parked and
	// brought back as often as its work comes and goes, it is logged at debug, not as an outage:
	// a scan's reads logged it twice a second (staging, 2026-10-16).
	IsBackPressure bool
}

// DestinationState is a parked destination, as a person is shown it (D231 §12).
type DestinationState struct {
	Destination Destination
	Reason      string
	Since       time.Time
	// NextProbeAt is when it is looked at next; zero when only a signal brings it back.
	NextProbeAt  time.Time
	AwaitsSignal bool
	// IsProbing is whether its probe is running now.
	IsProbing bool
}

// ProbePolicy is what the queue reads when a destination parks: how long before its first probe,
// after which each waits twice as long, and the longest any waits. Each wait is jittered as a
// retry's is.
type ProbePolicy interface {
	FirstProbeDelay(ctx context.Context) (time.Duration, error)
	LongestProbeDelay(ctx context.Context) (time.Duration, error)
}

// The probe back-off a queue given no ProbePolicy keeps, and one whose policy cannot be read falls
// back to: 30 s doubling to an hour, D231 §6's. They are fixed here, not settings: this package
// knows none, and a program sets its own back-off through ProbePolicy (Orpheum's are
// destinationFirstProbeDelaySeconds and destinationLongestProbeDelaySeconds).
const (
	FirstProbeDelay   = 30 * time.Second
	LongestProbeDelay = time.Hour
)

// parkedDestination is one parked destination's state and how far its probes have backed off.
type parkedDestination struct {
	state     DestinationState
	probeStep int64
	// isBackPressure is a destination parked for want of room, not for a failure (Parking).
	isBackPressure bool
	// lastProber is the job whose probe failed last, and proberFailures how many of the
	// destination's probes in a row it failed (D531).
	lastProber     int64
	proberFailures int
	// isPersonsLook is a probe a person asked for (ProbeNow) not yet begun, and isProbePersons
	// that the probe running is one: its failure passes no job over (D531 §1).
	isPersonsLook  bool
	isProbePersons bool
}

// ProbeFailuresThatAreTheJobs is how many of its destination's probes in a row one job fails,
// with no other job to probe it, before its failure is taken as its own and the destination as up
// (D531 §2): a request the host answers wrongly every time, which no other request is asked.
const ProbeFailuresThatAreTheJobs = 3

// destinations are the parked destinations, held in memory: after a restart, the first job for
// each probes it again (D231 §6).
type destinations struct {
	mutex    sync.Mutex
	parkedBy map[Destination]*parkedDestination // guarded by mutex
	// failedAlone are the jobs whose failed probe of a destination another job's probe showed
	// their own, by finding it up (D531 §3), each with that destination: their answers park it
	// nothing again, and a parking on any other is a parking as any job's is (D531, amended
	// 2026-11-28). Guarded by mutex; a job leaves it when it succeeds, and the set ends with the
	// program.
	failedAlone map[failedAloneOn]bool
	// signals counts every signal (Unpark) the queue has given, and lastSignalOf is, for each
	// destination signalled, the count its last signal made: that destination's generation, which
	// only grows. A signal is never taken: it answers every parking that looked before it (Look).
	// Guarded by mutex.
	signals      uint64
	lastSignalOf map[Destination]uint64
}

// Look is what a handler had seen of the destinations' signals when it looked at what it needs:
// the queue's count of signals then (Queue.Look). A parking that awaits a signal is answered at
// once, not parked, when its destination has been signalled since its look, however many other
// parkings the same signal answers: the destination came back after the look that found it down,
// and nothing may signal it again (D540; races A and C of core-node-handoff-2026-12-08). The zero
// Look is one taken before any signal: every signal its destination ever had answers it, so a
// caller that took none may try its work once more needlessly, and never waits for a signal that
// has already come.
type Look struct {
	signals uint64
}

// Look is the destinations' signals as they are now, for a caller outside a job to take before it
// looks at a destination it may then park (ParkAfter). A job's is taken for it as it is claimed, or
// its outcome taken, before its handler looks at anything.
func (queue *Queue[T]) Look() Look {
	queue.destinations.mutex.Lock()
	defer queue.destinations.mutex.Unlock()
	return Look{signals: queue.destinations.signals}
}

// failedAloneOn is a job and the destination on which it was shown to fail alone.
type failedAloneOn struct {
	job         int64
	destination Destination
}

// probeContextKey carries, in a handler's context, the destination its job is the probe of.
type probeContextKey struct{}

// ProbeOf is the destination a running job is the probe of, if it is one: a provider asked by the
// probe lets it through to a host it otherwise answers is parked.
func ProbeOf(ctx context.Context) (Destination, bool) {
	destination, isProbe := ctx.Value(probeContextKey{}).(Destination)
	return destination, isProbe
}

// jobContextKey marks a context as a running job's.
type jobContextKey struct{}

// IsInJob is whether ctx is a running job's: the queue records what the job's answer says of its
// destination, so a provider asked from a job leaves the destination's state to it.
func IsInJob(ctx context.Context) bool {
	_, inJob := ctx.Value(jobContextKey{}).(bool)
	return inJob
}

// Park marks a destination down, or, if it is down, notes the failure, for a caller that found it
// so by a look just now: ParkAfter, with a Look taken at the call. A failed probe backs the next
// one off a step and says why it is down now; any other failure of a parked destination (a job that
// ran before it was parked, or one that names none) changes nothing of how it comes back, unless it
// names a later time to look. It wakes nothing: parked work waits.
func (queue *Queue[T]) Park(ctx context.Context, parking Parking) {
	queue.ParkAfter(ctx, parking, queue.Look())
}

// ParkAfter is Park of a parking its caller found by a look taken at look: one that awaits a
// signal, whose destination is not parked and has been signalled since look, is that signal's to
// answer: the destination is not parked, and its work is tried again at once (D540). A signal given
// before look answers nothing the look found.
func (queue *Queue[T]) ParkAfter(ctx context.Context, parking Parking, look Look) {
	if parking.Destination == "" {
		return
	}
	now := queue.clock.Now()
	queue.destinations.mutex.Lock()
	parked, isParked := queue.destinations.parkedBy[parking.Destination]
	if !isParked && queue.isSignalledSince(parking, look) {
		queue.destinations.mutex.Unlock()
		queue.logger.DebugContext(ctx, "a destination's signal came before its parking; its work goes on",
			slogx.EventKey, "destinationSignalBeforeParking",
			"destination", parking.Destination, "reason", parking.Reason)
		queue.Wake()
		return
	}
	defer queue.destinations.mutex.Unlock()
	if isParked && !parking.IsProbeFailure {
		if !parked.state.AwaitsSignal && parking.ProbeAt.After(parked.state.NextProbeAt) {
			parked.state.NextProbeAt = parking.ProbeAt
		}
		return
	}
	if !isParked {
		parked = &parkedDestination{state: DestinationState{
			Destination: parking.Destination, Since: parking.Since,
		}}
		if parked.state.Since.IsZero() {
			parked.state.Since = now
		}
		queue.destinations.parkedBy[parking.Destination] = parked
		parked.isBackPressure = parking.IsBackPressure
		if parking.IsBackPressure {
			queue.logger.DebugContext(ctx, "a destination has no room; its work waits",
				slogx.EventKey, "destinationFull", "destination",
				parking.Destination, "reason", parking.Reason)
		} else {
			queue.logger.WarnContext(ctx, "a destination is down; its work waits",
				slogx.EventKey, "destinationDown", "destination", parking.Destination,
				"reason", parking.Reason)
		}
	} else {
		parked.probeStep++ // a failed probe
		parked.state.IsProbing = false
	}
	parked.state.Reason, parked.state.AwaitsSignal = parking.Reason, parking.AwaitsSignal
	switch {
	case parking.AwaitsSignal:
		parked.state.NextProbeAt, parked.state.IsProbing = time.Time{}, false
	case !parking.ProbeAt.IsZero():
		parked.state.NextProbeAt = parking.ProbeAt
	default:
		parked.state.NextProbeAt = now.Add(queue.jittered(ctx, queue.probeDelay(ctx, parked.probeStep)))
	}
}

// probeDelay is the wait before a destination's probe at a step of its back-off, as the queue's
// ProbePolicy says.
func (queue *Queue[T]) probeDelay(ctx context.Context, step int64) time.Duration {
	first, longest := FirstProbeDelay, LongestProbeDelay
	if queue.probes != nil {
		readFirst, firstErr := queue.probes.FirstProbeDelay(ctx)
		readLongest, longestErr := queue.probes.LongestProbeDelay(ctx)
		if err := errors.Join(firstErr, longestErr); err != nil {
			queue.logger.WarnContext(ctx, "could not read the probe back-off; keeping 30 s to an hour",
				slogx.EventKey, "probeBackoffReadFailed", "err", err)
		} else {
			first, longest = readFirst, max(readLongest, readFirst)
		}
	}
	return backoff.Doubled(first, longest, step)
}

// isSignalledSince is whether a parking that awaits a signal is answered by one given to its
// destination after look. It takes nothing: every other parking that looked before the same signal
// is answered by it too. Its caller holds the destinations' mutex.
func (queue *Queue[T]) isSignalledSince(parking Parking, look Look) bool {
	return parking.AwaitsSignal && queue.destinations.lastSignalOf[parking.Destination] > look.signals
}

// Unpark marks a destination up and wakes every runner, so its work resumes, highest priority
// first. One that was down asks for every sweep too, so work lost while it was down is derived again
// (D231 §3); one that only had no room lost nothing, since its jobs waited in the queue, and asks for
// none: a node frees a slot every few seconds. The signal is the destination's next generation,
// whether it was parked or not: it answers every parking that awaits one and comes after it, from
// a handler that looked before the signal (Look, D540).
func (queue *Queue[T]) Unpark(ctx context.Context, destination Destination) {
	queue.destinations.mutex.Lock()
	parked, wasParked := queue.destinations.parkedBy[destination]
	delete(queue.destinations.parkedBy, destination)
	if destination != "" {
		// For a parked destination too: a handler that looked before this signal may park after it,
		// and without it would wait for one that has already come.
		queue.destinations.signals++
		queue.destinations.lastSignalOf[destination] = queue.destinations.signals
	}
	queue.destinations.mutex.Unlock()
	if wasParked {
		queue.Wake()
		if parked.isBackPressure {
			queue.logger.DebugContext(ctx, "a destination has room; its work resumes",
				slogx.EventKey, "destinationRoomAgain", "destination", destination)
			return
		}
		queue.logger.InfoContext(ctx, "a destination is back; its work resumes",
			slogx.EventKey, "destinationBack", "destination", destination)
		queue.RequestSweeps()
	}
}

// Forget drops a destination the program retired (D231 §7): it is not back, and nothing waits
// for it, since its work was cancelled.
func (queue *Queue[T]) Forget(destination Destination) {
	queue.destinations.mutex.Lock()
	defer queue.destinations.mutex.Unlock()
	delete(queue.destinations.parkedBy, destination)
	delete(queue.destinations.lastSignalOf, destination)
}

// ProbeNow looks at a parked destination at once, for a person waiting on its work (D231 §6): its
// next probe is due now. One that only a signal brings back is left to it.
func (queue *Queue[T]) ProbeNow(destination Destination) {
	queue.destinations.mutex.Lock()
	parked, isParked := queue.destinations.parkedBy[destination]
	isDue := isParked && !parked.state.AwaitsSignal
	if isDue {
		parked.state.NextProbeAt = queue.clock.Now()
		parked.isPersonsLook = true
	}
	queue.destinations.mutex.Unlock()
	if isDue {
		queue.Wake()
	}
}

// DestinationState is a destination's state, and whether it is parked.
func (queue *Queue[T]) DestinationState(destination Destination) (DestinationState, bool) {
	queue.destinations.mutex.Lock()
	defer queue.destinations.mutex.Unlock()
	parked, isParked := queue.destinations.parkedBy[destination]
	if !isParked {
		return DestinationState{}, false
	}
	return parked.state, true
}

// ParkedDestinations are every parked destination, by name.
func (queue *Queue[T]) ParkedDestinations() []DestinationState {
	queue.destinations.mutex.Lock()
	defer queue.destinations.mutex.Unlock()
	states := make([]DestinationState, 0, len(queue.destinations.parkedBy))
	for _, parked := range queue.destinations.parkedBy {
		states = append(states, parked.state)
	}
	slices.SortFunc(states, func(one, other DestinationState) int {
		return compareDestinations(one.Destination, other.Destination)
	})
	return states
}

func compareDestinations(one, other Destination) int {
	switch {
	case one < other:
		return -1
	case one > other:
		return 1
	}
	return 0
}

// unclaimable are the destinations a claim passes over at now: every parked one whose probe is
// not due, or is running, or that only a signal brings back.
func (queue *Queue[T]) unclaimable(now time.Time) []Destination {
	queue.destinations.mutex.Lock()
	defer queue.destinations.mutex.Unlock()
	var parked []Destination
	for destination, state := range queue.destinations.parkedBy {
		if !isProbeDue(state.state, now) {
			parked = append(parked, destination)
		}
	}
	slices.SortFunc(parked, compareDestinations)
	return parked
}

func isProbeDue(state DestinationState, now time.Time) bool {
	return !state.AwaitsSignal && !state.IsProbing && !now.Before(state.NextProbeAt)
}

// beginProbe makes a claimed job its parked destination's probe, if its probe is due: the one job
// that looks at it. It says whether the job is the probe.
func (queue *Queue[T]) beginProbe(destination Destination, now time.Time) bool {
	queue.destinations.mutex.Lock()
	defer queue.destinations.mutex.Unlock()
	parked, isParked := queue.destinations.parkedBy[destination]
	if !isParked || !isProbeDue(parked.state, now) {
		return false
	}
	parked.state.IsProbing = true
	parked.isProbePersons, parked.isPersonsLook = parked.isPersonsLook, false
	return true
}

// endProbeUnanswered ends a probe whose job said nothing of its destination (its tool failed):
// the next probe is at the same step of the back-off, from now.
func (queue *Queue[T]) endProbeUnanswered(ctx context.Context, destination Destination) {
	queue.destinations.mutex.Lock()
	defer queue.destinations.mutex.Unlock()
	parked, isParked := queue.destinations.parkedBy[destination]
	if !isParked || !parked.state.IsProbing {
		return
	}
	parked.state.IsProbing = false
	parked.state.NextProbeAt = queue.clock.Now().Add(queue.jittered(ctx, queue.probeDelay(ctx, parked.probeStep)))
}

// probeFailedBy notes that job's probe of destination failed, and says how many of its probes in
// a row that job has failed (D531 §2). A different job's failure starts the count again; a look a
// person asked for counts nothing, being the person's and not the back-off's (D531 §1).
func (queue *Queue[T]) probeFailedBy(destination Destination, job int64) int {
	queue.destinations.mutex.Lock()
	defer queue.destinations.mutex.Unlock()
	parked, isParked := queue.destinations.parkedBy[destination]
	if !isParked || parked.isProbePersons {
		return 0
	}
	if parked.lastProber != job {
		parked.lastProber, parked.proberFailures = job, 0
	}
	parked.proberFailures++
	return parked.proberFailures
}

// probeFoundUp notes that job's probe found destination up: a different job whose probe of it
// failed last failed alone (D531 §3).
func (queue *Queue[T]) probeFoundUp(destination Destination, job int64) {
	queue.destinations.mutex.Lock()
	defer queue.destinations.mutex.Unlock()
	parked, isParked := queue.destinations.parkedBy[destination]
	if isParked && parked.lastProber != 0 && parked.lastProber != job {
		queue.destinations.failedAlone[failedAloneOn{job: parked.lastProber, destination: destination}] = true
	}
}

// hasFailedAlone is whether another job's probe of destination showed job's failure there its
// own (D531 §3): a mark earned on one destination says nothing of the job's parking on another.
func (queue *Queue[T]) hasFailedAlone(job int64, destination Destination) bool {
	queue.destinations.mutex.Lock()
	defer queue.destinations.mutex.Unlock()
	return queue.destinations.failedAlone[failedAloneOn{job: job, destination: destination}]
}

// succeeded forgets that a job failed alone, on every destination, once it succeeds.
func (queue *Queue[T]) succeeded(job int64) {
	queue.destinations.mutex.Lock()
	defer queue.destinations.mutex.Unlock()
	for key := range queue.destinations.failedAlone {
		if key.job == job {
			delete(queue.destinations.failedAlone, key)
		}
	}
}

// probedLast are the jobs whose probe of a parked destination failed last, for a claim to pass
// over while another is due (D531 §1).
func (queue *Queue[T]) probedLast() []int64 {
	queue.destinations.mutex.Lock()
	defer queue.destinations.mutex.Unlock()
	var jobs []int64
	for _, parked := range queue.destinations.parkedBy {
		if parked.lastProber != 0 {
			jobs = append(jobs, parked.lastProber)
		}
	}
	slices.Sort(jobs)
	return jobs
}

// isParked is whether a destination is parked.
func (queue *Queue[T]) isParked(destination Destination) bool {
	_, isParked := queue.DestinationState(destination)
	return isParked
}
