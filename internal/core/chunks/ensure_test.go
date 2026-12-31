// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"bytes"
	"encoding/json"
	"errors"
	"log/slog"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/chunks/qualities"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue/jobqueuetest"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// ensured is Ensure of film 1's stream at chunk wanted, failing the test on an error.
func ensured(t *testing.T, service *Service, stream Stream, wanted int) {
	t.Helper()
	if err := service.Ensure(t.Context(), 1, OnKeyframes, stream, wanted); err != nil {
		t.Fatalf("Ensure(%s, %d) = %v", stream.Name(), wanted, err)
	}
}

func TestEnsure_QueuesOneRunFromTheChunkThroughFiveMinutesOfFilmAtPlayPriority(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	picture := Stream{Kind: nodeproto.StreamPicture}
	ensured(t, service, picture, 3)
	// Chunk 3 starts at 30 s; five minutes on is 330 s, so the run ends with chunk 32, at 320 s.
	want := []askedRun{{stream: "picture", firstChunk: 3, lastChunk: 32}}
	if runs := queue.runs(t, service); !slices.Equal(runs, want) {
		t.Fatalf("the runs asked for = %+v; want chunks 3 to 32 of the picture", runs)
	}
	request := queue.requests[0]
	if request.Kind != jobs.KindMakeChunks || request.ChunkStoreID == 0 || request.FileID != 0 ||
		request.Priority != jobs.PriorityPlayNow || request.Destination != jobs.NodeDestination(1) {
		t.Errorf("the run was asked for as %+v; want make_chunks of its store, at play priority, on node 1", request)
	}
	// A run near the end ends with the film's last chunk, 119.
	ensured(t, service, picture, 100)
	if runs := queue.runs(t, service); len(runs) != 2 || runs[1].firstChunk != 100 || runs[1].lastChunk != 119 {
		t.Errorf("the runs asked for = %+v; want a second, chunks 100 to the last, 119", runs)
	}
}

// A run's span is chunkRunSpanSeconds as Ensure finds it, not as the tracker started (the
// constants sweep, 2026-10-20): at a minute, a run from chunk 3, at 30 s, ends with chunk 8, at 80 s.
func TestEnsure_ARunSpansTheSettingsLength(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	seeded, isSeeded := service.settings.(*settings.Service)
	if !isSeeded {
		t.Fatalf("the fixture's settings are %T; want the seeded service", service.settings)
	}
	settingstest.Set(t, seeded, settings.ChunkRunSpanSeconds, "60")
	ensured(t, service, Stream{Kind: nodeproto.StreamPicture}, 3)
	want := []askedRun{{stream: "picture", firstChunk: 3, lastChunk: 8}}
	if runs := queue.runs(t, service); !slices.Equal(runs, want) {
		t.Errorf("the runs asked for at a minute's span = %+v; want chunks 3 to 8", runs)
	}
}

