// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/chunks/qualities"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// quality is the stream of a quality of kbps at height.
func quality(kbps, height int) Stream {
	return Stream{Kind: nodeproto.StreamQuality, Quality: qualities.Quality{Kbps: kbps, Height: height}}
}

// capacityStage is a chunks service whose node 1 is making two runs, an older of q1200k480p and a
// newer of q700k432p, both asked for by their players.
type capacityStage struct {
	service      *Service
	queue        *fakeQueue
	clock        *clocktest.Fake
	older, newer string
	// wanted is what the players want, the runs' interests (D309).
	wanted *wanting
}

func newCapacityStage(t *testing.T) capacityStage {
	t.Helper()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	fakeClock, isFake := service.clock.(*clocktest.Fake)
	if !isFake {
		t.Fatal("the fixture's clock is not a fake")
	}
	gridID := mustGrid(t, service).ID()
	stage := capacityStage{
		service: service, queue: queue, clock: fakeClock,
		older: testStoreDir(t, service, quality(1200, 480), gridID),
		newer: testStoreDir(t, service, quality(700, 432), gridID),
	}
	service.runs.begin(stage.older, 0, 29, 11, 1, fakeClock.Now())
	fakeClock.Advance(time.Second)
	service.runs.begin(stage.newer, 0, 29, 12, 1, fakeClock.Now())
	for _, dir := range []string{stage.older, stage.newer} {
		service.runs.knowGrid(dir, mustGrid(t, service))
	}
	stage.wanted = wantedBy(service)
	return stage
}

// progress samples both runs over 15 s, the older making film at olderSpeed and the newer at
// newerSpeed times playback, each wanted by its players from the film's start where isWanted says
// so; then the node's runs are kept fast.
func (stage capacityStage) progress(t *testing.T, olderSpeed, newerSpeed float64, isWanted func(dir string) bool) {
	t.Helper()
	var interests []Interest
	for dir, stream := range map[string]Stream{stage.older: quality(1200, 480), stage.newer: quality(700, 432)} {
		if isWanted(dir) {
			interests = append(interests, playingAt(stream, 0))
		}
	}
	stage.wanted.say(interests...)
	start := stage.clock.Now()
	for step := range 4 {
		now := stage.clock.Now()
		elapsedMs := float64(now.Sub(start).Milliseconds())
		stage.service.runs.sample(stage.older, 0, now, int64(olderSpeed*elapsedMs))
		stage.service.runs.sample(stage.newer, 0, now, int64(newerSpeed*elapsedMs))
		if step < 3 {
			stage.clock.Advance(5 * time.Second)
		}
	}
	if err := stage.service.keepRunsFast(t.Context(), 1); err != nil {
		t.Fatal(err)
	}
}

// When one of a node's runs falls below 1.1x playback and every run is in use, the newest is evicted,
// and its store refuses its players with the reason until a stall asks for it again (D250 §6).
func TestKeepRunsFast_EvictsTheNewestWhenEveryRunIsInUse(t *testing.T) {
	t.Parallel()
	stage := newCapacityStage(t)
	stage.progress(t, 3, 1.05, func(string) bool { return true })
	if !slices.Equal(stage.queue.cancelledJobs, []int64{12}) {
		t.Fatalf("the jobs cancelled = %v; want the newer run's, 12", stage.queue.cancelledJobs)
	}
	newer := quality(700, 432)
	if err := stage.service.Ensure(t.Context(), 1, OnKeyframes, newer, 5); !errors.Is(err, ErrNoRoomToMake) {
		t.Errorf("a player asking for the evicted store's chunks: %v; want ErrNoRoomToMake", err)
	}
	stage.service.runs.unevict(stage.newer)
	if err := stage.service.Ensure(t.Context(), 1, OnKeyframes, newer, 5); err != nil {
		t.Errorf("a stall asking for it again: %v; want a run queued", err)
	}
}

