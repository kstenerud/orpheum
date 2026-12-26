// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"context"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// blockingWork is artwork work that says when it starts, then runs until release is closed or its
// context ends, and says which.
type blockingWork struct {
	started chan int64
	ended   chan error
	release chan struct{}
}

func newBlockingWork() blockingWork {
	return blockingWork{started: make(chan int64, 8), ended: make(chan error, 8), release: make(chan struct{})}
}

func (blocking blockingWork) held(jobID, priority int64) heldWork {
	held := attempt{jobID: jobID, token: tokenOf(jobID)}
	return heldWork{attempt: held, priority: priority, slot: nodeproto.SlotArtwork, run: func(ctx context.Context) {
		blocking.started <- jobID
		select {
		case <-blocking.release:
			blocking.ended <- nil
		case <-ctx.Done():
			blocking.ended <- ctx.Err()
		}
	}}
}

// heldAt is the clock a test's work list counts movement by, standing still unless the test moves it.
func heldAt() *clocktest.Fake {
	return clocktest.NewFake(time.Date(2026, 10, 3, 12, 0, 0, 0, time.UTC))
}

// tokenOf is the attempt token the tests give job jobID's one attempt.
func tokenOf(jobID int64) string { return "attempt-" + strconv.FormatInt(jobID, 10) }

func TestWorkList_ACancelledWaitingJobNeverStartsAndARunningOneStops(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{}, heldAt())
	blocking := newBlockingWork()
	if list.cancel(tokenOf(5)) {
		t.Error("cancelling job 5, which the node does not hold, said it was held")
	}
	if isHeld, isWaiting := list.hold(t.Context(), blocking.held(6, 0)); !isHeld || isWaiting {
		t.Fatalf("job 6, alone in the artwork slot, was held %v and waiting %v; want held and running",
			isHeld, isWaiting)
	}
	if started := testutil.Receive(t, blocking.started, "job 6's start"); started != 6 {
		t.Fatalf("job %d started, want 6", started)
	}
	if _, isWaiting := list.hold(t.Context(), blocking.held(5, 0)); !isWaiting {
		t.Fatal("job 5, behind job 6 in the one artwork slot, did not wait")
	}
	if !list.cancel(tokenOf(5)) {
		t.Error("cancelling waiting job 5 said the node did not hold it")
	}
	if !list.cancel(tokenOf(6)) {
		t.Error("cancelling running job 6 said the node did not hold it")
	}
	if err := testutil.Receive(t, blocking.ended, "job 6's end"); err == nil {
		t.Error("cancelling running job 6 did not stop it")
	}
	// Job 5 was dropped before it started: the slot job 6 freed is taken by the next job held.
	list.hold(t.Context(), blocking.held(7, 0))
	if started := testutil.Receive(t, blocking.started, "the next start"); started != 7 {
		t.Errorf("job %d started once job 6 stopped, want 7: cancelled job 5 never starts", started)
	}
	close(blocking.release)
}

// What waits for a slot starts the highest priority first and, at one priority, the first to come
// (D234 §3); a job held already, sent again, is not held twice.
func TestWorkList_StartsWhatWaitsByPriorityThenArrivalAndHoldsAJobOnce(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{}, heldAt())
	blocking := newBlockingWork()
	list.hold(t.Context(), blocking.held(1, 0))
	testutil.Receive(t, blocking.started, "job 1's start")
	for _, waiting := range []struct{ jobID, priority int64 }{{2, 0}, {3, 1000}, {4, 20}, {5, 1000}} {
		if _, isWaiting := list.hold(t.Context(), blocking.held(waiting.jobID, waiting.priority)); !isWaiting {
			t.Fatalf("job %d did not wait behind job 1", waiting.jobID)
		}
	}
	if isHeld, _ := list.hold(t.Context(), blocking.held(3, 1000)); isHeld {
		t.Error("job 3, sent again, was held a second time")
	}
	close(blocking.release)
	var order []int64
	for range 5 {
		if err := testutil.Receive(t, blocking.ended, "a job's end"); err != nil {
			t.Errorf("a job ended %v, want released", err)
		}
		if len(order) < 4 {
			order = append(order, testutil.Receive(t, blocking.started, "the next start"))
		}
	}
	want := []int64{3, 5, 4, 2}
	if len(order) != len(want) || order[0] != 3 || order[1] != 5 || order[2] != 4 || order[3] != 2 {
		t.Errorf("the waiting jobs started in the order %v, want %v", order, want)
	}
}