func TestEnsure_NeverQueuesARunOverChunksARunWillMakeOrThatAreMade(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	picture := Stream{Kind: nodeproto.StreamPicture}
	ensured(t, service, picture, 3)
	// Every chunk of the minute from chunk 3 or chunk 10, 70 s on and within a catch-up's jump of
	// where the run is, is on its way: nothing more is queued.
	ensured(t, service, picture, 3)
	ensured(t, service, picture, 10)
	if runs := queue.runs(t, service); len(runs) != 1 {
		t.Fatalf("the runs asked for = %+v; want only the first", runs)
	}
	// Once the run has made through chunk 25, the minute from chunk 30 reaches past its last, 32: a
	// run starts after it.
	dir := testStoreDir(t, service, picture, mustGrid(t, service).ID())
	service.runs.madeThrough(dir, 3, 25)
	ensured(t, service, picture, 30)
	if runs := queue.runs(t, service); len(runs) != 2 || runs[1].firstChunk != 33 || runs[1].lastChunk != 62 {
		t.Fatalf("the runs asked for = %+v; want a second from chunk 33, after the first's", runs)
	}
	// A chunk the node served is made: a run before it stops at the chunk before it.
	service.runs.served(dir, 0)
	service.runs.served(dir, 2)
	ensured(t, service, picture, 0)
	if runs := queue.runs(t, service); len(runs) != 3 || runs[2].firstChunk != 1 || runs[2].lastChunk != 1 {
		t.Errorf("the runs asked for = %+v; want a third, chunk 1 alone, between the made ones", runs)
	}
	// Another stream is another store.
	ensured(t, service, Stream{Kind: nodeproto.StreamSound, IsBoosted: true, SoundKbps: 96}, 3)
	if runs := queue.runs(t, service); len(runs) != 4 || runs[3].stream != "sound0-boost-96k" ||
		runs[3].firstChunk != 3 {
		t.Errorf("the runs asked for = %+v; want a fourth, of the boosted sound from chunk 3", runs)
	}
	if queue.keptWanted == 0 {
		t.Errorf("a player asking for chunks a run is making did not keep it wanted (D234 §3)")
	}
}

func TestEnsure_ARunTheQueueDidNotTakeIsAskedForAgainAtTheNextAsk(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	picture := Stream{Kind: nodeproto.StreamPicture}
	// A run of the picture's store is queued: this one is folded into it, and not queued.
	queue.isTaken = func(jobs.Request) bool { return false }
	ensured(t, service, picture, 3)
	queue.isTaken = nil
	ensured(t, service, picture, 3)
	if runs := queue.runs(t, service); len(runs) != 2 || runs[1] != runs[0] {
		t.Errorf("the runs asked for = %+v; want the same run asked for again once it was not queued", runs)
	}
}

// A run queued is logged with its film, its node, its store and the playback that asked for it, its
// chunks and their film times, and the chunk asked for that queued it, and never its store's
// directory, which may hold a path, but at debug (the logging audit of 2026-12-01, C4); a run the
// queue folded into another is not, since nothing was queued.
func TestEnsure_ARunQueuedIsLoggedWithItsChunksAndTheChunkThatAskedForIt(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	var logs bytes.Buffer
	service.logger = slog.New(slog.NewJSONHandler(&logs, nil))
	picture := Stream{Kind: nodeproto.StreamPicture}
	queue.isTaken = func(jobs.Request) bool { return false }
	ensured(t, service, picture, 3)
	if logs.Len() != 0 {
		t.Errorf("a run folded into another logged:\n%s", logs.String())
	}
	queue.isTaken = nil
	asked := ensuring{playbackID: 7, fileID: 1, kind: OnKeyframes, stream: picture, wanted: 3}
	if err := service.ensure(t.Context(), asked); err != nil {
		t.Fatal(err)
	}
	// Chunk 3 starts at 30 s; the run ends with chunk 32, which ends at 330 s.
	line := logs.String()
	for _, part := range []string{
		`"level":"INFO"`, testutil.EventInJSON("chunkRunQueued"), `"fileId":1,`, `"nodeId":`, `"chunkStoreId":`,
		`"stream":"` + picture.Name() + `"`, `"playbackId":7,`, `"wantedChunk":3,`,
		`"firstChunk":3,`, `"lastChunk":32,`, `"firstChunkStartMs":30000,`, `"lastChunkEndMs":330000`,
	} {
		if !strings.Contains(line, part) {
			t.Errorf("the run queued logged %q; want it to hold %s", line, part)
		}
	}
	if strings.Contains(line, `"storeDir"`) {
		t.Errorf("the run queued logged its store's directory at info: %q", line)
	}
}

func TestEnsure_AFilmWithNoGridYetIsSaidSo(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	err := service.Ensure(t.Context(), 2, OnKeyframes, Stream{Kind: nodeproto.StreamPicture}, 0)
	if !errors.Is(err, ErrNoGrid) || len(queue.requests) != 0 {
		t.Errorf("Ensure of a film with no timeline = %v, %d runs; want ErrNoGrid and none", err, len(queue.requests))
	}
}