// An evicted store still gives its players what is made and what another of its runs is making, and
// starts no run for them: only a player its eviction left without its chunks is refused (D250 §6). A
// chunk made was refused, answered 500 as it was served, while a run of its store made the rest at
// 2.5x playback (the owner's Arkons on the production NAS, 2026-10-17).
func TestEnsure_AnEvictedStoreGivesWhatIsMadeOrOnItsWayAndStartsNoRun(t *testing.T) {
	t.Parallel()
	stage := newCapacityStage(t)
	// A second run of the newer store, older than its first, which its players are asking for too.
	stage.service.runs.begin(stage.newer, 30, 59, 13, 1, stage.clock.Now())
	stage.service.runs.storeByDir[stage.newer].runByFirst[30].startedAt = stage.clock.Now().Add(-time.Minute)
	stage.service.runs.madeThrough(stage.newer, 0, 27)
	stage.progress(t, 3, 1.05, func(string) bool { return true })
	if !slices.Contains(stage.queue.cancelledJobs, 12) {
		t.Fatalf("the jobs cancelled = %v; want the newer run from 0's, 12", stage.queue.cancelledJobs)
	}
	newer := quality(700, 432)
	queued := len(stage.queue.requests)
	for _, chunk := range []int{27, 31} {
		if err := stage.service.Ensure(t.Context(), 1, OnKeyframes, newer, chunk); err != nil {
			t.Errorf("chunk %d, made or on its way: %v; want it given", chunk, err)
		}
	}
	if len(stage.queue.requests) != queued {
		t.Errorf("runs queued for an evicted store: %v; want none", stage.queue.requests[queued:])
	}
	if err := stage.service.Ensure(t.Context(), 1, OnKeyframes, newer, 28); !errors.Is(err, ErrNoRoomToMake) {
		t.Errorf("chunk 28, which the evicted run was to make: %v; want ErrNoRoomToMake", err)
	}
}

// With every run in use, the one measured too slow is cut, not the newest (D662 §3). Production's
// sequence, 2026-12-09: a cast's run of 540p at 1.68 times playback, its step up's run of 1080p at
// 0.87, and another viewer's newer run of 432p at 2.2; the newest was cut and the 1080p run's player
// stood for 16 s. The 1080p run's players are moved down a quality and the others untouched.
func TestKeepRunsFast_CutsTheRunMeasuredTooSlowNotTheNewest(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	fakeClock, isFake := service.clock.(*clocktest.Fake)
	if !isFake {
		t.Fatal("the fixture's clock is not a fake")
	}
	gridID := mustGrid(t, service).ID()
	cast, stepUp, other := quality(2000, 540), quality(5553, 1080), quality(700, 432)
	runs := []struct {
		stream Stream
		jobID  int64
		speed  float64
		dir    string
	}{{cast, 21, 1.68, ""}, {stepUp, 22, 0.87, ""}, {other, 23, 2.2, ""}}
	var interests []Interest
	for index := range runs {
		runs[index].dir = testStoreDir(t, service, runs[index].stream, gridID)
		service.runs.begin(runs[index].dir, 0, 29, runs[index].jobID, 1, fakeClock.Now())
		service.runs.knowGrid(runs[index].dir, mustGrid(t, service))
		interests = append(interests, playingAt(runs[index].stream, 0))
		fakeClock.Advance(time.Second)
	}
	wantedBy(service).say(interests...)
	var moved []string
	service.MovePlayersBy(func(fileID int64, streamName string) bool {
		moved = append(moved, fmt.Sprintf("%d %s", fileID, streamName))
		return true
	})
	start := fakeClock.Now()
	for step := range 4 {
		now := fakeClock.Now()
		for _, each := range runs {
			service.runs.sample(each.dir, 0, now, int64(each.speed*float64(now.Sub(start).Milliseconds())))
		}
		if step < 3 {
			fakeClock.Advance(5 * time.Second)
		}
	}
	if err := service.keepRunsFast(t.Context(), 1); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(queue.cancelledJobs, []int64{22}) || !slices.Equal(moved, []string{"1 " + stepUp.Name()}) {
		t.Errorf("the jobs cancelled = %v, players moved %v; want the 1080p run at 0.87 times playback, 22, "+
			"its players moved down, not the newest at 2.2", queue.cancelledJobs, moved)
	}
}