// onDevice is blocking work in slot that reads device, play-driven or not.
func (blocking blockingWork) onDevice(jobID int64, slot nodeproto.Slot, device string, isPlayDriven bool) heldWork {
	work := blocking.held(jobID, 0)
	work.slot, work.device, work.isPlayDriven = slot, device, isPlayDriven
	if isPlayDriven {
		work.priority = 1000
	}
	return work
}

// stateOf is where the attempt of job jobID is in the list: "waiting", "running" or "paused".
func stateOf(list *workList, jobID int64) string {
	for _, state := range list.states() {
		if state.jobID != jobID {
			continue
		}
		switch {
		case state.isPaused:
			return "paused"
		case state.isRunning:
			return "running"
		}
		return "waiting"
	}
	return "gone"
}

// A device's readers are bounded by its limit, one when the core named none: background work on a
// taken device waits, while work on another device or reading none runs (D240 §5).
func TestWorkList_ADevicesReadersAreBoundedByItsLimit(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{EncodeSlotCount: 1, RemuxSlotCount: 1}, heldAt())
	blocking := newBlockingWork()
	list.hold(t.Context(), blocking.onDevice(1, nodeproto.SlotReadThrough, "zfs:tank", false))
	testutil.Receive(t, blocking.started, "job 1's start")
	list.hold(t.Context(), blocking.onDevice(2, nodeproto.SlotExtract, "zfs:tank", false))
	list.hold(t.Context(), blocking.onDevice(3, nodeproto.SlotRemux, "disk:sda", false))
	testutil.Receive(t, blocking.started, "job 3's start")
	if got := []string{stateOf(list, 1), stateOf(list, 2), stateOf(list, 3)}; got[0] != "running" ||
		got[1] != "waiting" || got[2] != "running" {
		t.Errorf("jobs 1 and 2 on zfs:tank, 3 on disk:sda are %v; want 2 waiting for tank's one reader", got)
	}
	list.setReaderLimits(map[string]int{"zfs:tank": 2})
	testutil.Receive(t, blocking.started, "job 2's start, once tank has two readers")
	close(blocking.release)
}

// Play-driven work that finds its device's readers taken pauses the background work reading it, and
// starts; once it ends, the paused work continues (D240 §6).
func TestWorkList_PlayDrivenWorkPausesBackgroundWorkOnItsDeviceUntilItEnds(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{EncodeSlotCount: 1, RemuxSlotCount: 1}, heldAt())
	background, play := newBlockingWork(), newBlockingWork()
	list.hold(t.Context(), background.onDevice(1, nodeproto.SlotReadThrough, "zfs:tank", false))
	testutil.Receive(t, background.started, "the measurement's start")
	list.hold(t.Context(), play.onDevice(2, nodeproto.SlotRemux, "zfs:tank", true))
	testutil.Receive(t, play.started, "the play-driven prepare's start")
	if stateOf(list, 1) != "paused" {
		t.Errorf("the measurement on the play's device is %s, want paused", stateOf(list, 1))
	}
	close(play.release)
	if err := testutil.Receive(t, play.ended, "the play-driven prepare's end"); err != nil {
		t.Errorf("the play-driven prepare ended %v, want released", err)
	}
	if state := stateOf(list, 1); state != "running" {
		t.Errorf("once the play-driven work ended the measurement is %s, want running again", state)
	}
	close(background.release)
}

