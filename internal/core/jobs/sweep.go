// SPDX-License-Identifier: AGPL-3.0-or-later

package jobs

import (
	"context"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
)

// Sweep derives one kind's work, or part of it, from persistent.db and queues it (D231 §3): the
// queue is a cache of the work the library's state implies, so a job lost with cache.db,
// cancelled, or parked and forgotten is queued again by the next sweep. A request to queue a job
// is only a hint to run it sooner.
type Sweep = jobqueue.Sweep

// AddSweep adds a sweep. Add them before Sweeping runs.
func (queue *Queue) AddSweep(sweep Sweep) { queue.queue.AddSweep(sweep) }

// SweepUnheldRunning is the queue's own sweep, which gives back to the queue each job cache.db marks
// running that no runner holds (D540).
const SweepUnheldRunning = "unheld running jobs"

// unheldRunningSweepEvery is how often the queue looks for running jobs no runner holds: a backstop
// for a write that failed and left one so, which every request it covers waits on. Each look is one
// read of an index; five minutes bounds the wait for such a job to minutes, where it was a restart,
// and a job is given back only once two looks a minute or more apart both found it unheld
// (jobqueue.UnheldRunningGrace).
const unheldRunningSweepEvery = 5 * time.Minute

// unheldRunningSweep is the sweep of SweepUnheldRunning.
func unheldRunningSweep(queue *jobqueue.Queue[Target]) Sweep {
	return Sweep{
		Name: SweepUnheldRunning, Derive: queue.GiveBackUnheld,
		Every: func(context.Context) time.Duration { return unheldRunningSweepEvery },
	}
}

// RequestSweeps asks for the named sweeps to run soon, or all of them when none is named: after
// an identification pass, and whenever a destination comes back, which the queue asks itself.
func (queue *Queue) RequestSweeps(names ...string) { queue.queue.RequestSweeps(names...) }

// RunSweeps runs the named sweeps now, or all of them, and says how many jobs they queued.
func (queue *Queue) RunSweeps(ctx context.Context, names ...string) int {
	return queue.queue.RunSweeps(ctx, names...)
}

// SweepCheckEvery is how often the sweeping loop looks for a sweep whose interval has passed: a
// bound on how late one runs, not a choice about how often work is derived. No sweep's interval is
// shorter, or it would run only this often: the follow-ups of scans, asked for every ten seconds,
// ran once a minute while this was a minute (staging's walk, 2026-12-10); the core's assembly
// holds its sweeps to it, TestSweeps_NoneIsAskedForMoreOftenThanTheLoopLooks.
const SweepCheckEvery = 10 * time.Second

// Sweeping runs every sweep at start, each again on its own timer, looked for every
// SweepCheckEvery, and those asked for, until ctx ends (D231 §3).
func (queue *Queue) Sweeping(ctx context.Context) {
	ticker := time.NewTicker(SweepCheckEvery)
	defer ticker.Stop()
	queue.queue.Sweeping(ctx, ticker.C)
}

// CancelWhere cancels every queued and running job that match says is the work of what is being
// retired (D231 §7, §9): a root's, a node's or a deleted library's. It says how many it cancelled.
func (queue *Queue) CancelWhere(
	ctx context.Context, match func(target Target, destination Destination) bool,
) (int, error) {
	return queue.queue.CancelWhere(ctx, func(row jobqueue.Row[Target]) bool {
		return match(row.Target, row.Destination)
	})
}

// CancelMatching cancels kind's queued and running jobs on target whose arguments match says: a
// run of chunks a seek went far past (D250 §5). It says how many it cancelled.
func (queue *Queue) CancelMatching(
	ctx context.Context, kind Kind, target Target, match func(argsJSON string) bool,
) (int, error) {
	return queue.queue.CancelOpenOf(ctx, kind, target, func(row jobqueue.Row[Target]) bool {
		return match(row.ArgsJSON)
	})
}

// Forget drops a retired destination: its work was cancelled, and nothing brings it back.
func (queue *Queue) Forget(destination Destination) { queue.queue.Forget(destination) }

// RetiredWork is what a retire took out of the library (D231 §7): the items, files, streams and
// fetched subtitles whose jobs end, and the destinations nothing brings back.
type RetiredWork struct {
	ItemIDs            []int64
	FileIDs            []int64
	StreamIDs          []int64
	FetchedSubtitleIDs []int64
	// Destinations are the retired roots and the disks mounted inside them, and a retired node's
	// own and its prepared directory's.
	Destinations []Destination
}

// CancelRetired cancels every queued, parked and running job of what a retire took out, by its
// target or by the destination it waits on, then forgets those destinations. It says how many
// jobs it cancelled.
func (queue *Queue) CancelRetired(ctx context.Context, work RetiredWork) (int, error) {
	items, files := setOf(work.ItemIDs), setOf(work.FileIDs)
	streams, fetchedSubtitles := setOf(work.StreamIDs), setOf(work.FetchedSubtitleIDs)
	destinations := setOf(work.Destinations)
	cancelled, err := queue.CancelWhere(ctx, func(target Target, destination Destination) bool {
		return items[target.ItemID] || files[target.FileID] || streams[target.StreamID] ||
			fetchedSubtitles[target.FetchedSubtitleID] || destinations[destination]
	})
	if err != nil {
		return cancelled, err
	}
	for _, destination := range work.Destinations {
		queue.Forget(destination)
	}
	return cancelled, nil
}

// setOf is the set of values, never holding the zero value, which is a target's unset column.
func setOf[V comparable](values []V) map[V]bool {
	set := make(map[V]bool, len(values))
	var zero V
	for _, value := range values {
		if value != zero {
			set[value] = true
		}
	}
	return set
}
