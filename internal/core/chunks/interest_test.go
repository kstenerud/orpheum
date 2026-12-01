// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// wanting is what film 1's players want, as the playbacks would say it (InterestsBy), changed as a
// test moves them.
type wanting struct {
	mutex     sync.Mutex
	interests []Interest
}

// wantedBy has service's runs read their interests from a wanting, empty to start.
func wantedBy(service *Service) *wanting {
	wanted := &wanting{}
	service.InterestsBy(func(fileID int64) []Interest {
		wanted.mutex.Lock()
		defer wanted.mutex.Unlock()
		if fileID != 1 {
			return nil
		}
		return slices.Clone(wanted.interests)
	})
	return wanted
}

// say replaces what film 1's players want.
func (wanted *wanting) say(interests ...Interest) {
	wanted.mutex.Lock()
	defer wanted.mutex.Unlock()
	wanted.interests = interests
}

// askedFor is a player's ask for chunk wanted of film 1's stream, as Want makes it: the film's runs
// no player wants stopped, then the chunk ensured.
func askedFor(t *testing.T, service *Service, stream Stream, wanted int) {
	t.Helper()
	if err := service.StopUnwanted(t.Context(), 1); err != nil {
		t.Fatal(err)
	}
	ensured(t, service, stream, wanted)
}

// playingAt is a player wanting stream from chunk n of the fixture's film, ten seconds a chunk.
func playingAt(stream Stream, n int) Interest {
	return Interest{StreamName: stream.Name(), PositionMs: int64(n) * 10_000}
}

// A player that seeks away from a run stops it, queued or running, and its new place's run is queued;
// a seek back does the same: no one wants the run it left (D309 §2, after D250 §5's distances).
func TestStopUnwanted_APlayerThatSeeksAwayStopsTheRunItLeft(t *testing.T) {
	t.Parallel()
	queue, cache := jobsQueue(t)
	service, _ := chunksFixture(t, queue, fakeNode{})
	wanted := wantedBy(service)
	picture := Stream{Kind: nodeproto.StreamPicture}
	wanted.say(playingAt(picture, 3))
	askedFor(t, service, picture, 3)
	for _, soughtTo := range []int{63, 3} {
		wanted.say(playingAt(picture, soughtTo))
		askedFor(t, service, picture, soughtTo)
		runs := openRuns(t, cache)
		if len(runs) != 1 {
			t.Fatalf("after a seek to chunk %d, the runs queued = %+v; want the seek's alone", soughtTo, runs)
		}
		for _, args := range runs {
			if args.FirstChunk != soughtTo {
				t.Errorf("after a seek to chunk %d, the queued run is %+v; want the seek's", soughtTo, args)
			}
		}
	}
}

// A run its player still plays into, or will within a minute of film, goes on however the player
// moved: forward inside it, nearer than a run not measured yet is left for (24 s, D353), or back to a
// little before it, where a short run fills the gap.
func TestStopUnwanted_ARunItsPlayerWillReachWithinAMinuteGoesOn(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	wanted := wantedBy(service)
	picture := Stream{Kind: nodeproto.StreamPicture}
	wanted.say(playingAt(picture, 10))
	askedFor(t, service, picture, 10)
	service.runs.begin(testStoreDir(t, service, picture, mustGrid(t, service).ID()), 10, 39, 21, 1, service.clock.Now())
	for _, to := range []int{12, 8} {
		wanted.say(playingAt(picture, to))
		askedFor(t, service, picture, to)
	}
	if len(queue.cancelledFirsts) != 0 {
		t.Errorf("the runs cancelled start at %v; want none", queue.cancelledFirsts)
	}
	want := []askedRun{
		{stream: "picture", firstChunk: 10, lastChunk: 39}, {stream: "picture", firstChunk: 8, lastChunk: 9},
	}
	if runs := queue.runs(t, service); !slices.Equal(runs, want) {
		t.Errorf("the runs asked for = %+v; want the first, and the gap before it", runs)
	}
}