// mustGrid is film 1's grid, failing the test without one.
func mustGrid(t *testing.T, service *Service) Grid {
	t.Helper()
	grid, isCut, err := service.Grid(t.Context(), 1)
	if err != nil || !isCut {
		t.Fatalf("film 1's grid = %+v, %t, %v", grid, isCut, err)
	}
	return grid
}

// testStoreKey is the key of film 1's store of stream on the grid gridID: the grid's id, then the
// facts of the film's probe the stream is made from (StoreKey).
func testStoreKey(t *testing.T, service *Service, stream Stream, gridID string) string {
	t.Helper()
	file, err := library.PlayableFile(t.Context(), service.database.Read(), 1)
	if err != nil {
		t.Fatalf("film 1: %v", err)
	}
	probe, err := library.ProbeOf(file.ProbeJSON)
	if err != nil {
		t.Fatalf("film 1's probe: %v", err)
	}
	return StoreKey(gridID, probe, stream)
}

// testStoreDir is the directory of film 1's store of stream on the grid gridID (testStoreKey).
func testStoreDir(t *testing.T, service *Service, stream Stream, gridID string) string {
	t.Helper()
	return StoreDir(1, stream, testStoreKey(t, service, stream, gridID))
}

// jobsQueue is the job queue as the server has it, over its own cache.db.
func jobsQueue(t *testing.T) (*jobs.Queue, *store.Cache) {
	t.Helper()
	cache := storetest.OpenCache(t)
	return jobs.NewQueue(jobs.QueueParts{
		Cache: cache, Clock: clocktest.NewFake(time.Date(2026, 10, 5, 12, 0, 0, 0, time.UTC)),
		Settings: settingstest.Seeded(t, storetest.OpenMigrated(t)), Random: jobqueuetest.Unjittered(),
		Logger: slog.New(slog.DiscardHandler),
	}), cache
}