// One person's play-driven work never waits for another's on its device: a prepare someone watches
// and a lower quality's chunks for someone else both read a device of one reader, and background
// work there waits for both (the owner's choice, 2026-10-05, D240 §6).
func TestWorkList_PlayDrivenWorkNeverWaitsForAnothersOnItsDevice(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{EncodeSlotCount: 1, RemuxSlotCount: 1}, heldAt())
	prepare, chunks, background := newBlockingWork(), newBlockingWork(), newBlockingWork()
	list.hold(t.Context(), prepare.onDevice(1, nodeproto.SlotEncode, "disk:sdc", true))
	testutil.Receive(t, prepare.started, "the watched prepare's start")
	list.hold(t.Context(), chunks.onDevice(2, nodeproto.SlotRemux, "disk:sdc", true))
	testutil.Receive(t, chunks.started, "the lower quality's start, beside the prepare")
	list.hold(t.Context(), background.onDevice(3, nodeproto.SlotReadThrough, "disk:sdc", false))
	if state := stateOf(list, 3); state != "waiting" {
		t.Errorf("background work on a device two plays read is %s, want waiting", state)
	}
	close(prepare.release)
	close(chunks.release)
	testutil.Receive(t, background.started, "the background work's start once both plays ended")
	close(background.release)
}

// One person's play-driven work never waits for another's slot either: a watched prepare fills the
// node's one encode slot, and a lower quality's encode for someone else starts beside it, while
// background encoding waits (the owner's choice, 2026-10-06, D240 §6).
func TestWorkList_PlayDrivenWorkNeverWaitsForAnothersSlot(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{EncodeSlotCount: 1, RemuxSlotCount: 1}, heldAt())
	list.setReaderLimits(map[string]int{"disk:sdc": 4})
	prepare, quality, background := newBlockingWork(), newBlockingWork(), newBlockingWork()
	list.hold(t.Context(), prepare.onDevice(1, nodeproto.SlotEncode, "disk:sdc", true))
	testutil.Receive(t, prepare.started, "the watched prepare's start")
	list.hold(t.Context(), quality.onDevice(2, nodeproto.SlotEncode, "disk:sdc", true))
	testutil.Receive(t, quality.started, "the lower quality's encode, beside the prepare")
	list.hold(t.Context(), background.onDevice(3, nodeproto.SlotEncode, "disk:sdc", false))
	if state := stateOf(list, 3); state != "waiting" {
		t.Errorf("a background encode with the slot taken by two plays is %s, want waiting", state)
	}
	close(prepare.release)
	close(quality.release)
	testutil.Receive(t, background.started, "the background encode's start once both plays ended")
	close(background.release)
}

// A job whose work panics ends, says why with where, and the node goes on to the next: one job's
// failure in the node's own code takes no one else's work with it (the owner, 2026-10-05).
func TestWorkList_AJobThatPanicsEndsAloneAndSaysWhy(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{}, heldAt())
	crashes := make(chan string, 1)
	panicking := heldWork{
		attempt: attempt{jobID: 1, token: tokenOf(1)}, slot: nodeproto.SlotArtwork,
		run:     func(context.Context) { panic("a box shorter than its header") },
		crashed: func(why string) { crashes <- why },
	}
	list.hold(t.Context(), panicking)
	if why := testutil.Receive(t, crashes, "job 1's crash"); !strings.Contains(why, "a box shorter than its header") ||
		!strings.Contains(why, "working_test.go") {
		t.Errorf("job 1 crashed saying %q; want the panic and where it was", why)
	}
	next := newBlockingWork()
	list.hold(t.Context(), next.held(2, 0))
	testutil.Receive(t, next.started, "job 2's start in the slot job 1 left")
	close(next.release)
}

// A device whose limit lets two read runs play-driven and background work side by side, pausing
// nothing (D240 §6: "Running both is a device's limit of two").
func TestWorkList_ADeviceWithRoomForBothPausesNothing(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{EncodeSlotCount: 1, RemuxSlotCount: 1}, heldAt())
	list.setReaderLimits(map[string]int{"disk:sdb": 2})
	background, play := newBlockingWork(), newBlockingWork()
	list.hold(t.Context(), background.onDevice(1, nodeproto.SlotReadThrough, "disk:sdb", false))
	testutil.Receive(t, background.started, "the measurement's start")
	list.hold(t.Context(), play.onDevice(2, nodeproto.SlotRemux, "disk:sdb", true))
	testutil.Receive(t, play.started, "the play-driven prepare's start")
	if state := stateOf(list, 1); state != "running" {
		t.Errorf("with room for two, the measurement is %s, want running", state)
	}
	close(background.release)
	close(play.release)
}