// A run in use whose players can all move onto a quality already made for another playback of the
// film is cancelled, its players moved, and its store not evicted: they are not stopped (D286 §4).
// One whose players cannot move is evicted as before.
func TestKeepRunsFast_MovesARunsPlayersOntoAQualityAlreadyMadeRatherThanEvictIt(t *testing.T) {
	t.Parallel()
	stage := newCapacityStage(t)
	var asked []string
	stage.service.MovePlayersBy(func(fileID int64, streamName string) bool {
		asked = append(asked, fmt.Sprintf("%d %s", fileID, streamName))
		return true
	})
	stage.progress(t, 3, 1.05, func(string) bool { return true })
	if !slices.Equal(stage.queue.cancelledJobs, []int64{12}) || !slices.Equal(asked, []string{"1 q700k432p"}) {
		t.Fatalf("the jobs cancelled = %v, players asked to move %v; want the newer run's, its players moved",
			stage.queue.cancelledJobs, asked)
	}
	if err := stage.service.Ensure(t.Context(), 1, OnKeyframes, quality(700, 432), 5); err != nil {
		t.Errorf("a player asking for the quality again: %v; want a run queued, not evicted", err)
	}

	unmoved := newCapacityStage(t)
	unmoved.service.MovePlayersBy(func(int64, string) bool { return false })
	unmoved.progress(t, 3, 1.05, func(string) bool { return true })
	err := unmoved.service.Ensure(t.Context(), 1, OnKeyframes, quality(700, 432), 5)
	if !errors.Is(err, ErrNoRoomToMake) {
		t.Errorf("a run whose players could not move: %v; want it evicted, ErrNoRoomToMake", err)
	}
}

// The oldest run no player has asked for lately is cancelled first, however fast it is, and its store
// refuses no one, since no one was left without its chunks.
func TestKeepRunsFast_CancelsTheOldestRunNoOneIsPlayingFromRefusingNoOne(t *testing.T) {
	t.Parallel()
	stage := newCapacityStage(t)
	stage.progress(t, 3, 1.05, func(dir string) bool { return dir == stage.newer })
	if !slices.Equal(stage.queue.cancelledJobs, []int64{11}) {
		t.Errorf("the jobs cancelled = %v; want the older run's, 11, which no one plays from",
			stage.queue.cancelledJobs)
	}
	// No one was left without chunks, so a player coming to the quality later is refused nothing: the
	// owner's friend's player was refused its quality for good (2026-10-12).
	if err := stage.service.Ensure(t.Context(), 1, OnKeyframes, quality(1200, 480), 5); err != nil {
		t.Errorf("a player asking later for the cancelled run's store: %v; want a new run", err)
	}
}

// Runs all faster than 1.1x, or one run alone however slow, evict nothing; after an eviction the
// node's runs are left to settle before another.
func TestKeepRunsFast_EvictsNothingWhileEveryRunKeepsUpOrOneRunsAlone(t *testing.T) {
	t.Parallel()
	stage := newCapacityStage(t)
	stage.progress(t, 3, 1.2, func(string) bool { return true })
	if len(stage.queue.cancelledJobs) != 0 {
		t.Fatalf("runs at 3x and 1.2x: cancelled %v; want none", stage.queue.cancelledJobs)
	}
	stage.progress(t, 3, 1.05, func(string) bool { return true })
	stage.progress(t, 0.5, 0.5, func(string) bool { return true }) // within the settling: nothing
	stage.clock.Advance(speedWindow)
	stage.progress(t, 0.5, 0.5, func(string) bool { return true }) // the newer is gone; the older runs alone
	if !slices.Equal(stage.queue.cancelledJobs, []int64{12}) {
		t.Errorf("the jobs cancelled = %v; want the newer run's alone", stage.queue.cancelledJobs)
	}
}

// A run of a quality a player still plays, but from far before it after a seek back, is no run anyone
// wants, and goes before any that is: the run a seek back left behind kept the store in use, and the
// sound everyone needed was evicted in its place (the owner's test, 2026-10-12).
func TestKeepRunsFast_EvictsARunASeekLeftThoughItsQualityIsStillPlayed(t *testing.T) {
	t.Parallel()
	stage := newCapacityStage(t)
	left, playedFrom := stage.older, stage.newer
	// The older store's run is from chunk 0; its player sought back to before it, to a run of its own
	// from 60, which the node runs at the same time; the newer store is the sound, played from 0.
	stage.service.runs.begin(left, 60, 89, 13, 1, stage.clock.Now())
	stage.wanted.say(playingAt(quality(1200, 480), 60), playingAt(quality(700, 432), 0))
	start := stage.clock.Now()
	for step := range 4 {
		now := stage.clock.Now()
		elapsedMs := float64(now.Sub(start).Milliseconds())
		stage.service.runs.sample(left, 0, now, int64(elapsedMs))
		stage.service.runs.sample(left, 60, now, int64(1.05*elapsedMs))
		stage.service.runs.sample(playedFrom, 0, now, int64(1.05*elapsedMs))
		if step < 3 {
			stage.clock.Advance(5 * time.Second)
		}
	}
	if err := stage.service.keepRunsFast(t.Context(), 1); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(stage.queue.cancelledJobs, []int64{11}) {
		t.Errorf("the jobs cancelled = %v; want the run the seek left, 11", stage.queue.cancelledJobs)
	}
}

