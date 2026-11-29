// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes_test

import (
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// qualityRunOf is a run of chunks of a quality, a picture encoded for players, of a film under /media.
func qualityRunOf() nodeproto.Command {
	return nodeproto.Command{Work: nodeproto.Work{Type: nodeproto.CommandMakeChunks, MakeChunks: &nodeproto.MakeChunks{
		Video:  nodeproto.BytesFile{RootPath: "/media", Path: []byte("Film.mkv")},
		Stream: nodeproto.ChunkStream{Kind: nodeproto.StreamQuality, BitRateKbps: 1200, Height: 480},
	}}}
}

// newPlayingBench is the bump bench whose tank has room for every job a test gives, its node
// encoding in software or on a GPU, with runs of chunks handled.
func newPlayingBench(t *testing.T, encodesInSoftware bool) *bumpBench {
	t.Helper()
	bench := newBumpBench(t)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(bench.resolved, nil))
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(bench.resolved, nil))
	bench.sender.resources.ReaderLimits = map[string]int{"zfs:tank": 8}
	bench.sender.resources.EncodesInSoftware = encodesInSoftware
	return bench
}

// mustAssign gives job id its command at priority, which must be given to the node.
func (bench *bumpBench) mustAssign(id int64, kind jobs.Kind, priority int64, command nodeproto.Command) {
	bench.t.Helper()
	if answer := bench.assign(id, kind, priority, command); !jobqueue.IsAssigned(answer) {
		bench.t.Fatalf("job %d was answered %v; want it given to the node", id, answer)
	}
}

// A node that encodes in software and encodes a film for a player is given no other encode, which
// waits on its encode slot; lighter work runs beside it, and on a node that encodes on a GPU an encode
// does too (D324 §5).
func TestAssign_NoOtherEncodeIsGivenBesideAPlayedEncodeInSoftware(t *testing.T) {
	t.Parallel()
	software := newPlayingBench(t, true)
	if answer := software.assign(1, jobs.KindMakeChunks, jobs.PriorityPlayNow, qualityRunOf()); !jobqueue.IsAssigned(
		answer) {
		t.Fatalf("a played quality run was answered %v; want it given", answer)
	}
	parking, isParked := jobqueue.ParkingOf(software.assign(2, jobs.KindMakeChunks, jobs.PriorityLookedAt,
		runOf(nodeproto.StreamQuality)))
	if !isParked || parking.Destination != jobs.SlotDestination(1, string(nodeproto.SlotEncode)) ||
		!parking.AwaitsSignal || !parking.IsBackPressure {
		t.Errorf("a looked-at film's run beside it was parked %v on %q; want it waiting on the encode slot",
			isParked, parking.Destination)
	}
	if answer := software.assign(3, jobs.KindReadThrough, jobs.PriorityBackground, readThroughOf("/media")); !jobqueue.
		IsAssigned(answer) {
		t.Errorf("a read-through beside it was answered %v; want it given", answer)
	}
	gpu := newPlayingBench(t, false)
	gpu.mustAssign(1, jobs.KindMakeChunks, jobs.PriorityPlayNow, qualityRunOf())
	if answer := gpu.assign(2, jobs.KindMakeChunks, jobs.PriorityLookedAt, runOf(nodeproto.StreamQuality)); !jobqueue.
		IsAssigned(answer) {
		t.Errorf("a run beside a played encode on a GPU was answered %v; want it given", answer)
	}
}

// wantHoldTold checks that the node was told, next, a hold-back of lasting on the work below a play's.
func (bench *bumpBench) wantHoldTold(told nodeproto.Command, lasting time.Duration) {
	bench.t.Helper()
	if told.Type != nodeproto.CommandHoldBack || told.HoldBack == nil ||
		told.HoldBack.ForMs != lasting.Milliseconds() || told.HoldBack.BelowPriority != jobs.PriorityPlayNow {
		bench.t.Errorf("the node was sent %+v (%+v); want a hold-back of %v below a play's priority", told,
			told.HoldBack, lasting)
	}
}

// wantNoneAnswered checks that no job was resolved: none was stopped.
func (bench *bumpBench) wantNoneAnswered(why string) {
	bench.t.Helper()
	select {
	case answer := <-bench.resolved:
		bench.t.Errorf("a job was answered %v; want none, %s", answer, why)
	default:
	}
}