// A job the core reprioritizes takes its new place among what waits: a play-driven job that no one
// waits for any more starts after the background work that came before it (D234 §3).
func TestWorkList_AReprioritizedJobTakesItsNewPlaceInLine(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{}, heldAt())
	blocking := newBlockingWork()
	list.hold(t.Context(), blocking.held(1, 0))
	testutil.Receive(t, blocking.started, "job 1's start")
	list.hold(t.Context(), blocking.held(2, 0))
	list.hold(t.Context(), blocking.held(3, 1000))
	list.reprioritize(tokenOf(3), 0, false, nil)
	close(blocking.release)
	if err := testutil.Receive(t, blocking.ended, "job 1's end"); err != nil {
		t.Errorf("job 1 ended %v, want released", err)
	}
	if next := testutil.Receive(t, blocking.started, "the next start"); next != 2 {
		t.Errorf("job %d started next, want 2: job 3, fallen to background, came after it", next)
	}
}

// D741 §1: whether a play drives held work is what its idle FFmpeg leaves the idle class by, held
// so and changed by a reprioritizing, so a film played after its pictures began is not left to the
// background's pace.
func TestWorkList_HeldWorkIsPlayedAsItsCommandsSayAPlayDrivesIt(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{}, heldAt())
	blocking := newBlockingWork()
	defer close(blocking.release)
	list.hold(t.Context(), blocking.onDevice(1, nodeproto.SlotTrickplay, "", true))
	list.hold(t.Context(), blocking.onDevice(2, nodeproto.SlotTrickplay, "", false))
	playedOf := func(jobID int64) bool {
		list.mutex.Lock()
		defer list.mutex.Unlock()
		return list.find(tokenOf(jobID)).playing.IsPlayed()
	}
	if !playedOf(1) || playedOf(2) {
		t.Errorf("held play-driven and not, jobs 1 and 2 are played %v and %v; want true and false",
			playedOf(1), playedOf(2))
	}
	list.reprioritize(tokenOf(2), 1000, true, nil)
	list.reprioritize(tokenOf(1), 0, false, nil)
	if playedOf(1) || !playedOf(2) {
		t.Errorf("reprioritized, jobs 1 and 2 are played %v and %v; want false and true", playedOf(1), playedOf(2))
	}
}

// Work that holds no slot, a listing or an examining, waits only for its device's reader: two on two
// devices run side by side, and a second on one device waits for the first (D240 §5).
func TestWorkList_WorkHoldingNoSlotWaitsOnlyForItsDevice(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{}, heldAt())
	blocking := newBlockingWork()
	list.hold(t.Context(), blocking.onDevice(1, "", "disk:sda", false))
	list.hold(t.Context(), blocking.onDevice(2, "", "disk:sdb", false))
	list.hold(t.Context(), blocking.onDevice(3, "", "disk:sda", false))
	testutil.Receive(t, blocking.started, "the first start")
	testutil.Receive(t, blocking.started, "the second start")
	if got := []string{stateOf(list, 1), stateOf(list, 2), stateOf(list, 3)}; got[0] != "running" ||
		got[1] != "running" || got[2] != "waiting" {
		t.Errorf("jobs 1 and 3 on sda, 2 on sdb are %v; want 1 and 2 running, 3 waiting for sda's reader", got)
	}
	close(blocking.release)
}