// holding records the node's holds, each stopping stopped jobs and, when it stops any, marking the
// node held back at the clock's now, as the exchanges do. Its other preemptions are the exchanges'
// (heldBy).
type holding struct {
	Preemptions
	clock   clock.Clock
	stopped int
	holds   []time.Time
	heldAt  time.Time
}

// heldBy has service's node 1 held back by hold, its other preemptions still the service's.
func heldBy(service *Service, hold *holding) {
	hold.Preemptions, hold.clock = service.preemptions, service.clock
	service.preemptions = hold
}

func (hold *holding) HoldBackFor(_ context.Context, nodeID int64, until time.Time) int {
	if nodeID == 1 {
		hold.holds = append(hold.holds, until)
	}
	if hold.stopped > 0 {
		hold.heldAt = hold.clock.Now()
	}
	return hold.stopped
}

func (*holding) HoldBackToMeasure(context.Context, int64, time.Time) int { return 0 }

func (*holding) EndHoldToMeasure(context.Context, int64) {}

func (hold *holding) LastRoomGivenOn(nodeID int64) time.Time {
	if cut := hold.Preemptions.LastRoomGivenOn(nodeID); cut.After(hold.heldAt) {
		return cut
	}
	return hold.heldAt
}

func (hold *holding) LastHeldBackOn(int64) time.Time { return hold.heldAt }

// gpuEncoders say node 1 encodes on a GPU.
type gpuEncoders struct{}

func (gpuEncoders) EncodesOnAGPU(nodeID int64) bool { return nodeID == 1 }

func (gpuEncoders) EncodeSpeedPercent(int64) int { return 0 }

func (gpuEncoders) SpeedTrials(int64) []nodeproto.SpeedTrial { return nil }

func (gpuEncoders) SpeedKey(int64) string { return "" }

// A run players want of a quality, encoded in software, that falls behind playback holds its node
// back for a speed window: the node's other work is paused, and no run is evicted while the node
// settles. With nothing to pause, a run is evicted as before (D324 §5).
func TestKeepRunsFast_APlayedEncodeBehindPlaybackHoldsItsNodeBackBeforeAnyRunIsEvicted(t *testing.T) {
	t.Parallel()
	stage := newCapacityStage(t)
	hold := &holding{stopped: 1}
	heldBy(stage.service, hold)
	stage.progress(t, 3, 1.05, func(string) bool { return true })
	if want := stage.clock.Now().Add(speedWindow); len(hold.holds) != 1 || !hold.holds[0].Equal(want) {
		t.Errorf("the holds = %v; want one, until %v", hold.holds, want)
	}
	if len(stage.queue.cancelledJobs) != 0 {
		t.Errorf("with the node's other work stopped, the jobs cancelled = %v; want none", stage.queue.cancelledJobs)
	}
	stage.clock.Advance(speedWindow)
	hold.stopped = 0
	stage.progress(t, 3, 1.05, func(string) bool { return true })
	if !slices.Equal(stage.queue.cancelledJobs, []int64{12}) {
		t.Errorf("with nothing left to stop, the jobs cancelled = %v; want the newer run's, 12",
			stage.queue.cancelledJobs)
	}
}

// A node that encodes on a GPU is held back as one in software is: its encode still decodes, scales
// and reads on the CPU and the disk, and the hold pauses and loses nothing (D582 §6).
func TestKeepRunsFast_HoldsBackANodeThatEncodesOnAGPUToo(t *testing.T) {
	t.Parallel()
	onGPU := newCapacityStage(t)
	hold := &holding{stopped: 1}
	onGPU.service.encoders = gpuEncoders{}
	heldBy(onGPU.service, hold)
	onGPU.progress(t, 3, 1.05, func(string) bool { return true })
	if want := onGPU.clock.Now().Add(speedWindow); len(hold.holds) != 1 || !hold.holds[0].Equal(want) {
		t.Errorf("on a GPU, the holds = %v; want one, until %v", hold.holds, want)
	}
	if len(onGPU.queue.cancelledJobs) != 0 {
		t.Errorf("on a GPU, with the node's other work paused, the jobs cancelled = %v; want none",
			onGPU.queue.cancelledJobs)
	}
}

