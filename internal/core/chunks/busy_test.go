// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"bytes"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// busyStage is a chunks service whose picture's first run a test hands node 1 again and again.
type busyStage struct {
	runsFixture
	clock *clocktest.Fake
	logs  *bytes.Buffer
	job   jobs.Job
	next  int64
}

func newBusyStage(t *testing.T) *busyStage {
	t.Helper()
	fixture := runsOnAFakeNode(t)
	fakeClock, isFake := fixture.service.clock.(*clocktest.Fake)
	if !isFake {
		t.Fatal("the fixture's clock is not a fake")
	}
	stage := &busyStage{runsFixture: fixture, clock: fakeClock, logs: &bytes.Buffer{}, next: 20}
	stage.service.logger = slog.New(slog.NewTextHandler(stage.logs, nil))
	ensured(t, stage.service, Stream{Kind: nodeproto.StreamPicture}, 0)
	stage.queue.mutex.Lock()
	request := stage.queue.requests[0]
	stage.queue.mutex.Unlock()
	stage.job = jobs.Job{
		Kind: jobs.KindMakeChunks, Target: request.Target, ArgsJSON: request.ArgsJSON, Priority: request.Priority,
	}
	return stage
}

// ends gives the run to node 1 as a new attempt, which ends as report says, and returns how its job
// ended.
func (stage *busyStage) ends(t *testing.T, report nodeproto.MakeChunksReport) error {
	t.Helper()
	job := stage.job
	job.ID, stage.next = stage.next, stage.next+1
	ended := stage.resolver.Start(t, stage.service.HandleMakeChunks, job)
	stage.service.reported(t, testutil.Receive(t, stage.node.sent, "the run's command"), report)
	return testutil.Receive(t, ended, "the run's job to end")
}

// busyReport is node 1's word that its card refused the run an encode session.
var busyReport = nodeproto.MakeChunksReport{
	State: nodeproto.RunRefused, LastChunk: -1, RefusalCode: nodeproto.RefusedBusy,
	Refusal: "[h264_nvenc @ 0x5] OpenEncodeSessionEx failed: incompatible client key (21): (no details)",
}

// wantSnoozed fails unless the job ended waiting wait from now, at no cost of an attempt.
func (stage *busyStage) wantSnoozed(t *testing.T, ending error, wait time.Duration, what string) {
	t.Helper()
	until, isSnoozed := jobqueue.SnoozedUntil(ending)
	if !isSnoozed || !until.Equal(stage.clock.Now().Add(wait)) || jobs.IsMarkedPermanent(ending) {
		t.Fatalf("%s: the job ended %v, snoozed %t until +%v; want it waiting %v", what, ending, isSnoozed,
			until.Sub(stage.clock.Now()), wait)
	}
}

// A run its node's card refused an encode session, its sessions all open, waits and is tried again,
// at no cost of an attempt, 2 s after each refusal (D683): never counted as FFmpeg failing at its
// chunk, so a busy card gives no chunk up for good, however often its runs are refused at it (D667,
// amending D663 note a; D682 §1). A run that ends otherwise starts the waits afresh. Each refusal is
// logged at info. It walks two refusals after each of two runs done and no more in a row: a third
// gives the quality up (D682), so five in a row, as it walked while the waits doubled, cannot happen.
func TestHandleMakeChunks_ARunTheCardRefusedWaitsAndIsNeverGivenUpAsFailing(t *testing.T) {
	t.Parallel()
	stage := newBusyStage(t)
	stage.wantSnoozed(t, stage.ends(t, busyReport), 2*time.Second, "the first refusal")
	stage.clock.Advance(2 * time.Second)
	for round := range 2 {
		if ending := stage.ends(t, nodeproto.MakeChunksReport{State: nodeproto.RunDone, LastChunk: 0}); ending != nil {
			t.Fatalf("a run done ended its job %v", ending)
		}
		for refusal, wait := range []time.Duration{2 * time.Second, 2 * time.Second} {
			what := fmt.Sprintf("refusal %d after run done %d", refusal+1, round+1)
			stage.wantSnoozed(t, stage.ends(t, busyReport), wait, what)
			stage.clock.Advance(wait)
		}
	}
	err := stage.service.Ensure(t.Context(), 1, OnKeyframes, Stream{Kind: nodeproto.StreamPicture}, 0)
	if err != nil {
		t.Errorf("an ask after five refusals by a busy card was %v; want it waiting on the run", err)
	}
	logged := stage.logs.String()
	if strings.Count(logged, "logEvent=chunkRunCardBusy ") != 5 || strings.Contains(logged, "level=WARN") ||
		strings.Contains(logged, "chunkFailedAgainNotRetried") {
		t.Errorf("the log says %q; want each of the five refusals at info, and nothing given up", logged)
	}
}