// Work reading in the node's own process, an examining, waits between one file and the next while it
// is paused for play-driven work on its device, and goes on once that ends (D240 §6).
func TestWorkList_PausedWorkWaitsBetweenFilesUntilItIsContinued(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{EncodeSlotCount: 1, RemuxSlotCount: 1}, heldAt())
	examining, play := newBlockingWork(), newBlockingWork()
	list.hold(t.Context(), examining.onDevice(1, "", "zfs:tank", false))
	testutil.Receive(t, examining.started, "the examining's start")
	if err := list.waitWhilePaused(t.Context(), tokenOf(1)); err != nil {
		t.Errorf("the examining, not paused, waited: %v", err)
	}
	list.hold(t.Context(), play.onDevice(2, nodeproto.SlotRemux, "zfs:tank", true))
	testutil.Receive(t, play.started, "the play-driven prepare's start")
	continued := make(chan error, 1)
	go func() { continued <- list.waitWhilePaused(t.Context(), tokenOf(1)) }()
	select {
	case err := <-continued:
		t.Errorf("the paused examining went on (%v) while the play-driven work ran", err)
	case <-time.After(50 * time.Millisecond):
	}
	close(play.release)
	if err := testutil.Receive(t, continued, "the examining going on"); err != nil {
		t.Errorf("the examining's wait ended %v, want it to go on", err)
	}
	close(examining.release)
}

// A held job's time without moving starts when it is held, and its run's movement resets it
// (execx.Moved on its context). Waiting work moves when the work running does, so a wait lasts only
// while something ahead of it moves (D233 §5).
func TestWorkList_AJobMovesAsItsRunSaysAndAWaitingOneAsTheRunningOneDoes(t *testing.T) {
	t.Parallel()
	clockSource := heldAt()
	list := newWorkList(nodeproto.Capacity{}, clockSource)
	move, moved, started := make(chan struct{}), make(chan struct{}), make(chan struct{})
	moving := heldWork{
		attempt: attempt{jobID: 1, token: tokenOf(1)}, slot: nodeproto.SlotArtwork,
		run: func(ctx context.Context) {
			close(started)
			for {
				select {
				case <-move:
					execx.Moved(ctx)
					moved <- struct{}{}
				case <-ctx.Done():
					return
				}
			}
		},
	}
	list.hold(t.Context(), moving)
	testutil.Receive(t, started, "job 1's start")
	blocking := newBlockingWork()
	defer close(blocking.release)
	list.hold(t.Context(), blocking.held(2, 0))
	clockSource.Advance(3 * time.Minute)
	move <- struct{}{}
	testutil.Receive(t, moved, "job 1's movement")
	clockSource.Advance(time.Minute)
	sinceMoved := map[int64]time.Duration{}
	for _, state := range list.states() {
		sinceMoved[state.jobID] = state.sinceMoved
	}
	if sinceMoved[1] != time.Minute || sinceMoved[2] != time.Minute {
		t.Errorf("job 1, which moved a minute ago, and job 2, waiting behind it for four: %v; want a minute each",
			sinceMoved)
	}
	list.cancel(tokenOf(1))
}

// A job's paused time is not time without moving, as a paused run's is neither a stall nor spent
// deadline (D240 §6).
func TestMovement_PausedTimeIsNotTimeWithoutMoving(t *testing.T) {
	t.Parallel()
	clockSource := heldAt()
	motion := newMovement(clockSource)
	clockSource.Advance(time.Minute)
	motion.pause()
	clockSource.Advance(time.Hour)
	if since := motion.sinceMoved(); since != time.Minute {
		t.Errorf("paused for an hour after a minute: %v without moving, want a minute", since)
	}
	motion.resume()
	clockSource.Advance(time.Minute)
	if since := motion.sinceMoved(); since != 2*time.Minute {
		t.Errorf("continued for a minute: %v without moving, want two", since)
	}
	motion.moved()
	if since := motion.sinceMoved(); since != 0 {
		t.Errorf("just moved: %v without moving, want none", since)
	}
}