// A jump that lands just before a run still waiting in the queue starts one run from where it landed
// in its place: left, the queue, which keeps one job of a store queued, folded the jump's run into it,
// and the jump waited for chunks after its own (D286 §1).
func TestEnsure_AJumpJustBeforeAQueuedRunStartsOneRunWhereItLanded(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	wanted := wantedBy(service)
	picture := Stream{Kind: nodeproto.StreamPicture}
	wanted.say(playingAt(picture, 10))
	askedFor(t, service, picture, 10)
	wanted.say(playingAt(picture, 8))
	askedFor(t, service, picture, 8)
	if !slices.Equal(queue.cancelledFirsts, []int{10}) {
		t.Errorf("the runs cancelled start at %v; want the queued run from 10", queue.cancelledFirsts)
	}
	want := []askedRun{
		{stream: "picture", firstChunk: 10, lastChunk: 39}, {stream: "picture", firstChunk: 8, lastChunk: 37},
	}
	if runs := queue.runs(t, service); !slices.Equal(runs, want) {
		t.Errorf("the runs asked for = %+v; want the jump's, from 8 through five minutes", runs)
	}
}

// A run past chunks already made is where a player on them goes next, however far ahead it starts:
// cut, the next ask queued it again and each ask cut it again, without end (the owner's test,
// 2026-10-12).
func TestStopUnwanted_APlayerOnMadeChunksWantsTheRunThatMakesWhatFollowsThem(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	wanted := wantedBy(service)
	sound := Stream{Kind: nodeproto.StreamSound, SoundKbps: 96}
	dir := testStoreDir(t, service, sound, mustGrid(t, service).ID())
	service.runs.madeThrough(dir, 0, 19) // ten chunks before the run made, by a run since ended
	wanted.say(playingAt(sound, 20))
	askedFor(t, service, sound, 20)
	wanted.say(playingAt(sound, 8))
	askedFor(t, service, sound, 8)
	if len(queue.cancelledFirsts) != 0 {
		t.Errorf("the runs cancelled start at %v; want none, the run from 20 making what follows the made chunks",
			queue.cancelledFirsts)
	}
}

// A run of a quality its player left goes the moment the player says so, whatever its speed: the
// node had two 720p runs left from before the player moved to 360p, one measured slow, and the 360p
// run the player needed was evicted in their place (the owner's Arkons on the production NAS, 2026-10-17). One
// player wants one quality at a time (D309 §1, §2).
func TestStopUnwanted_ARunOfAQualityItsPlayerLeftStops(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	wanted := wantedBy(service)
	high, low := quality(1200, 480), quality(700, 432)
	wanted.say(playingAt(high, 3))
	askedFor(t, service, high, 3)
	wanted.say(playingAt(low, 5))
	askedFor(t, service, low, 5)
	if !slices.Equal(queue.cancelledFirsts, []int{3}) {
		t.Fatalf("the runs cancelled start at %v; want the left quality's, from 3", queue.cancelledFirsts)
	}
	if service.runs.hasRun(testStoreDir(t, service, high, mustGrid(t, service).ID())) {
		t.Error("the left quality still has a run; want it forgotten")
	}
	if !service.runs.hasRun(testStoreDir(t, service, low, mustGrid(t, service).ID())) {
		t.Error("the quality the player plays has no run; want it kept")
	}
}

