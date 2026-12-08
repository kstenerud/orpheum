// SPDX-License-Identifier: AGPL-3.0-or-later

package jobqueue_test

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue/jobqueuetest"
)

func TestRunDue_ADestinationThatAwaitsASignalIsNeverProbedAndResumesWhenUnparked(t *testing.T) {
	t.Parallel()
	jobs := newFixtureWith(t, jobqueue.Config{Random: jobqueuetest.Unjittered(), PersonsRequestPriority: 20})
	jobs.enqueue(t, jobqueue.Request[target]{Kind: kindFetch, Target: "a", Destination: "node"})
	var ran []target
	isConnected := false
	runner := jobs.queue.NewRunner(kindFetch, func(_ context.Context, job jobqueue.Job[target]) error {
		ran = append(ran, job.Target)
		if !isConnected {
			return jobqueue.Park(jobqueue.Parking{Destination: "node", Reason: "not connected", AwaitsSignal: true},
				errors.New("not connected"))
		}
		return nil
	})
	jobs.runDue(t, runner)
	jobs.enqueue(t, jobqueue.Request[target]{Kind: kindFetch, Target: "a", Priority: 20})
	jobs.clock.Advance(2 * time.Hour)
	jobs.runDue(t, runner)
	if len(ran) != 1 {
		t.Fatalf("ran %q; a destination that only a signal brings back is never probed", ran)
	}
	isConnected = true
	jobs.queue.Unpark(t.Context(), "node")
	jobs.runDue(t, runner)
	if row := jobs.row(t, "a"); len(ran) != 2 || row.State != jobqueue.StateDone || row.AttemptCount != 1 {
		t.Errorf("after the signal: ran %q, the job %s after %d attempts; want it run once more and done after 1",
			ran, row.State, row.AttemptCount)
	}
}

// A node's hello while another job has its destination parked: a handler that looked before the
// hello and parks after it must not wait for a hello that has already come.
func TestRunDue_ASignalToAParkedDestinationAnswersAParkingThatLookedBeforeIt(t *testing.T) {
	t.Parallel()
	jobs := newFixtureWith(t, jobqueue.Config{Random: jobqueuetest.Unjittered()})
	jobs.enqueue(t, jobqueue.Request[target]{Kind: kindFetch, Target: "a", Destination: "node"})
	awaited := jobqueue.Parking{Destination: "node", Reason: "not connected", AwaitsSignal: true}
	runs := 0
	runner := jobs.queue.NewRunner(kindFetch, func(ctx context.Context, _ jobqueue.Job[target]) error {
		runs++
		if runs > 1 {
			return nil
		}
		// Another job parks the destination, and the hello unparks it, while this handler runs.
		jobs.queue.Park(ctx, awaited)
		jobs.queue.Unpark(ctx, "node")
		return jobqueue.Park(awaited, errors.New("not connected"))
	})
	jobs.runDue(t, runner)
	jobs.runDue(t, runner)
	if row := jobs.row(t, "a"); runs != 2 || row.State != jobqueue.StateDone {
		t.Errorf("ran %d times, the job %s; want it run again and done, the signal having come after its look",
			runs, row.State)
	}
}

// A core's start: every node awaits its hello, and each kind's runner looks at the node and finds
// it not connected. The hello comes, and only then do they park. One signal answers every parking
// that looked before it, however many (race A of core-node-handoff-2026-12-08: the second parker
// waited for a hello that had already come, and the node's work stopped until it restarted).
func TestRunDue_OneSignalAnswersEveryParkingThatLookedBeforeIt(t *testing.T) {
	t.Parallel()
	for _, parkers := range []int{2, 3} {
		t.Run(fmt.Sprintf("%d parkers", parkers), func(t *testing.T) {
			t.Parallel()
			jobs := newFixtureWith(t, jobqueue.Config{Random: jobqueuetest.Unjittered()})
			runners := parkersThatLookBeforeOneSignal(t, jobs, parkers)
			jobs.runDue(t, runners[0])
			for _, runner := range runners {
				jobs.runDue(t, runner)
			}
			for each := range parkers {
				if row := jobs.row(t, target(fmt.Sprintf("kind %d", each))); row.State != jobqueue.StateDone {
					t.Errorf("parker %d of %d is %s on %q; want it done, the hello having come after its look",
						each+1, parkers, row.State, row.Destination)
				}
			}
			if state, isParked := jobs.queue.DestinationState("node"); isParked {
				t.Errorf("the node is connected and still parked: %+v", state)
			}
		})
	}
}