// A node held back, its played encode behind playback, is told to pause the work no one plays, for as
// long as the hold lasts, and is given none until the hold ends, when it is again; the paused work is
// neither told to stop nor answered, the played work runs on, and more is given (D324 §5, D582 §4).
func TestHoldBackFor_PausesWhatIsNotPlayedAndGivesNoneUntilItEnds(t *testing.T) {
	t.Parallel()
	bench := newPlayingBench(t, true)
	bench.mustAssign(1, jobs.KindMakeChunks, jobs.PriorityPlayNow, qualityRunOf())
	bench.mustAssign(2, jobs.KindReadThrough, jobs.PriorityShownInterest, readThroughOf("/media"))
	if paused := bench.exchanges.HoldBackFor(t.Context(), 1, bench.now.Now().Add(20*time.Second)); paused != 1 {
		t.Fatalf("held back, the node's work paused was %d; want the read-through alone", paused)
	}
	told := testutil.Receive(t, bench.sender.sent, "the hold-back")
	if told.Type != nodeproto.CommandHoldBack || told.HoldBack == nil || told.HoldBack.ForMs != 20_000 ||
		told.HoldBack.BelowPriority != jobs.PriorityPlayNow {
		t.Fatalf("held back, the node was told %+v; want a hold of 20 s below a play's priority", told)
	}
	bench.wantNoneAnswered("the read-through paused on its node")
	bench.wantNothingSent(t, "a hold-back stops nothing")
	// A hold ending sooner shortens none: the node is told the one that stands.
	if paused := bench.exchanges.HoldBackFor(t.Context(), 1, bench.now.Now().Add(5*time.Second)); paused != 1 {
		t.Errorf("held back again for less, the node's work paused was %d; want the read-through still", paused)
	}
	bench.wantHoldTold(testutil.Receive(t, bench.sender.sent, "the hold that stands"), 20*time.Second)
	parking, isParked := jobqueue.ParkingOf(bench.assign(3, jobs.KindReadThrough, jobs.PriorityLookedAt,
		readThroughOf("/media")))
	if !isParked || parking.Destination != jobs.PlayingDestination(1) ||
		!parking.ProbeAt.Equal(bench.now.Now().Add(20*time.Second)) || !parking.IsBackPressure {
		t.Errorf("a read-through while held back was parked %v (%+v); want it waiting on the film playing there "+
			"until the hold ends", isParked, parking)
	}
	if answer := bench.assign(4, jobs.KindMakeChunks, jobs.PriorityPlayNow, qualityRunOf()); !jobqueue.IsAssigned(
		answer) {
		t.Errorf("played work while held back was answered %v; want it given", answer)
	}
	bench.now.Advance(20 * time.Second)
	if answer := bench.assign(5, jobs.KindReadThrough, jobs.PriorityLookedAt, readThroughOf("/media")); !jobqueue.
		IsAssigned(answer) {
		t.Errorf("a read-through once the hold ended was answered %v; want it given", answer)
	}
}

// trickplayOf is a run of a video's scrub-bar pictures, of a film under /media.
func trickplayOf() nodeproto.Command {
	return nodeproto.Command{Work: nodeproto.Work{
		Type: nodeproto.CommandMakeTrickplay, MakeTrickplay: &nodeproto.MakeTrickplay{
			Video:      nodeproto.BytesFile{RootPath: "/media", Path: []byte("Film.mkv")},
			IntervalMs: 10_000, PictureWidth: 320, SheetColumns: 10, SheetRows: 10, WebPQuality: 80,
		},
	}}
}

// A hold to measure a played run alone (D572), on a node that encodes on a GPU as on one in
// software, tells the node to pause a trickplay run going there and gives none until the hold ends,
// when it is given again; the run is not stopped (D582 §4), and another player's run of a quality
// goes on.
func TestHoldBackFor_PausesATrickplayRunAndGivesNoneUntilItEndsOnAGPUToo(t *testing.T) {
	t.Parallel()
	bench := newPlayingBench(t, false)
	bench.exchanges.Handle(jobs.KindTrickplay, assignedRun(bench.resolved, nil))
	bench.mustAssign(1, jobs.KindMakeChunks, jobs.PriorityPlayNow, qualityRunOf())
	bench.mustAssign(2, jobs.KindTrickplay, jobs.PriorityBackground, trickplayOf())
	until := bench.now.Now().Add(35 * time.Second)
	if paused := bench.exchanges.HoldBackFor(t.Context(), 1, until); paused != 1 {
		t.Fatalf("held back, the node's work paused was %d; want the trickplay run alone", paused)
	}
	told := testutil.Receive(t, bench.sender.sent, "the hold-back")
	if told.Type != nodeproto.CommandHoldBack || told.HoldBack == nil || told.HoldBack.ForMs != 35_000 {
		t.Fatalf("held back, the node was told %+v; want a hold of 35 s", told)
	}
	if told.JobID != 0 || told.AttemptToken != "" {
		t.Errorf("the hold-back names job %d, attempt %q; want it no job's, so its node answers none",
			told.JobID, told.AttemptToken)
	}
	bench.wantNoneAnswered("the trickplay run paused on its node")
	parking, isParked := jobqueue.ParkingOf(bench.assign(3, jobs.KindTrickplay, jobs.PriorityBackground, trickplayOf()))
	if !isParked || parking.Destination != jobs.PlayingDestination(1) || !parking.ProbeAt.Equal(until) {
		t.Errorf("a trickplay run while held back was parked %v (%+v); want it waiting until the hold ends",
			isParked, parking)
	}
	bench.now.Advance(35 * time.Second)
	if answer := bench.assign(4, jobs.KindTrickplay, jobs.PriorityBackground, trickplayOf()); !jobqueue.IsAssigned(
		answer) {
		t.Errorf("a trickplay run once the hold ended was answered %v; want it given", answer)
	}
}