// Background work paused for one person's play, then raised to play-driven because a second person
// now plays it, continues beside that play at once: one person's watching never waits for another's
// (D240 §6).
func TestWorkList_PausedWorkRaisedToPlayDrivenContinuesBesideAnothersPlay(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{EncodeSlotCount: 2, RemuxSlotCount: 2}, heldAt())
	background, play := newBlockingWork(), newBlockingWork()
	list.hold(t.Context(), background.onDevice(1, nodeproto.SlotEncode, "zfs:tank", false))
	testutil.Receive(t, background.started, "the background encode's start")
	list.hold(t.Context(), play.onDevice(2, nodeproto.SlotEncode, "zfs:tank", true))
	testutil.Receive(t, play.started, "the first person's play-driven encode")
	if state := stateOf(list, 1); state != "paused" {
		t.Fatalf("the background encode is %s, want paused for the play", state)
	}
	// The core raises job 1 (a second person now plays its film): ReprioritizeCommand.
	list.reprioritize(tokenOf(1), 100, true, nil)
	if state := stateOf(list, 1); state != "running" {
		t.Errorf("job 1, now play-driven, is %s while another person's play reads its device: "+
			"it waits for that play to end", state)
	}
	close(play.release)
	close(background.release)
}

// Work whose room another attempt takes is paused, lets go of its slot to the taker, and goes on from
// where it was once the node no longer holds the taker: it is not stopped (D582 §3).
func TestWorkList_WorkWhoseRoomIsTakenYieldsUntilTheTakerEnds(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{}, heldAt())
	background, persons := newBlockingWork(), newBlockingWork()
	list.hold(t.Context(), background.held(1, 0))
	testutil.Receive(t, background.started, "the background work's start")
	taker := persons.held(2, 20)
	taker.takesRoomOf = []string{tokenOf(1), tokenOf(9)}
	if _, isWaiting := list.hold(t.Context(), taker); isWaiting {
		t.Fatal("the work taking the one artwork slot's room waited; want it started in the room given")
	}
	testutil.Receive(t, persons.started, "the taker's start")
	if state := stateOf(list, 1); state != "paused" {
		t.Errorf("the work whose room was taken is %s, want paused", state)
	}
	select {
	case err := <-background.ended:
		t.Fatalf("the work whose room was taken ended (%v); want it paused, not stopped", err)
	default:
	}
	close(persons.release)
	if err := testutil.Receive(t, persons.ended, "the taker's end"); err != nil {
		t.Errorf("the taker ended %v, want released", err)
	}
	if state := stateOf(list, 1); state != "running" {
		t.Errorf("once the taker ended the work whose room it took is %s, want running again", state)
	}
	close(background.release)
}

// A hold-back pauses the work below its priority that is not play-driven and starts none, for as
// long as it says by the node's own clock; at its end the paused work goes on and the waiting starts.
// Play-driven work runs through it (D582 §4).
func TestWorkList_AHoldBackPausesWhatIsNotPlayedAndItGoesOnAtItsEnd(t *testing.T) {
	t.Parallel()
	now := heldAt()
	list := newWorkList(nodeproto.Capacity{EncodeSlotCount: 1, RemuxSlotCount: 1}, now)
	background, play, later := newBlockingWork(), newBlockingWork(), newBlockingWork()
	list.hold(t.Context(), background.onDevice(1, nodeproto.SlotReadThrough, "", false))
	testutil.Receive(t, background.started, "the read-through's start")
	list.hold(t.Context(), play.onDevice(2, nodeproto.SlotRemux, "", true))
	testutil.Receive(t, play.started, "the play-driven prepare's start")
	list.holdBack(t.Context(), 30*time.Second, 1000)
	if _, isWaiting := list.hold(t.Context(), later.held(3, 100)); !isWaiting {
		t.Error("work held during a hold-back started; want it waiting, its slot free as it is")
	}
	if first, second := stateOf(list, 1), stateOf(list, 2); first != "paused" || second != "running" {
		t.Errorf("held back, the read-through is %s and the play-driven prepare %s; want paused, running",
			first, second)
	}
	now.Advance(30 * time.Second)
	testutil.Receive(t, later.started, "the waiting work's start at the hold's end")
	if state := stateOf(list, 1); state != "running" {
		t.Errorf("at the hold's end the read-through is %s, want running again", state)
	}
	// A hold of no length lifts the one standing.
	list.holdBack(t.Context(), time.Minute, 1000)
	if state := stateOf(list, 1); state != "paused" {
		t.Errorf("held back again, the read-through is %s, want paused", state)
	}
	list.holdBack(t.Context(), 0, 1000)
	if state := stateOf(list, 1); state != "running" {
		t.Errorf("the hold lifted, the read-through is %s, want running", state)
	}
	close(background.release)
	close(play.release)
	close(later.release)
}