// A paused player wants only chunkKeptAheadSeconds after it, 30 s: its run makes that and stops,
// so a tab paused for an hour holds no encoder, and playing again starts at once (D309 §7). Once no
// one wants a film at all, as when every interest lapsed, each step of a run stops it (§3).
func TestStopUnwanted_APausedPlayersRunStopsOnceWhatItKeepsAheadIsMade(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	wanted := wantedBy(service)
	picture := Stream{Kind: nodeproto.StreamPicture}
	dir := testStoreDir(t, service, picture, mustGrid(t, service).ID())
	paused := playingAt(picture, 3)
	paused.IsStopped = true
	wanted.say(paused)
	askedFor(t, service, picture, 3)
	service.runs.madeThrough(dir, 3, 4) // through 50 s: the 30 s from 30 s end in chunk 5
	if err := service.StopUnwanted(t.Context(), 1); err != nil {
		t.Fatal(err)
	}
	if len(queue.cancelledFirsts) != 0 {
		t.Fatalf("with chunk 4 made: cancelled %v; want the run going on to make chunk 5", queue.cancelledFirsts)
	}
	service.runs.madeThrough(dir, 3, 5)
	if err := service.StopUnwanted(t.Context(), 1); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(queue.cancelledFirsts, []int{3}) {
		t.Fatalf("with the 30 s made: cancelled %v; want the run from 3", queue.cancelledFirsts)
	}

	wanted.say(playingAt(picture, 40))
	askedFor(t, service, picture, 40)
	wanted.say()
	if err := service.StopUnwanted(t.Context(), 1); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(queue.cancelledFirsts, []int{3, 40}) {
		t.Errorf("with no one wanting the film: cancelled %v; want the run from 40 too", queue.cancelledFirsts)
	}
}

// A paused player filling its buffer starts no run past what it keeps ahead: one was queued at each
// ask and stopped within a second (staging, 2026-10-18). The server's own start of a player's run,
// as it starts or stalls, before its interest is recorded, still starts one.
func TestAskedFor_APausedPlayerStartsNoRunPastWhatItKeepsAhead(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	wanted := wantedBy(service)
	picture := Stream{Kind: nodeproto.StreamPicture}
	service.runs.madeThrough(testStoreDir(t, service, picture, mustGrid(t, service).ID()), 3, 8)
	paused := playingAt(picture, 3)
	paused.IsStopped = true
	wanted.say(paused)
	if err := service.askedFor(t.Context(), 0, 1, OnKeyframes, picture, 6); err != nil {
		t.Fatal(err)
	}
	if runs := queue.runs(t, service); len(runs) != 0 {
		t.Fatalf("a paused player's ask queued %+v; want nothing past the 30 s it keeps ahead", runs)
	}
	ensured(t, service, picture, 6)
	if runs := queue.runs(t, service); len(runs) != 1 || runs[0].firstChunk != 9 {
		t.Errorf("the server's own start queued %+v; want one from chunk 9", runs)
	}
}

// A run stopped as its player's request ends is still cancelled: the tracker forgets it before its
// job is cancelled, and a cancel on the request's context, cut short, left its job making chunks no
// one wanted, the server no longer knowing of it (a paused Firefox on staging, 2026-10-18).
func TestStopUnwanted_ARunStoppedAsItsRequestEndsIsStillCancelled(t *testing.T) {
	t.Parallel()
	queue, cache := jobsQueue(t)
	service, _ := chunksFixture(t, queue, fakeNode{})
	wanted := wantedBy(service)
	picture := Stream{Kind: nodeproto.StreamPicture}
	wanted.say(playingAt(picture, 3))
	askedFor(t, service, picture, 3)
	wanted.say()
	ended, end := context.WithCancel(t.Context())
	end()
	if err := service.StopUnwanted(ended, 1); err != nil {
		t.Fatalf("stopping as the request ended: %v; want the run cancelled all the same", err)
	}
	if runs := openRuns(t, cache); len(runs) != 0 {
		t.Errorf("the runs open after the stop = %+v; want none", runs)
	}
}