// sampleTwoChunks samples both runs twice, 5 s apart, the older making film at olderSpeed and the
// newer at newerSpeed times playback, both wanted by their players; then the node's runs are kept
// fast. Two chunks made span less than half the speed window.
func (stage capacityStage) sampleTwoChunks(t *testing.T, olderSpeed, newerSpeed float64) {
	t.Helper()
	stage.wanted.say(playingAt(quality(1200, 480), 0), playingAt(quality(700, 432), 0))
	start := stage.clock.Now()
	for step := range 2 {
		if step > 0 {
			stage.clock.Advance(5 * time.Second)
		}
		now := stage.clock.Now()
		elapsedMs := float64(now.Sub(start).Milliseconds())
		stage.service.runs.sample(stage.older, 0, now, int64(olderSpeed*elapsedMs))
		stage.service.runs.sample(stage.newer, 0, now, int64(newerSpeed*elapsedMs))
	}
	if err := stage.service.keepRunsFast(t.Context(), 1); err != nil {
		t.Fatal(err)
	}
}

// A played encode behind playback over its first two chunks made holds its node back, the evidence
// a jump is judged on (D353), before half the window has been sampled; with nothing to pause, no run
// is evicted on so little, and one is once half the window shows the run behind (D582 §7).
func TestKeepRunsFast_HoldsBackOnTheEvidenceAJumpIsJudgedOn(t *testing.T) {
	t.Parallel()
	if 5*time.Second >= speedWindow/2 {
		t.Fatalf("the speed window is %v; two chunks 5 s apart must span less than half of it", speedWindow)
	}
	stage := newCapacityStage(t)
	hold := &holding{stopped: 1}
	heldBy(stage.service, hold)
	stage.sampleTwoChunks(t, 3, 1.05)
	if want := stage.clock.Now().Add(speedWindow); len(hold.holds) != 1 || !hold.holds[0].Equal(want) {
		t.Errorf("behind over two chunks made, the holds = %v; want one, until %v", hold.holds, want)
	}
	if len(stage.queue.cancelledJobs) != 0 {
		t.Errorf("behind over two chunks made, the jobs cancelled = %v; want none", stage.queue.cancelledJobs)
	}

	unheld := newCapacityStage(t)
	heldBy(unheld.service, &holding{stopped: 0})
	unheld.sampleTwoChunks(t, 3, 1.05)
	if len(unheld.queue.cancelledJobs) != 0 {
		t.Errorf("with nothing to pause, behind over two chunks made, the jobs cancelled = %v; want none: "+
			"an eviction waits for half the window", unheld.queue.cancelledJobs)
	}
	unheld.progress(t, 3, 1.05, func(string) bool { return true })
	if !slices.Equal(unheld.queue.cancelledJobs, []int64{12}) {
		t.Errorf("with nothing to pause, behind over half the window, the jobs cancelled = %v; want the "+
			"newer run's, 12", unheld.queue.cancelledJobs)
	}
}

// A run no player wants holds nothing back, however slow (D324 §5).
func TestKeepRunsFast_ARunNoOneWantsHoldsNothingBack(t *testing.T) {
	t.Parallel()
	stage := newCapacityStage(t)
	hold := &holding{stopped: 1}
	heldBy(stage.service, hold)
	stage.progress(t, 0.5, 0.5, func(string) bool { return false })
	if len(hold.holds) != 0 {
		t.Errorf("for runs no one wants, the holds = %v; want none", hold.holds)
	}
}

// The service holds a node back through the exchanges it gives its runs by, and with none holds
// nothing back (D324 §5).
func TestNewService_HoldsANodeBackThroughItsExchanges(t *testing.T) {
	t.Parallel()
	service, _ := chunksFixture(t, newFakeQueue(), fakeNode{})
	if service.preemptions == nil || service.preemptions != Preemptions(service.exchanges) {
		t.Errorf("the service holds back through %v; want its exchanges", service.preemptions)
	}
	if bare := NewService(Parts{}); bare.preemptions != nil {
		t.Errorf("with no exchanges, the service holds back through %v; want nothing", bare.preemptions)
	}
}

// closedJobQueue is the fake queue, but for the real queue's answer to a cancel of a job no longer
// open: jobs.ErrNotOpen (jobqueue.Queue.Cancel).
type closedJobQueue struct {
	*fakeQueue
	closed int64
}