// idleOnDevice is blocking work of the idle scheduling class, a look at a picture's pixels or a
// trickplay run, that reads device, play-driven or not.
func (blocking blockingWork) idleOnDevice(jobID int64, device string, isPlayDriven bool) heldWork {
	work := blocking.onDevice(jobID, nodeproto.SlotTrickplay, device, isPlayDriven)
	work.isIdle = true
	return work
}

// Idle background work never holds its device's last free reader, so a listing held while it runs
// starts at once beside it, pausing nothing (D750 §2): a scan's listing waited 28.7 s behind a busy
// machine's idle run, against 0.36 s unloaded.
func TestWorkList_IdleBackgroundWorkLeavesItsDevicesLastReaderFree(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{EncodeSlotCount: 1, RemuxSlotCount: 1}, heldAt())
	list.setReaderLimits(map[string]int{"disk:sda": 2})
	idle, measuring, listing := newBlockingWork(), newBlockingWork(), newBlockingWork()
	list.hold(t.Context(), measuring.onDevice(1, nodeproto.SlotReadThrough, "disk:sda", false))
	testutil.Receive(t, measuring.started, "the read-through's start")
	list.hold(t.Context(), idle.idleOnDevice(2, "disk:sda", false))
	if state := stateOf(list, 2); state != "waiting" {
		t.Errorf("an idle run beside a read-through on a device of two readers is %s, want waiting: "+
			"it would take the last reader", state)
	}
	close(measuring.release)
	testutil.Receive(t, idle.started, "the idle run's start once the read-through ended")
	if _, isWaiting := list.hold(t.Context(), listing.onDevice(3, "", "disk:sda", false)); isWaiting {
		t.Fatal("a listing beside an idle run on a device of two readers waited; want it started at once")
	}
	testutil.Receive(t, listing.started, "the listing's start")
	if state := stateOf(list, 2); state != "running" {
		t.Errorf("the idle run beside the listing is %s, want running: the listing had a reader free", state)
	}
	close(listing.release)
	close(idle.release)
}

// On a device of one reader idle background work may take it, and a listing that comes to wait for
// it pauses the idle work, which goes on once the listing ends (D750 §3). Background work that is not
// idle is not paused for a listing: it waits its turn, as it did (D240 §6).
func TestWorkList_AListingPausesIdleWorkOnADeviceOfOneReaderUntilItEnds(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{EncodeSlotCount: 1, RemuxSlotCount: 1}, heldAt())
	list.setReaderLimits(map[string]int{"disk:sda": 1, "disk:sdb": 1})
	idle, listing := newBlockingWork(), newBlockingWork()
	list.hold(t.Context(), idle.idleOnDevice(1, "disk:sda", false))
	testutil.Receive(t, idle.started, "the trickplay run's start on the device's one reader")
	list.hold(t.Context(), listing.onDevice(2, "", "disk:sda", false))
	testutil.Receive(t, listing.started, "the listing's start")
	if state := stateOf(list, 1); state != "paused" {
		t.Errorf("the idle run on the listing's device is %s, want paused", state)
	}
	close(listing.release)
	if err := testutil.Receive(t, listing.ended, "the listing's end"); err != nil {
		t.Errorf("the listing ended %v, want released", err)
	}
	if state := stateOf(list, 1); state != "running" {
		t.Errorf("once the listing ended the idle run is %s, want running again", state)
	}
	close(idle.release)

	measuring, second := newBlockingWork(), newBlockingWork()
	list.hold(t.Context(), measuring.onDevice(3, nodeproto.SlotReadThrough, "disk:sdb", false))
	testutil.Receive(t, measuring.started, "the read-through's start")
	list.hold(t.Context(), second.onDevice(4, "", "disk:sdb", false))
	if first, waiting := stateOf(list, 3), stateOf(list, 4); first != "running" || waiting != "waiting" {
		t.Errorf("a read-through and a listing after it on one reader are %s and %s; want running, waiting",
			first, waiting)
	}
	close(measuring.release)
	testutil.Receive(t, second.started, "the listing's start once the read-through ended")
	close(second.release)
}