// A paused player's ask for a file of its film, as the API makes it (Want), starts no run past what it
// keeps ahead: Want planned as the server's own start, which wants every run, and a paused player
// filling its buffer queued one at each ask (staging, 2026-10-18).
func TestWant_APausedPlayersAskStartsNoRunPastWhatItKeepsAhead(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	wanted := wantedBy(service)
	picture := Stream{Kind: nodeproto.StreamPicture}
	dir := testStoreDir(t, service, picture, mustGrid(t, service).ID())
	service.runs.madeThrough(dir, 3, 8)
	paused := playingAt(picture, 3)
	paused.IsStopped = true
	wanted.say(paused)
	file := StoreFile{fileID: 1, kind: OnKeyframes, stream: picture, storeDir: dir, runFrom: 9, chunk: 9}
	if err := service.Want(t.Context(), file); err != nil {
		t.Fatal(err)
	}
	if runs := queue.runs(t, service); len(runs) != 0 {
		t.Errorf("a paused player's ask queued %+v; want nothing past the 30 s it keeps ahead", runs)
	}
}

// A player that seeks forward inside a run, more than a minute of film past what it makes, stops it,
// playing or paused there, and its ask starts a run where it landed: left, the run was wanted for
// covering the jump's chunk, the jump's ask started none, and the player waited for the run from near
// the film's start to get there until it gave up (the owner's film on staging, 2026-10-26).
func TestStopUnwanted_APlayerThatSeeksFarIntoARunStopsItAndStartsItsOwn(t *testing.T) {
	t.Parallel()
	for _, isPaused := range []bool{false, true} {
		queue := newFakeQueue()
		service, _ := chunksFixture(t, queue, fakeNode{})
		wanted := wantedBy(service)
		picture := Stream{Kind: nodeproto.StreamPicture}
		dir := testStoreDir(t, service, picture, mustGrid(t, service).ID())
		wanted.say(playingAt(picture, 1))
		askedFor(t, service, picture, 1)
		service.runs.begin(dir, 1, 30, 21, 1, service.clock.Now())
		service.runs.madeThrough(dir, 1, 2)
		landed := playingAt(picture, 24)
		landed.IsStopped = isPaused
		wanted.say(landed)
		file := StoreFile{fileID: 1, kind: OnKeyframes, stream: picture, storeDir: dir, runFrom: 24, chunk: 24}
		if err := service.Want(t.Context(), file.AsSought()); err != nil {
			t.Fatal(err)
		}
		if !slices.Equal(queue.cancelledFirsts, []int{1}) {
			t.Errorf("paused %v: a seek 210 s past what the run makes cancelled %v; want the run from 1",
				isPaused, queue.cancelledFirsts)
		}
		runs := queue.runs(t, service)
		if len(runs) != 2 || runs[1].firstChunk != 24 {
			t.Errorf("paused %v: the runs asked for = %+v; want the first, then one from the jump's chunk 24",
				isPaused, runs)
		}
	}
}

// A store's init asked for from where its playback last reported, far behind where its player now
// wants the stream, starts no run there: the jump's chunk, asked for beside it, starts the run from
// where the player is, which makes the init too, and is the run said to make it. Left, the init's run,
// from where the player had been before it jumped, covered the jump's chunk and kept it waiting, and
// the init's wait said no run covered it (the owner's film, 2026-10-26).
func TestWant_AnInitAskedForFarBehindWhereThePlayerIsStartsNoRunThere(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	wanted := wantedBy(service)
	quality := Stream{Kind: nodeproto.StreamPicture}
	dir := testStoreDir(t, service, quality, mustGrid(t, service).ID())
	wanted.say(playingAt(quality, 24))
	init := StoreFile{fileID: 1, kind: OnKeyframes, stream: quality, storeDir: dir, isInit: true, runFrom: 1}
	chunk := StoreFile{fileID: 1, kind: OnKeyframes, stream: quality, storeDir: dir, runFrom: 24, chunk: 24}
	for _, file := range []StoreFile{init.AsSought(), chunk.AsSought()} {
		if err := service.Want(t.Context(), file); err != nil {
			t.Fatal(err)
		}
	}
	runs := queue.runs(t, service)
	if len(runs) != 1 || runs[0].firstChunk != 24 {
		t.Errorf("the runs asked for = %+v; want one, from the jump's chunk 24", runs)
	}
	if run, isCovered := service.CoveringRun(init); !isCovered || run.First != 24 {
		t.Errorf("the run said to make the init = %+v, %v; want the jump's, from 24", run, isCovered)
	}
}