func (queue closedJobQueue) Cancel(ctx context.Context, id int64) error {
	if id == queue.closed {
		return jobs.ErrNotOpen
	}
	return queue.fakeQueue.Cancel(ctx, id)
}

// the capacity watch cancels a run the tracker holds whose job is no longer open (a run F2 or
// F5 left, or one whose end is being taken as it looks): the queue answers ErrNotOpen, keepRunsFast
// returns it, and takeProgress hands it to the exchanges as the reporting run's refusal, which
// stops that healthy run on its node and fails its job (nodes/assign.go, Exchanges.takeProgress).
func TestKeepRunsFast_CuttingARunWhoseJobEndedFailsNothing(t *testing.T) {
	t.Parallel()
	queue := closedJobQueue{fakeQueue: newFakeQueue(), closed: 11}
	service, _ := chunksFixture(t, queue, fakeNode{})
	fakeClock, isFake := service.clock.(*clocktest.Fake)
	if !isFake {
		t.Fatal("the fixture's clock is not a fake")
	}
	grid := mustGrid(t, service)
	left := testStoreDir(t, service, quality(1200, 480), grid.ID())
	played := testStoreDir(t, service, quality(700, 432), grid.ID())
	service.runs.begin(left, 0, 29, 11, 1, fakeClock.Now()) // job 11 has ended; the tracker kept its run
	fakeClock.Advance(time.Second)
	service.runs.begin(played, 0, 29, 12, 1, fakeClock.Now())
	service.runs.knowGrid(left, grid)
	service.runs.knowGrid(played, grid)
	wantedBy(service).say(playingAt(quality(700, 432), 0))
	start := fakeClock.Now()
	for step := range 4 {
		now := fakeClock.Now()
		service.runs.sample(played, 0, now, int64(0.5*float64(now.Sub(start).Milliseconds())))
		if step < 3 {
			fakeClock.Advance(5 * time.Second)
		}
	}
	if err := service.keepRunsFast(t.Context(), 1); err != nil {
		t.Errorf("keeping node 1's runs fast = %v; want nil: the run it cut had no job left to cancel, and "+
			"this error stops and fails the run whose progress asked", err)
	}
}

// A run still behind when its speed was measured under a hold is not helped by another: its node,
// holding the paused work still, is not held back again at the hold's end, and a run is evicted
// (D582 §4). Once the node has run a window without a hold it is held back anew.
func TestKeepRunsFast_AHoldThatDidNotHelpIsNotTakenAgainAndARunIsEvicted(t *testing.T) {
	t.Parallel()
	stage := newCapacityStage(t)
	hold := &holding{stopped: 1}
	heldBy(stage.service, hold)
	stage.progress(t, 3, 1.05, func(string) bool { return true })
	// progress samples over 15 s before the watch looks: this look comes as the hold ends.
	stage.clock.Advance(speedWindow - 15*time.Second)
	stage.progress(t, 3, 1.05, func(string) bool { return true })
	if len(hold.holds) != 1 {
		t.Errorf("still behind under its hold, the holds = %v; want the one, not taken again", hold.holds)
	}
	if !slices.Equal(stage.queue.cancelledJobs, []int64{12}) {
		t.Errorf("still behind under its hold, the jobs cancelled = %v; want the newer run's, 12",
			stage.queue.cancelledJobs)
	}

	helped := newCapacityStage(t)
	again := &holding{stopped: 1}
	heldBy(helped.service, again)
	helped.progress(t, 3, 1.05, func(string) bool { return true })
	helped.clock.Advance(2 * speedWindow)
	helped.progress(t, 3, 1.05, func(string) bool { return true })
	if len(again.holds) != 2 || len(helped.queue.cancelledJobs) != 0 {
		t.Errorf("behind again a window after its hold ended, the holds = %v and the jobs cancelled = %v; "+
			"want a second hold and none", again.holds, helped.queue.cancelledJobs)
	}
}