// A played film's trickplay run displaces the trickplay runs on its node that no one plays the film
// of, the one running and the one waiting alike, so the played film's scrub-bar pictures come first:
// its command names both, which the node pauses while it holds it, and neither is stopped (D582 §3);
// another background run is given behind it, and a run raised only for a film looked at waits
// on the slot as before (D573).
func TestAssign_APlayedFilmsTrickplayDisplacesTheBackgroundTrickplayOnItsNode(t *testing.T) {
	t.Parallel()
	bench := newPlayingBench(t, true)
	bench.exchanges.Handle(jobs.KindTrickplay, assignedRun(bench.resolved, nil))
	// The trickplay slot's one run and one more.
	bench.mustAssign(1, jobs.KindTrickplay, jobs.PriorityBackground, trickplayOf())
	bench.mustAssign(2, jobs.KindTrickplay, jobs.PriorityBackground, trickplayOf())
	bench.mustAssign(3, jobs.KindTrickplay, jobs.PriorityPlayNow, trickplayOf())
	background := []string{bench.sent[1].AttemptToken, bench.sent[2].AttemptToken}
	slices.Sort(background)
	if took := bench.sent[3].TakesRoomOf; !slices.Equal(took, background) || len(bench.stops) != 0 {
		t.Errorf("the played film's trickplay takes the room of %v, and the node was also sent %+v; want both "+
			"background runs' room, %v, and nothing stopped", took, bench.stops, background)
	}
	bench.wantNoneAnswered("the displaced runs paused on their node")
	if told := bench.sent[3]; told.Priority >= jobs.PriorityPersonsRequest || !told.IsPlayDriven {
		t.Errorf("the played film's trickplay was sent at %d, play-driven %v; want it play-driven at a "+
			"background priority (D580)", told.Priority, told.IsPlayDriven)
	}
	bench.mustAssign(4, jobs.KindTrickplay, jobs.PriorityBackground, trickplayOf())
	parking, isParked := jobqueue.ParkingOf(bench.assign(5, jobs.KindTrickplay, jobs.PriorityLookedAt, trickplayOf()))
	if !isParked || parking.Destination != jobs.SlotDestination(1, string(nodeproto.SlotTrickplay)) {
		t.Errorf("a looked-at film's trickplay on a full slot was parked %v on %q; want it waiting on the slot",
			isParked, parking.Destination)
	}
}

// A trickplay run its node already holds, raised as its film is played, displaces the background
// trickplay there as one given already raised does: the film's pictures do not wait for another
// film's run to end, and that run is paused, not stopped (D582 §3). A raise below a play's, a film
// looked at, displaces nothing (D573).
func TestReprioritize_ATrickplayRaisedToAPlayedFilmsDisplacesTheBackgroundTrickplayOnItsNode(t *testing.T) {
	t.Parallel()
	bench := newPlayingBench(t, true)
	bench.exchanges.Handle(jobs.KindTrickplay, assignedRun(bench.resolved, nil))
	bench.mustAssign(1, jobs.KindTrickplay, jobs.PriorityBackground, trickplayOf())
	bench.mustAssign(2, jobs.KindTrickplay, jobs.PriorityBackground, trickplayOf())
	bench.exchanges.Reprioritize(t.Context(), 2, jobs.PriorityLookedAt)
	told := testutil.Receive(t, bench.sender.sent, "the looked-at priority")
	if told.Type != nodeproto.CommandReprioritize || len(told.TakesRoomOf) != 0 {
		t.Fatalf("for a looked-at film's trickplay the node was told %+v; want its new priority alone", told)
	}
	bench.exchanges.Reprioritize(t.Context(), 2, jobs.PriorityPlayNow)
	told = testutil.Receive(t, bench.sender.sent, "the played priority")
	if told.Type != nodeproto.CommandReprioritize ||
		!slices.Equal(told.TakesRoomOf, []string{bench.sent[1].AttemptToken}) {
		t.Fatalf("for the played film's trickplay the node was told %+v; want its new priority, taking the room "+
			"of job 1's attempt, %s", told, bench.sent[1].AttemptToken)
	}
	bench.wantNothingSent(t, "the displaced run is paused on its node, not stopped")
	bench.wantNoneAnswered("the displaced run paused on its node")
}