// A run stopped as no player wants it says what the players of its stream want, and an ask that
// planned no run says so with them: a paused player's run stopped read in the log as a playing
// player's cut, and an init answered "ask again" as one no run would make (the owner's film,
// 2026-10-26).
func TestStopUnwanted_SaysWhatThePlayersOfTheStreamWant(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	var logs bytes.Buffer
	service.logger = slog.New(slog.NewJSONHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	wanted := wantedBy(service)
	picture := Stream{Kind: nodeproto.StreamPicture}
	dir := testStoreDir(t, service, picture, mustGrid(t, service).ID())
	wanted.say(playingAt(picture, 3))
	askedFor(t, service, picture, 3)
	service.runs.madeThrough(dir, 3, 6)
	paused := playingAt(picture, 3)
	paused.IsStopped = true
	wanted.say(paused)
	if err := service.StopUnwanted(t.Context(), 1); err != nil {
		t.Fatal(err)
	}
	init := StoreFile{fileID: 1, kind: OnKeyframes, stream: picture, storeDir: dir, isInit: true, runFrom: 40}
	if err := service.Want(t.Context(), init); err != nil {
		t.Fatal(err)
	}
	for _, line := range []string{
		testutil.EventInJSON("unwantedChunkRunStopped"),
		`"streamInterests":["stopped at 30000 ms, keeping to 60000 ms"]`,
		testutil.EventInJSON("noRunPlanned"), `"wantedChunk":40`,
	} {
		if !strings.Contains(logs.String(), line) {
			t.Errorf("the log lacks %s:\n%s", line, logs.String())
		}
	}
}

// A run stopped as no player wants it, and an ask that planned no run, say where every player of the
// film wants each stream from, each stream's position its own (D355 §5): the paused picture's run
// beside the sound it plays from elsewhere.
func TestStopUnwanted_SaysWhereEachStreamOfTheFilmIsWanted(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	var logs bytes.Buffer
	service.logger = slog.New(slog.NewJSONHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	wanted := wantedBy(service)
	picture := Stream{Kind: nodeproto.StreamPicture}
	sound := Stream{Kind: nodeproto.StreamSound, SoundKbps: 96}
	dir := testStoreDir(t, service, picture, mustGrid(t, service).ID())
	wanted.say(playingAt(picture, 3), playingAt(sound, 2))
	askedFor(t, service, picture, 3)
	service.runs.madeThrough(dir, 3, 6)
	paused := playingAt(picture, 3)
	paused.IsStopped = true
	wanted.say(paused, playingAt(sound, 2))
	if err := service.StopUnwanted(t.Context(), 1); err != nil {
		t.Fatal(err)
	}
	init := StoreFile{fileID: 1, kind: OnKeyframes, stream: picture, storeDir: dir, isInit: true, runFrom: 40}
	if err := service.Want(t.Context(), init); err != nil {
		t.Fatal(err)
	}
	film := `"filmInterests":["` + picture.Name() + `: stopped at 30000 ms, keeping to 60000 ms","` +
		sound.Name() + `: playing from 20000 ms"]`
	for _, msg := range []string{
		testutil.EventInJSON("unwantedChunkRunStopped"),
		testutil.EventInJSON("noRunPlanned"),
	} {
		if !strings.Contains(logs.String(), msg) || strings.Count(logs.String(), film) != 2 {
			t.Errorf("the log lacks %s with %s:\n%s", msg, film, logs.String())
		}
	}
}

// A player's word that it will step down to a picture plans that picture's run from the chunk it will
// step down at, as its ask there would, before it asks for any of it (D532 §1): a Fire TV stepping
// down for its buffer's memory met the quality unmade and stalled (film 200 on staging,
// 2026-11-21). A name it is not offered, or one of sound, plans nothing and refuses nothing.
func TestForesee_PlansThePicturesRunFromWhereThePlayerWillStepDown(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	quality, isStream := StreamNamed("q1200k480p")
	if !isStream {
		t.Fatal("q1200k480p names no stream")
	}
	wantedBy(service).say(playingAt(quality, 3))
	playback := Playback{FileID: 1, IsSourcePictureDecodable: true}
	fromMs := mustGrid(t, service).StartsMs[3]
	for _, name := range []string{"q1k1p", "sound0-96k"} {
		if err := service.Foresee(t.Context(), playback, name, fromMs); err != nil {
			t.Errorf("a step down to %s = %v; want nothing refused", name, err)
		}
	}
	if runs := queue.runs(t, service); len(runs) != 0 {
		t.Fatalf("the runs asked for = %+v; want none for a picture not offered", runs)
	}
	if err := service.Foresee(t.Context(), playback, quality.Name(), fromMs); err != nil {
		t.Fatal(err)
	}
	if runs := queue.runs(t, service); len(runs) != 1 || runs[0].stream != quality.Name() || runs[0].firstChunk != 3 {
		t.Errorf("the runs asked for = %+v; want one of %s from chunk 3", runs, quality.Name())
	}
}

// cancelFailingQueue is the fake queue, but for a cancel of the runs of one store's row, which fails.
type cancelFailingQueue struct {
	*fakeQueue
	failing int64
}

func (queue cancelFailingQueue) CancelMatching(
	ctx context.Context, kind jobs.Kind, target jobs.Target, match func(argsJSON string) bool,
) (int, error) {
	if target.ChunkStoreID == queue.failing {
		return 0, errors.New("the cache is gone")
	}
	return queue.fakeQueue.CancelMatching(ctx, kind, target, match)
}

// unwantedRunsOfTwoStores gives the service a run of each of two qualities of film 1, from chunk 3
// of store row 1 and from chunk 6 of row 2, queued as the queue holds them.
func unwantedRunsOfTwoStores(t *testing.T, service *Service, queue *fakeQueue) {
	t.Helper()
	grid := mustGrid(t, service)
	for row, each := range []struct {
		stream Stream
		first  int
	}{{quality(1200, 480), 3}, {quality(700, 432), 6}} {
		dir := testStoreDir(t, service, each.stream, grid.ID())
		service.runs.knowGrid(dir, grid)
		service.runs.knowStoreID(dir, int64(row+1))
		service.runs.begin(dir, each.first, each.first+2, int64(10+row), 1, service.clock.Now())
		args, err := json.Marshal(runArgs{FirstChunk: each.first, LastChunk: each.first + 2})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := queue.Enqueue(t.Context(), jobs.Request{
			Kind: jobs.KindMakeChunks, Target: jobs.Target{ChunkStoreID: int64(row + 1)}, ArgsJSON: string(args),
		}); err != nil {
			t.Fatal(err)
		}
	}
}

// A cancel that fails stops none of the other runs no player wants: each is cancelled, and the
// failure returned. Returned at the first, it left the runs after it making what no one wanted, the
// tracker having forgotten them (the queue audit, 2026-11-23).
func TestStopUnwanted_ACancelThatFailsStopsTheOthersAllTheSame(t *testing.T) {
	t.Parallel()
	queue := cancelFailingQueue{fakeQueue: newFakeQueue(), failing: 1}
	service, _ := chunksFixture(t, queue, fakeNode{})
	unwantedRunsOfTwoStores(t, service, queue.fakeQueue)
	wantedBy(service)
	if err := service.StopUnwanted(t.Context(), 1); err == nil {
		t.Error("a stop whose cancel failed answered nil; want its failure")
	}
	if !slices.Equal(queue.cancelledFirsts, []int{6}) {
		t.Errorf("the runs cancelled = %v; want the run from chunk 6, whose cancel did not fail", queue.cancelledFirsts)
	}
}

// A run's progress is taken though another run's stop fails: the failure is said, not returned as
// this run's refusal, which stopped a run its player wanted on its node and failed its job (the queue
// audit, 2026-11-23).
func TestTakeProgress_AnotherRunsStopFailingRefusesNothing(t *testing.T) {
	t.Parallel()
	queue := cancelFailingQueue{fakeQueue: newFakeQueue(), failing: 2}
	service, _ := chunksFixture(t, queue, fakeNode{})
	unwantedRunsOfTwoStores(t, service, queue.fakeQueue)
	wanted := quality(1200, 480)
	wantedBy(service).say(playingAt(wanted, 3))
	grid := mustGrid(t, service)
	command := nodeproto.MakeChunks{
		StoreDir: testStoreDir(t, service, wanted, grid.ID()), FirstChunk: 3, BoundsMs: grid.StartsMs[3:7],
	}
	madeThrough := 3
	if err := service.takeProgress(t.Context(), nodes.Attempt{
		JobID: 10, Kind: jobs.KindMakeChunks, NodeID: 1, Work: nodeproto.Work{MakeChunks: &command},
	}, nodeproto.Progress{JobID: 10, State: nodeproto.ProgressRunning, ChunksMadeThrough: &madeThrough}); err != nil {
		t.Errorf("the wanted run's progress, as another run's stop failed = %v; want nil", err)
	}
}

// A run cancelled with its jobs, cut ahead of a player that asked just behind it or stopped as no
// player wants it after a seek, is said at info by its store's row, never its store's directory, which
// may hold a path, but at debug (the logging drill of 2026-12-01).
func TestStopUnwanted_ARunStoppedIsLoggedByItsStoreNotItsDirectoryAboveDebug(t *testing.T) {
	t.Parallel()
	type stopping func(t *testing.T, service *Service, wanted *wanting, picture Stream, dir string)
	for event, stops := range map[string]stopping{
		"unwantedChunkRunStopped": func(t *testing.T, service *Service, wanted *wanting, picture Stream, dir string) {
			t.Helper()
			wanted.say(playingAt(picture, 1))
			askedFor(t, service, picture, 1)
			service.runs.begin(dir, 1, 30, 21, 1, service.clock.Now())
			service.runs.madeThrough(dir, 1, 2)
			wanted.say(playingAt(picture, 24))
			file := StoreFile{fileID: 1, kind: OnKeyframes, stream: picture, storeDir: dir, runFrom: 24, chunk: 24}
			if err := service.Want(t.Context(), file.AsSought()); err != nil {
				t.Fatal(err)
			}
		},
		"chunkRunCutAhead": func(t *testing.T, service *Service, wanted *wanting, picture Stream, _ string) {
			t.Helper()
			wanted.say(playingAt(picture, 10))
			askedFor(t, service, picture, 10)
			wanted.say(playingAt(picture, 9))
			askedFor(t, service, picture, 9)
		},
	} {
		service, _ := chunksFixture(t, newFakeQueue(), fakeNode{})
		var logs bytes.Buffer
		service.logger = slog.New(slog.NewJSONHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
		picture := Stream{Kind: nodeproto.StreamPicture}
		stops(t, service, wantedBy(service), picture, testStoreDir(t, service, picture, mustGrid(t, service).ID()))
		said, debugged := 0, 0
		for _, line := range testutil.LinesWith(logs.String(), event) {
			if strings.Contains(line, `"level":"DEBUG"`) {
				debugged++
				if !strings.Contains(line, `"storeDir":`) {
					t.Errorf("%s: the stop's debug line has no store directory: %s", event, line)
				}
				continue
			}
			said++
			if strings.Contains(line, `"storeDir"`) || !strings.Contains(line, `"chunkStoreId":`) {
				t.Errorf("%s: the stop logged %s; want its store's row, never its directory", event, line)
			}
		}
		if said != 1 || debugged != 1 {
			t.Errorf("%s: %d stops logged above debug and %d at debug, want 1 each:\n%s", event, said, debugged,
				logs.String())
		}
	}
}