// A run cancelled because no player plays from it leaves its node to settle as an eviction does: no
// other run there is cancelled within the speed window, and one is after it (D250 §6). Pinned before
// the node's last preemption moved into internal/core/nodes (node-work-design-2026-12-07 phase 4).
func TestKeepRunsFast_ARunCancelledForNoPlayerLeavesItsNodeToSettle(t *testing.T) {
	t.Parallel()
	stage := newCapacityStage(t)
	third := testStoreDir(t, stage.service, quality(500, 360), mustGrid(t, stage.service).ID())
	stage.service.runs.begin(third, 0, 29, 13, 1, stage.clock.Now().Add(time.Second)) // the newest
	stage.progress(t, 3, 1.05, func(dir string) bool { return dir == stage.newer })
	if !slices.Equal(stage.queue.cancelledJobs, []int64{11}) {
		t.Fatalf("the jobs cancelled = %v; want the older run's, 11, which no one plays from",
			stage.queue.cancelledJobs)
	}
	stage.progress(t, 3, 1.05, func(dir string) bool { return dir == stage.newer })
	if !slices.Equal(stage.queue.cancelledJobs, []int64{11}) {
		t.Errorf("within the settling, the jobs cancelled = %v; want the older run's alone", stage.queue.cancelledJobs)
	}
	stage.clock.Advance(speedWindow)
	stage.progress(t, 3, 1.05, func(dir string) bool { return dir == stage.newer })
	// The newest, 13, is not measured; the newer, 12, measured too slow, is cut before it (D662 §3).
	if !slices.Equal(stage.queue.cancelledJobs, []int64{11, 12}) {
		t.Errorf("a window after the cancel, the jobs cancelled = %v; want the run measured too slow, 12, next",
			stage.queue.cancelledJobs)
	}
}

// A chunk asked of a run measured slower than playback moves the run's players down a quality at
// once, rather than leave its player held for it (D662 §2): production, 2026-12-09, a cast's 1080p
// step-up run made 0.87 times playback and its chunk 19 was waited for 30 s. A run measured fast
// enough, one not yet measured, a sound's and one whose players cannot move are left be.
func TestMoveOffTooSlow_MovesTheQualitysPlayersDownWhenItsRunIsMeasuredTooSlow(t *testing.T) {
	t.Parallel()
	service, _ := chunksFixture(t, newFakeQueue(), fakeNode{})
	fakeClock, isFake := service.clock.(*clocktest.Fake)
	if !isFake {
		t.Fatal("the fixture's clock is not a fake")
	}
	gridID := mustGrid(t, service).ID()
	cast, stepUp, unmeasured := quality(2000, 540), quality(5553, 1080), quality(700, 432)
	sound := Stream{Kind: nodeproto.StreamSound, SoundKbps: 96}
	runs := []struct {
		stream  Stream
		jobID   int64
		speed   float64
		samples int
	}{{cast, 21, 1.68, 4}, {stepUp, 22, 0.87, 4}, {unmeasured, 23, 0.5, 1}, {sound, 24, 0.5, 4}}
	start := fakeClock.Now()
	for _, each := range runs {
		dir := testStoreDir(t, service, each.stream, gridID)
		service.runs.begin(dir, 0, 29, each.jobID, 1, start)
		service.runs.knowGrid(dir, mustGrid(t, service))
	}
	for step := range 4 {
		now := fakeClock.Now()
		for _, each := range runs {
			if step < each.samples {
				dir := testStoreDir(t, service, each.stream, gridID)
				service.runs.sample(dir, 0, now, int64(each.speed*float64(now.Sub(start).Milliseconds())))
			}
		}
		if step < 3 {
			fakeClock.Advance(5 * time.Second)
		}
	}
	var moved []string
	canMove := true
	service.MovePlayersBy(func(fileID int64, streamName string) bool {
		moved = append(moved, fmt.Sprintf("%d %s", fileID, streamName))
		return canMove
	})
	for _, each := range []Stream{cast, unmeasured, sound, stepUp} {
		isMoved, err := service.MoveOffTooSlow(t.Context(), chunkOf(t, service, each, gridID, 19))
		if err != nil {
			t.Fatal(err)
		}
		if isMoved != (each == stepUp) {
			t.Errorf("chunk 19 of %s asked: moved = %t; want only the run at 0.87 times playback's moved",
				each.Name(), isMoved)
		}
	}
	if !slices.Equal(moved, []string{"1 " + stepUp.Name()}) {
		t.Errorf("players moved %v; want those of %s alone", moved, stepUp.Name())
	}
	canMove = false
	isMoved, err := service.MoveOffTooSlow(t.Context(), chunkOf(t, service, stepUp, gridID, 19))
	if err != nil || isMoved {
		t.Errorf("a slow run whose players cannot move (the lowest quality): moved = %t, %v; want not, the "+
			"player held for its chunk as before", isMoved, err)
	}
}