// Play still pauses everything not played on its device, idle work too (D240 §6), and idle work a
// play drives is not idle background: it may take the last reader, and a listing waiting for one does
// not pause it (D750 §2, §3).
func TestWorkList_PlayPausesIdleWorkAndPlayedIdleWorkIsNotPausedForAListing(t *testing.T) {
	t.Parallel()
	list := newWorkList(nodeproto.Capacity{EncodeSlotCount: 1, RemuxSlotCount: 1}, heldAt())
	list.setReaderLimits(map[string]int{"disk:sda": 1, "disk:sdb": 2})
	idle, play := newBlockingWork(), newBlockingWork()
	list.hold(t.Context(), idle.idleOnDevice(1, "disk:sda", false))
	testutil.Receive(t, idle.started, "the trickplay run's start")
	list.hold(t.Context(), play.onDevice(2, nodeproto.SlotRemux, "disk:sda", true))
	testutil.Receive(t, play.started, "the play-driven prepare's start")
	if state := stateOf(list, 1); state != "paused" {
		t.Errorf("the idle run on the play's device is %s, want paused", state)
	}
	close(play.release)
	if err := testutil.Receive(t, play.ended, "the play-driven prepare's end"); err != nil {
		t.Fatalf("the play-driven prepare ended with %v", err)
	}
	if state := stateOf(list, 1); state != "running" {
		t.Errorf("once the play ended the idle run is %s, want running again", state)
	}
	close(idle.release)

	examining, played, listing := newBlockingWork(), newBlockingWork(), newBlockingWork()
	list.hold(t.Context(), examining.onDevice(3, "", "disk:sdb", false))
	testutil.Receive(t, examining.started, "the examining's start")
	list.hold(t.Context(), played.idleOnDevice(4, "disk:sdb", true))
	testutil.Receive(t, played.started, "the played trickplay run's start on the device's last reader")
	list.hold(t.Context(), listing.onDevice(5, "", "disk:sdb", false))
	if first, second := stateOf(list, 4), stateOf(list, 5); first != "running" || second != "waiting" {
		t.Errorf("a played trickplay run and a listing after it are %s and %s; want running, waiting",
			first, second)
	}
	close(examining.release)
	testutil.Receive(t, listing.started, "the listing's start once the examining ended")
	close(played.release)
	close(listing.release)
}

// The agent holds a trickplay run and a look at a picture's pixels as idle, as their makers start
// them, and a sample of a picture's fields at one place, which a play waits on, as not (D750 §2).
func TestAgent_HoldsTrickplayAndALookAtThePixelsAsIdleWork(t *testing.T) {
	t.Parallel()
	agent, held := &Agent{}, attempt{jobID: 1, token: tokenOf(1)}
	if work := agent.trickplayWork(t.Context(), 1, held, nodeproto.MakeTrickplay{}); !work.isIdle {
		t.Error("a trickplay run is not held as idle work")
	}
	look := nodeproto.SampleFields{LooksAtPixels: true}
	if work := agent.sampleFieldsWork(t.Context(), 1, held, look); !work.isIdle {
		t.Error("a look at a picture's pixels is not held as idle work")
	}
	if work := agent.sampleFieldsWork(t.Context(), 1, held, nodeproto.SampleFields{}); work.isIdle {
		t.Error("a sample of a picture's fields at one place is held as idle work; a play waits on it")
	}
	if work := agent.readProbeWork(t.Context(), 1, held, nodeproto.ReadProbe{}); !work.isIdle {
		t.Error("a probe read again is not held as idle work (D868 §3)")
	}
}