// A hold to measure a played run is lifted as soon as its window is made, not at the time it was
// given (D573): the work it held is brought back and given again at once, and the node is told the
// hold is lifted. It never shortens a hold for an encode behind playback, which stands to its own
// end, and which the node is told again (D582 §4). A node is told of a hold while it holds work the
// hold pauses.
func TestEndHoldToMeasure_LiftsItsHoldAtOnceButNeverAHoldForAnEncodeBehindPlayback(t *testing.T) {
	t.Parallel()
	bench := newPlayingBench(t, false)
	bench.exchanges.Handle(jobs.KindTrickplay, assignedRun(bench.resolved, nil))
	bench.mustAssign(1, jobs.KindMakeChunks, jobs.PriorityPlayNow, qualityRunOf())
	bench.mustAssign(4, jobs.KindReadThrough, jobs.PriorityBackground, readThroughOf("/media"))
	bench.exchanges.HoldBackToMeasure(t.Context(), 1, bench.now.Now().Add(90*time.Second))
	if _, isParked := jobqueue.ParkingOf(bench.assign(2, jobs.KindTrickplay, jobs.PriorityBackground,
		trickplayOf())); !isParked {
		t.Fatal("a trickplay run while held to measure was given; want it held back")
	}
	bench.now.Advance(6 * time.Second)
	bench.exchanges.EndHoldToMeasure(t.Context(), 1)
	if !slices.Contains(bench.sender.unparked.list(), jobs.PlayingDestination(1)) {
		t.Errorf("the hold lifted, the work brought back was on %v; want the film playing there's",
			bench.sender.unparked.list())
	}
	bench.mustAssign(3, jobs.KindTrickplay, jobs.PriorityBackground, trickplayOf())
	if len(bench.stops) != 2 {
		t.Fatalf("held to measure and the hold lifted, the node was sent %+v; want the hold and its lifting",
			bench.stops)
	}
	bench.wantHoldTold(bench.stops[0], 90*time.Second)
	bench.wantHoldTold(bench.stops[1], 0)

	behind := newPlayingBench(t, true)
	behind.mustAssign(1, jobs.KindMakeChunks, jobs.PriorityPlayNow, qualityRunOf())
	behind.mustAssign(3, jobs.KindReadThrough, jobs.PriorityBackground, readThroughOf("/other"))
	behindUntil := behind.now.Now().Add(20 * time.Second)
	behind.exchanges.HoldBackFor(t.Context(), 1, behindUntil)
	behind.exchanges.HoldBackToMeasure(t.Context(), 1, behind.now.Now().Add(90*time.Second))
	behind.exchanges.EndHoldToMeasure(t.Context(), 1)
	for _, lasting := range []time.Duration{20 * time.Second, 90 * time.Second, 20 * time.Second} {
		behind.wantHoldTold(testutil.Receive(t, behind.sender.sent, "a hold-back"), lasting)
	}
	parking, isParked := jobqueue.ParkingOf(behind.assign(2, jobs.KindReadThrough, jobs.PriorityBackground,
		readThroughOf("/media")))
	if !isParked || !parking.ProbeAt.Equal(behindUntil) {
		t.Errorf("with an encode behind playback, the measuring hold lifted, a read-through was parked %v (%+v); "+
			"want it held back to the encode's hold's end", isParked, parking)
	}
	if slices.Contains(behind.sender.unparked.list(), jobs.PlayingDestination(1)) {
		t.Error("the measuring hold lifted under an encode's hold brought its work back; want it left held")
	}
}

// A node holding only played work is told of no hold, having nothing to pause, and none is counted
// as held back; it is given no other work until the hold ends all the same (D582 §4).
func TestHoldBackFor_TellsNothingToANodeWithNoWorkToPause(t *testing.T) {
	t.Parallel()
	bench := newPlayingBench(t, false)
	bench.mustAssign(1, jobs.KindMakeChunks, jobs.PriorityPlayNow, qualityRunOf())
	until := bench.now.Now().Add(20 * time.Second)
	if paused := bench.exchanges.HoldBackFor(t.Context(), 1, until); paused != 0 {
		t.Errorf("held back with only a played encode, %d attempts were counted; want none", paused)
	}
	bench.wantNothingSent(t, "a node with no work to pause is told of no hold")
	parking, isParked := jobqueue.ParkingOf(bench.assign(2, jobs.KindReadThrough, jobs.PriorityBackground,
		readThroughOf("/media")))
	if !isParked || !parking.ProbeAt.Equal(until) {
		t.Errorf("held back, a read-through was parked %v (%+v); want it held back to the hold's end",
			isParked, parking)
	}
}