// openRuns are the make_chunks jobs open in cache, each its target's store and its arguments.
func openRuns(t *testing.T, cache *store.Cache) map[int64]runArgs {
	t.Helper()
	all, err := cache.Read().ListEveryOpenJob(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	runByStore := map[int64]runArgs{}
	for _, job := range all {
		var args runArgs
		if job.Kind != string(jobs.KindMakeChunks) || job.ChunkStoreID == nil ||
			json.Unmarshal([]byte(job.ArgsJSON), &args) != nil {
			t.Fatalf("an open job %+v is not a run of a store", job)
		}
		if _, isTwice := runByStore[*job.ChunkStoreID]; isTwice {
			t.Errorf("store %d has two runs open", *job.ChunkStoreID)
		}
		runByStore[*job.ChunkStoreID] = args
	}
	return runByStore
}

func TestEnsure_TwoStreamsOfOneFilmWarmedTogetherEachQueueARun(t *testing.T) {
	t.Parallel()
	queue, cache := jobsQueue(t)
	service, _ := chunksFixture(t, queue, fakeNode{})
	// A first stall warms a quality and the sound before any chunk is asked for (chunks.md §4).
	ensured(t, service, Stream{Kind: nodeproto.StreamQuality, Quality: qualities.Quality{Kbps: 1200, Height: 480}}, 3)
	ensured(t, service, Stream{Kind: nodeproto.StreamSound, SoundKbps: 96}, 3)
	if runs := openRuns(t, cache); len(runs) != 2 {
		t.Errorf("the runs queued = %+v; want one for each stream's store", runs)
	}
}

// A store's init asked for from where a guest who has reported nothing stands, the film's start,
// starts no run and cuts none while a run of the store is on its way: that run makes the init. Asked
// for, it cut the run a guest's first chunk needed, which cut it back, every two seconds, until the
// node evicted it (the owner's VQ38 run, 2026-10-12).
func TestWant_AStoresInitStartsAndCutsNothingWhileARunOfItIsOnItsWay(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	picture := Stream{Kind: nodeproto.StreamPicture}
	ensured(t, service, picture, 20)
	before := queue.runs(t, service)
	dir := testStoreDir(t, service, picture, mustGrid(t, service).ID())
	initFile := StoreFile{fileID: 1, kind: OnKeyframes, stream: picture, storeDir: dir, isInit: true, runFrom: 0}
	for range 2 {
		if err := service.Want(t.Context(), initFile); err != nil {
			t.Fatal(err)
		}
	}
	if len(queue.cancelledFirsts) != 0 || !slices.Equal(queue.runs(t, service), before) {
		t.Errorf("the init asked for: runs %v, cancelled %v; want the run from 20 alone, none cancelled",
			queue.runs(t, service), queue.cancelledFirsts)
	}
}

// A chunk the core knows made that its node answers it does not have, dropped as missing or damaged
// against its record, is made again as one never made: a run of it alone, between the made ones; an
// init so dropped with the chunk it is asked from. One a run on its way has made since is asked for
// again, never made twice (D392 §4).
func TestWant_AChunkKnownMadeThatItsNodeDroppedIsMadeAgain(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	picture := Stream{Kind: nodeproto.StreamPicture}
	ensured(t, service, picture, 3)
	dir := testStoreDir(t, service, picture, mustGrid(t, service).ID())
	service.runs.madeThrough(dir, 3, 20)
	chunk := func(n int) StoreFile {
		return StoreFile{fileID: 1, kind: OnKeyframes, stream: picture, storeDir: dir, chunk: n, runFrom: n}
	}
	if err := service.Want(t.Context(), chunk(10)); err != nil {
		t.Fatal(err)
	}
	if runs := queue.runs(t, service); len(runs) != 1 {
		t.Fatalf("the runs asked for = %+v; want none more while the run that made chunk 10 is on its way", runs)
	}
	service.runs.forget(dir, 3) // the run ended
	if err := service.Want(t.Context(), chunk(10)); err != nil {
		t.Fatal(err)
	}
	runs := queue.runs(t, service)
	if len(runs) != 2 || runs[1].firstChunk != 10 || runs[1].lastChunk != 10 {
		t.Fatalf("the runs asked for = %+v; want a second, chunk 10 alone, the node having dropped it", runs)
	}
	service.runs.forget(dir, 10)
	service.runs.madeThrough(dir, 10, 10)
	initFile := StoreFile{fileID: 1, kind: OnKeyframes, stream: picture, storeDir: dir, isInit: true, runFrom: 15}
	if err := service.Want(t.Context(), initFile); err != nil {
		t.Fatal(err)
	}
	if runs := queue.runs(t, service); len(runs) != 3 || runs[2].firstChunk != 15 || runs[2].lastChunk != 15 {
		t.Errorf("the runs asked for = %+v; want a third, chunk 15 alone, which makes the dropped init", runs)
	}
}

// A store's init is the same from any run of it, so a chunk given up on refuses no init: asked for
// from a given-up chunk 0, it starts the run from chunk 1. Refused with chunk 0, the picture's init
// was answered 422, and its player stepped over it as a chunk not made and never asked for it again
// (file 17137 on staging, 2026-11-16).
func TestWant_AnInitAskedForFromAChunkGivenUpOnStartsTheRunAfterIt(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	picture := Stream{Kind: nodeproto.StreamPicture}
	ensured(t, service, picture, 0)
	dir := testStoreDir(t, service, picture, mustGrid(t, service).ID())
	service.runs.forget(dir, 0) // the run failed
	for range runFailuresToGiveUp {
		service.runs.failed(dir, 0, "the first chunk was cut at 2307 ms")
	}
	initFile := StoreFile{fileID: 1, kind: OnKeyframes, stream: picture, storeDir: dir, isInit: true, runFrom: 0}
	if err := service.Want(t.Context(), initFile); err != nil {
		t.Fatalf("the init asked for from a given-up chunk 0 was %v; want a run started after it", err)
	}
	if runs := queue.runs(t, service); len(runs) != 2 || runs[1].firstChunk != 1 {
		t.Errorf("the runs asked for = %+v; want a second, from chunk 1, which makes the init", runs)
	}
}

// A picture's init asked for after a jump says nothing of where the player is, and moves no sound: it
// stands where the playback last reported, the film's start for a player that jumped before its
// report, and started the sound from there, cutting the run the jump needed, every two seconds, while
// the player stepped down to a quality not made yet (the owner's test, 2026-10-14).
func TestWantAlongside_APicturesInitMovesNoSound(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	sound := Stream{Kind: nodeproto.StreamSound}
	ensured(t, service, sound, 20)
	before := queue.runs(t, service)
	picture := Stream{Kind: nodeproto.StreamPicture}
	pictureInit := StoreFile{
		fileID: 1, kind: OnKeyframes, stream: picture,
		storeDir: testStoreDir(t, service, picture, mustGrid(t, service).ID()),
		isInit:   true, runFrom: 0, isSought: true,
	}
	soundFile := StoreFile{fileID: 1, kind: OnKeyframes, stream: sound}
	for range 2 {
		if err := service.WantAlongside(t.Context(), pictureInit, soundFile); err != nil {
			t.Fatal(err)
		}
	}
	if len(queue.cancelledFirsts) != 0 || !slices.Equal(queue.runs(t, service), before) {
		t.Errorf("a picture's init asked for: sound runs %v, cancelled %v; want the run from 20 alone",
			queue.runs(t, service), queue.cancelledFirsts)
	}
}

// A chunk made and served is served whatever lies ahead of it: its look ahead finding the chunk after
// the store's last given up on is no failure of the chunk served. A sound whose runs failed twice at
// chunk 507 had its chunk 481, made, answered 422 with chunk 507's failure, and its player stalled
// there, 52 s before the chunk FFmpeg could not make (file 18306 on staging, 2026-11-28).
func TestServed_AChunkServedIsNotFailedByAChunkGivenUpOnAheadOfIt(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	sound := Stream{Kind: nodeproto.StreamSound}
	ensured(t, service, sound, 3)
	dir := testStoreDir(t, service, sound, mustGrid(t, service).ID())
	service.runs.madeThrough(dir, 3, 32)
	service.runs.forget(dir, 3) // the run failed at chunk 33, and the one after it too
	for range runFailuresToGiveUp {
		service.runs.failed(dir, 33, "raw 00033.mp4 holds 2020 to 2698 ms of the run")
	}
	served := StoreFile{fileID: 1, kind: OnKeyframes, stream: sound, storeDir: dir, chunk: 28}
	if err := service.Served(t.Context(), served); err != nil {
		t.Errorf("serving chunk 28, made, with chunk 33 given up on = %v; want it served", err)
	}
	if runs := queue.runs(t, service); len(runs) != 1 {
		t.Errorf("the runs asked for = %+v; want none from the chunk given up on", runs)
	}
	given := StoreFile{fileID: 1, kind: OnKeyframes, stream: sound, storeDir: dir, chunk: 33, runFrom: 33}
	if err := service.Want(t.Context(), given); !errors.Is(err, ErrCannotBeMade) {
		t.Errorf("asking for chunk 33 itself = %v; want ErrCannotBeMade: its player is told there", err)
	}
}

// A chunk given up on is refused whoever wants a run from it: with no player's interest wanting the
// run its ask would plan, none was planned, so none refused, and the chunk was answered 425 for as
// long as its player asked, the player never told to step over it (file 14660 on production,
// 2026-12-31).
func TestWant_AChunkGivenUpOnIsRefusedThoughNoInterestWantsItsRun(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	picture := Stream{Kind: nodeproto.StreamPicture}
	ensured(t, service, picture, 3)
	dir := testStoreDir(t, service, picture, mustGrid(t, service).ID())
	service.runs.madeThrough(dir, 3, 32)
	service.runs.forget(dir, 3) // the run failed at chunk 33, and the one after it too
	for range runFailuresToGiveUp {
		service.runs.failed(dir, 33, "raw 00033.mp4 holds 2020 to 2698 ms of the run")
	}
	wantedBy(service) // no player's interest is known: none wants a run
	given := StoreFile{fileID: 1, kind: OnKeyframes, stream: picture, storeDir: dir, chunk: 33, runFrom: 33}
	if err := service.Want(t.Context(), given); !errors.Is(err, ErrCannotBeMade) {
		t.Errorf("asking for chunk 33, given up on, no interest wanting its run = %v; want ErrCannotBeMade", err)
	}
}

// D904's file 14660: a run planned from before a chunk given up on stops before it, as FFmpeg would
// fail there again and the run be counted failed once more for nothing.
func TestWant_ARunPlannedBeforeAChunkGivenUpOnStopsBeforeIt(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	picture := Stream{Kind: nodeproto.StreamPicture}
	ensured(t, service, picture, 3)
	dir := testStoreDir(t, service, picture, mustGrid(t, service).ID())
	service.runs.madeThrough(dir, 3, 32)
	service.runs.forget(dir, 3) // the run ended, every chunk made
	for range runFailuresToGiveUp {
		service.runs.failed(dir, 35, "raw 00035.mp4 holds 2020 to 2698 ms of the run")
	}
	ensured(t, service, picture, 33)
	runs := queue.runs(t, service)
	if len(runs) != 2 || runs[1].firstChunk != 33 || runs[1].lastChunk != 34 {
		t.Fatalf("the runs asked for = %+v; want a second from chunk 33 through 34, before 35, given up on",
			runs)
	}
}

// D247 §10: a run made faster than it is played is made long before the player reaches its end; a
// chunk the node serves from it looks a minute ahead, so the next run is on its way before the
// player asks for its first chunk. After a restart nothing past a served chunk is known, and no run
// is queued over what the node may already have.
func TestServed_AChunkOfARunMadeAheadStartsTheNextRunAMinuteBeforeThePlayerReachesIt(t *testing.T) {
	t.Parallel()
	queue := newFakeQueue()
	service, _ := chunksFixture(t, queue, fakeNode{})
	picture := Stream{Kind: nodeproto.StreamPicture}
	ensured(t, service, picture, 3)
	dir := testStoreDir(t, service, picture, mustGrid(t, service).ID())
	service.runs.madeThrough(dir, 3, 32)
	service.runs.forget(dir, 3) // the run ended, every chunk made
	served := StoreFile{fileID: 1, kind: OnKeyframes, stream: picture, storeDir: dir, chunk: 28}
	if err := service.Served(t.Context(), served); err != nil {
		t.Fatal(err)
	}
	if runs := queue.runs(t, service); len(runs) != 2 || runs[1].firstChunk != 33 {
		t.Fatalf("the runs asked for = %+v; want a second from chunk 33, a minute before chunk 28's player gets there",
			runs)
	}

	restarted := newFakeQueue()
	fresh, _ := chunksFixture(t, restarted, fakeNode{})
	unknown := StoreFile{fileID: 1, kind: OnKeyframes, stream: picture, storeDir: dir, chunk: 40}
	if err := fresh.Served(t.Context(), unknown); err != nil {
		t.Fatal(err)
	}
	if runs := restarted.runs(t, fresh); len(runs) != 0 {
		t.Errorf("after a restart, serving chunk 40 queued %+v; want nothing: the node may have what follows", runs)
	}
}

// an ask whose own run no interest wants cuts the queued run ahead of it all the same (ask cuts
// before plan decides), so the queue is left with nothing for the player waiting at chunk 10.
func TestEnsure_AnAskThatPlansNothingLeavesTheQueuedRunAhead(t *testing.T) {
	t.Parallel()
	queue, cache := jobsQueue(t)
	service, _ := chunksFixture(t, queue, fakeNode{})
	wanted := wantedBy(service)
	picture := Stream{Kind: nodeproto.StreamPicture}
	dir := testStoreDir(t, service, picture, mustGrid(t, service).ID())
	wanted.say(playingAt(picture, 10))
	askedFor(t, service, picture, 10)
	if runs := openRuns(t, cache); len(runs) != 1 {
		t.Fatalf("the runs open = %+v; want the one from 10", runs)
	}
	// An ask for chunk 5, 50 s behind the only interest (a request ahead of its playback's report):
	// within the lookahead of the queued run, too far behind the player for a run from 5 to be wanted.
	if err := service.askedFor(t.Context(), 0, 1, OnKeyframes, picture, 5); err != nil {
		t.Fatal(err)
	}
	if runs := openRuns(t, cache); len(runs) != 1 {
		t.Errorf("after an ask that planned no run, the runs open = %+v; want the queued run from 10 still", runs)
	}
	if !service.runs.isCovered(dir, 10) {
		t.Error("chunk 10, which the player at 10 waits for, is no longer on its way")
	}
}

// a run whose job is cancelled other than by the chunks themselves (an admin's cancel on the
// jobs page, jobs.Queue.Cancel, or CancelRetired) while it waits queued, parked or in a retry holds
// no attempt, so the cancel hook (Exchanges.Cancelled) tells the tracker nothing: the run stands as
// on its way, and every ask for its chunks plans nothing and is told to ask again.
func TestEnsure_ARunWhoseQueuedJobAnAdminCancelsIsAskedForAgain(t *testing.T) {
	t.Parallel()
	queue, cache := jobsQueue(t)
	service, _ := chunksFixture(t, queue, fakeNode{})
	queue.OnCancel(service.exchanges.Cancelled) // as assembly wires it
	var logs bytes.Buffer
	service.logger = slog.New(slog.NewJSONHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	wanted := wantedBy(service)
	picture := Stream{Kind: nodeproto.StreamPicture}
	wanted.say(playingAt(picture, 10))
	askedFor(t, service, picture, 10)
	open, err := cache.Read().ListEveryOpenJob(t.Context())
	if err != nil || len(open) != 1 {
		t.Fatalf("the jobs open = %+v, %v; want the run from 10", open, err)
	}
	if err := queue.Cancel(t.Context(), open[0].ID); err != nil {
		t.Fatal(err)
	}
	// The player's next ask, as Want makes it.
	if err := service.StopUnwanted(t.Context(), 1); err != nil {
		t.Fatal(err)
	}
	if err := service.askedFor(t.Context(), 0, 1, OnKeyframes, picture, 10); err != nil {
		t.Fatal(err)
	}
	if runs := openRuns(t, cache); len(runs) != 1 {
		t.Errorf("after the run's job was cancelled, the player's ask for chunk 10 left the runs open = %+v; "+
			"want one queued again", runs)
	}
	// Its line at info names the store by its row; the store's directory is said at debug, as its
	// neighbours say it (the owner, 2026-12-01).
	again := testutil.LineWith(t, logs.String(), "chunkRunQueuedAgain")
	if !strings.Contains(again, `"level":"INFO"`) || !strings.Contains(again, `"chunkStoreId":`) ||
		strings.Contains(again, "storeDir") {
		t.Errorf("the run queued again was logged %s; want at info by its chunkStoreId, without its storeDir", again)
	}
	where := testutil.LinesWith(logs.String(), "chunkRunStore")
	if len(where) < 2 || !strings.Contains(where[1], `"level":"DEBUG"`) || !strings.Contains(where[1], "storeDir") {
		t.Errorf("the store of the run queued again was not said at debug after its first run's: %q", where)
	}
}