// parkersThatLookBeforeOneSignal are the runners of parkers kinds of job, one job each, on "node".
// The first run of each handler looks and finds the node not connected; before it parks, the next
// kind's handler runs and looks too, and after the last has looked, the node is signalled. A run
// after that finds the node connected.
func parkersThatLookBeforeOneSignal(t *testing.T, jobs fixture, parkers int) []*jobqueue.Runner[target] {
	t.Helper()
	awaited := jobqueue.Parking{Destination: "node", Reason: "not connected", AwaitsSignal: true}
	isConnected := false
	runners := make([]*jobqueue.Runner[target], parkers)
	for each := range parkers {
		kind := jobqueue.Kind(fmt.Sprintf("kind %d", each))
		jobs.enqueue(t, jobqueue.Request[target]{Kind: kind, Target: target(kind), Destination: "node"})
		runners[each] = jobs.queue.NewRunner(kind, func(ctx context.Context, _ jobqueue.Job[target]) error {
			if isConnected {
				return nil
			}
			if next := each + 1; next < parkers {
				if err := runners[next].RunDue(ctx); err != nil {
					t.Error(err)
				}
			} else {
				isConnected = true
				jobs.queue.Unpark(ctx, "node")
			}
			return jobqueue.Park(awaited, errors.New("not connected"))
		})
	}
	return runners
}

// Every order of two handlers' looks and parkings and one signal: a look that finds the
// destination down (before the signal) parks it after; one that finds it up (after the signal) does
// not. The destination is up at the end, so no order may leave it parked.
func TestParkAfter_NoOrderOfTwoLooksOneSignalAndTwoParkingsLeavesAParkingWaiting(t *testing.T) {
	t.Parallel()
	steps := []string{"look 1", "look 2", "signal", "park 1", "park 2"}
	orders := 0
	for _, order := range permutations(steps) {
		if slices.Index(order, "park 1") < slices.Index(order, "look 1") ||
			slices.Index(order, "park 2") < slices.Index(order, "look 2") {
			continue // a handler parks only after it looked
		}
		orders++
		jobs := newFixtureWith(t, jobqueue.Config{Random: jobqueuetest.Unjittered()})
		ctx := t.Context()
		awaited := jobqueue.Parking{Destination: "node", Reason: "not connected", AwaitsSignal: true}
		isUp := false
		looks := map[string]jobqueue.Look{}
		foundDown := map[string]bool{}
		for _, step := range order {
			handler := step[len(step)-1:]
			switch {
			case step == "signal":
				isUp = true
				jobs.queue.Unpark(ctx, "node")
			case strings.HasPrefix(step, "look"):
				looks[handler], foundDown[handler] = jobs.queue.Look(), !isUp
			case foundDown[handler]:
				jobs.queue.ParkAfter(ctx, awaited, looks[handler])
			}
		}
		if state, isParked := jobs.queue.DestinationState("node"); isParked {
			t.Errorf("in the order %q the destination is up and still parked (%+v): a parking waits for a "+
				"signal that has already come", order, state)
		}
	}
	if orders != 30 {
		t.Errorf("tried %d orders; want the 30 in which each handler parks after it looks", orders)
	}
}

// permutations are every order of steps.
func permutations(steps []string) [][]string {
	if len(steps) <= 1 {
		return [][]string{slices.Clone(steps)}
	}
	var all [][]string
	for each, first := range steps {
		rest := slices.Concat(steps[:each], steps[each+1:])
		for _, order := range permutations(rest) {
			all = append(all, append([]string{first}, order...))
		}
	}
	return all
}

// A signal answers only the parkings that looked before it: one that looked after it found the
// destination down again, and waits for the next (race C of core-node-handoff-2026-12-08: an old
// signal cancelled a later parking, and the work ran again against a destination still down).
func TestParkAfter_ASignalBeforeTheLookAnswersNothingTheLookFound(t *testing.T) {
	t.Parallel()
	jobs := newFixtureWith(t, jobqueue.Config{Random: jobqueuetest.Unjittered()})
	ctx := t.Context()
	awaited := jobqueue.Parking{Destination: host, Reason: "the key was refused", AwaitsSignal: true}
	jobs.queue.Unpark(ctx, host)
	jobs.queue.Park(ctx, awaited)
	if _, isParked := jobs.queue.DestinationState(host); !isParked {
		t.Error("a parking that looked after the last signal was answered by it; want it parked")
	}
	look := jobs.queue.Look()
	jobs.queue.Unpark(ctx, host)
	jobs.queue.Unpark(ctx, "another host")
	jobs.queue.ParkAfter(ctx, awaited, look)
	if _, isParked := jobs.queue.DestinationState(host); isParked {
		t.Error("a parking that looked before a signal was not answered by it; want it not parked")
	}
	jobs.queue.ParkAfter(ctx, awaited, jobs.queue.Look())
	jobs.queue.Unpark(ctx, "another host")
	jobs.queue.ParkAfter(ctx, awaited, look)
	if _, isParked := jobs.queue.DestinationState(host); !isParked {
		t.Error("another destination's signal answered a parking of this one; want it parked")
	}
}

// errFull is the tests' storage out of room.
var errFull = errors.New("database or disk is full")