// A store whose runs the card refused for 4 s, the tries at 0, 2 and 4 s, is given up as too busy: its
// job ends, and its players are told at their next ask that the server has no room to make it while
// it makes others (ErrNoRoomToMake, D250 §6), not that the film cannot be made; the giving up is
// warned of once. A stall's new ask starts the refusals afresh (D667, D682 §1, D683).
func TestHandleMakeChunks_ARunTheCardRefusedPastTheBoundIsGivenUpAsTooBusyNotAsFailing(t *testing.T) {
	t.Parallel()
	stage := newBusyStage(t)
	picture := Stream{Kind: nodeproto.StreamPicture}
	stage.wantSnoozed(t, stage.ends(t, busyReport), 2*time.Second, "the first refusal, at 0 s")
	stage.clock.Advance(2 * time.Second)
	stage.wantSnoozed(t, stage.ends(t, busyReport), 2*time.Second, "the second refusal, at 2 s")
	stage.clock.Advance(2 * time.Second)
	if ending := stage.ends(t, busyReport); !jobs.IsMarkedPermanent(ending) {
		t.Fatalf("the third refusal, at 4 s, ended the job %v; want it ended for good", ending)
	}
	err := stage.service.Ensure(t.Context(), 1, OnKeyframes, picture, 0)
	if !errors.Is(err, ErrNoRoomToMake) || errors.Is(err, ErrCannotBeMade) {
		t.Errorf("an ask after the card stayed busy was %v; want ErrNoRoomToMake", err)
	}
	logged := stage.logs.String()
	if strings.Count(logged, "level=WARN") != 1 || !strings.Contains(logged, "logEvent=chunkRunCardBusyGivenUp") ||
		!strings.Contains(logged, "offeredAgainAtMs=") {
		t.Errorf("the log says %q; want the giving up warned of once, with when it is offered again", logged)
	}
	stage.service.runs.unevict(testStoreDir(t, stage.service, picture, mustGrid(t, stage.service).ID())) // a stall
	ensured(t, stage.service, picture, 0)
	stage.wantSnoozed(t, stage.ends(t, busyReport), busyCardWait, "a refusal after a stall's new ask")
}

// A store its busy card gave up is offered again a minute after it was, by the service's clock, with
// no stall to ask for it: until then a player's ask is refused (ErrNoRoomToMake); from then an ask
// queues a run as any ask does, and a refusal of it is its store's first again (D682 §2). A player that
// stepped down a quality never stalls on the one given up, and found it refused for the rest of its
// playback, the card free (the GPU test machine, 2026-12-12).
func TestHandleMakeChunks_AStoreTheBusyCardGaveUpIsOfferedAgainAMinuteLater(t *testing.T) {
	t.Parallel()
	stage := newBusyStage(t)
	picture := Stream{Kind: nodeproto.StreamPicture}
	stage.wantSnoozed(t, stage.ends(t, busyReport), 2*time.Second, "the first refusal")
	stage.clock.Advance(2 * time.Second)
	stage.wantSnoozed(t, stage.ends(t, busyReport), 2*time.Second, "the second refusal")
	stage.clock.Advance(2 * time.Second)
	if ending := stage.ends(t, busyReport); !jobs.IsMarkedPermanent(ending) {
		t.Fatalf("the third refusal ended the job %v; want the store given up", ending)
	}
	stage.clock.Advance(59 * time.Second)
	err := stage.service.Ensure(t.Context(), 1, OnKeyframes, picture, 0)
	if !errors.Is(err, ErrNoRoomToMake) {
		t.Errorf("an ask 59 s after the giving up was %v; want ErrNoRoomToMake", err)
	}
	stage.queue.mutex.Lock()
	queuedBefore := len(stage.queue.requests)
	stage.queue.mutex.Unlock()
	stage.clock.Advance(time.Second)
	ensured(t, stage.service, picture, 0)
	stage.queue.mutex.Lock()
	queuedAfter := len(stage.queue.requests)
	stage.queue.mutex.Unlock()
	if queuedAfter != queuedBefore+1 {
		t.Errorf("an ask a minute after the giving up queued %d runs; want 1", queuedAfter-queuedBefore)
	}
	stage.wantSnoozed(t, stage.ends(t, busyReport), 2*time.Second, "a refusal once offered again")
}
