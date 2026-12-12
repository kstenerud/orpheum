// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"maps"
	"slices"
	"strconv"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// stoppingChunks records each film whose unwanted runs it was asked to stop (Chunks.StopUnwanted),
// and each it was told no player waits for (Chunks.ReleaseWanted).
type stoppingChunks struct {
	cutAfterChunks
	stopped, released, forgotten []int64
	foreseen                     []string
}

func (fake *stoppingChunks) ForgetFile(fileID int64) {
	fake.forgotten = append(fake.forgotten, fileID)
}

func (fake *stoppingChunks) ReleaseWanted(_ context.Context, fileID int64) error {
	fake.released = append(fake.released, fileID)
	return nil
}

func (fake *stoppingChunks) StopUnwanted(_ context.Context, fileID int64) error {
	fake.stopped = append(fake.stopped, fileID)
	return nil
}

// Foresee records each step down it was told of (Chunks.Foresee), as "stream@positionMs".
func (fake *stoppingChunks) Foresee(_ context.Context, _ chunks.Playback, streamName string, positionMs int64) error {
	fake.foreseen = append(fake.foreseen, streamName+"@"+strconv.FormatInt(positionMs, 10))
	return nil
}

// keepingSettings answer D309 §8's times as the registry starts them, and every other length nothing.
type keepingSettings struct{ uploadSettings }

func (keepingSettings) Duration(_ context.Context, key settings.Key) (time.Duration, error) {
	lengths := map[settings.Key]time.Duration{}
	lengths[settings.ChunkKeptLikelySeconds] = 5 * time.Minute
	lengths[settings.ChunkKeptLeftSeconds] = 10 * time.Minute
	lengths[settings.ChunkKeptMaybeSeconds] = 20 * time.Minute
	return lengths[key], nil
}

// A playback wants the picture and sound its player last asked for, each from the chunk it last asked
// for of it (D355 §1), and the picture it moved off from where its picture is (D532 §2); an init moves
// nothing; a paused player's position is its own word, and it wants only what is kept ahead, of the
// picture and sound it plays; a playing player silent for interestLapsesAfter wants nothing (D309 §1,
// §3, §7).
func TestInterestsIn_AreWhatEachPlayerLastAskedFor(t *testing.T) {
	t.Parallel()
	clock := clocktest.NewFake(time.Date(2026, 10, 17, 20, 0, 0, 0, time.UTC))
	playing := &tokenPlayback{fileID: 1, lastUsedAt: clock.Now()}
	service := uploadService(clock, 0, map[string]*tokenPlayback{"mac": playing, "other": {fileID: 2}})
	playing.wantFetched(chunkOf("q2000k540p", 30_000), clock.Now())
	playing.wantFetched(askedFile{
		stream: "sound0-96k", dir: "1/chunks-sound0-96k/g", startMs: 20_000,
		isSound: true, isChunk: true,
	}, clock.Now())
	// The sound's init.
	playing.wantFetched(askedFile{stream: "sound0-96k", dir: "1/chunks-sound0-96k/g", isSound: true}, clock.Now())
	playing.wantFetched(chunkOf("q1200k480p", 40_000), clock.Now())
	want := []chunks.Interest{
		{StreamName: "q1200k480p", PositionMs: 40_000},
		{StreamName: "sound0-96k", PositionMs: 20_000},
		{StreamName: "q2000k540p", PositionMs: 40_000},
	}
	if got := service.InterestsIn(1); !slices.Equal(got, want) {
		t.Fatalf("the interests = %+v; want the 480p it moved to from 40 s, its sound from 20 s, "+
			"and the 540p it left from where its picture is", got)
	}
	clock.Advance(interestLapsesAfter + time.Second)
	if got := service.InterestsIn(1); len(got) != 0 {
		t.Errorf("playing and silent past interestLapsesAfter: %+v; want none", got)
	}
	playing.lastUsedAt = clock.Now() // a report, a chunk asked for, a word
	if got := service.InterestsIn(1); len(got) != 3 {
		t.Errorf("heard from again: %+v; want all three wanted again", got)
	}
	playing.interest.disposition = Paused
	// Filling its buffer.
	playing.wantFetched(chunkOf("q1200k480p", 90_000), clock.Now())
	if got := service.InterestsIn(1); len(got) != 2 || got[0].PositionMs != 40_000 || !got[0].IsStopped {
		t.Errorf("paused, the interests = %+v; want both stopped where it paused, 40 s, and not the 540p it left", got)
	}
}

// The picture a playing player moved off is wanted from where its picture is for leftPictureKeptFor,
// so a step back down finds it made (D532 §2); not while it is paused, nor once the time is past,
// nor once it moves back to it, when the one it moves off is the one kept. Stopped at once, a Fire TV
// stepping between the film's own picture and 720p met 720p unmade at each step down, and stalled
// (film 200 on staging, 2026-11-21).
func TestInterestsIn_APictureLeftIsWantedFromWhereThePictureIsForFiveMinutes(t *testing.T) {
	t.Parallel()
	clock := clocktest.NewFake(time.Date(2026, 11, 21, 20, 0, 0, 0, time.UTC))
	playing := &tokenPlayback{fileID: 1, lastUsedAt: clock.Now()}
	service := uploadService(clock, 0, map[string]*tokenPlayback{"tv": playing})
	own := chunkOf("picture", 30_000)
	made := chunkOf("q3000k720p", 40_000)
	playing.wantFetched(own, clock.Now())
	playing.wantFetched(made, clock.Now())
	want := []chunks.Interest{
		{StreamName: "q3000k720p", PositionMs: 40_000},
		{StreamName: "picture", PositionMs: 40_000},
	}
	if got := service.InterestsIn(1); !slices.Equal(got, want) {
		t.Fatalf("stepped down to 720p at 40 s: %+v; want %+v", got, want)
	}
	service.settings = keepingSettings{}
	tiers, err := service.StoreTiers(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if _, isKept := tiers[own.dir]; !isKept {
		t.Errorf("the store tiers = %v; want the picture left, %s, kept", tiers, own.dir)
	}
	playing.interest.disposition = Paused
	if got := service.InterestsIn(1); len(got) != 1 || got[0].StreamName != "q3000k720p" {
		t.Errorf("paused: %+v; want only the 720p it plays", got)
	}
	playing.interest.disposition = Playing
	clock.Advance(leftPictureKeptFor - time.Second)
	playing.lastUsedAt = clock.Now()
	made.startMs = 330_000
	playing.wantFetched(made, clock.Now())
	if got := service.InterestsIn(1); len(got) != 2 ||
		got[1] != (chunks.Interest{StreamName: "picture", PositionMs: 330_000}) {
		t.Errorf("a second short of five minutes on: %+v; want the picture left from 330 s, where the 720p is", got)
	}
	clock.Advance(2 * time.Second)
	playing.lastUsedAt = clock.Now()
	if got := service.InterestsIn(1); len(got) != 1 {
		t.Errorf("five minutes on: %+v; want only the 720p", got)
	}
	own.startMs = 340_000
	playing.wantFetched(own, clock.Now())
	want = []chunks.Interest{
		{StreamName: "picture", PositionMs: 340_000},
		{StreamName: "q3000k720p", PositionMs: 340_000},
	}
	if got := service.InterestsIn(1); !slices.Equal(got, want) {
		t.Errorf("back on the film's own picture: %+v; want %+v, the 720p it left kept", got, want)
	}
}

// A player's word that it will step down to a picture asks the chunks to start that picture's run
// from where it will (D532 §1), and the picture is wanted from there, stopped where the player is
// paused, until it asks for a chunk of it, or says its wants again without it.
func TestSayInterest_APictureItWillStepDownToIsWantedFromWhereItWillUntilItDoes(t *testing.T) {
	t.Parallel()
	clock := clocktest.NewFake(time.Date(2026, 11, 21, 20, 0, 0, 0, time.UTC))
	fake := &stoppingChunks{}
	holder := Holder{UserID: 1, SessionKey: "s", Reach: auth.EveryLibrary()}
	playing := &tokenPlayback{userID: 1, sessionKey: "s", fileID: 1, lastUsedAt: clock.Now()}
	service := uploadService(clock, 0, map[string]*tokenPlayback{"tv": playing})
	service.chunks = fake
	playing.wantFetched(chunkOf("picture", 30_000), clock.Now())
	foreseeing := Interest{PositionMs: 35_000, StepDownPictureStream: "q3000k720p", StepDownFromMs: 60_000}
	if err := service.SayInterest(t.Context(), "tv", holder, foreseeing); err != nil {
		t.Fatal(err)
	}
	if want := []string{"q3000k720p@60000"}; !slices.Equal(fake.foreseen, want) {
		t.Errorf("the chunks were told of %v; want %v", fake.foreseen, want)
	}
	want := []chunks.Interest{
		{StreamName: "picture", PositionMs: 35_000},
		{StreamName: "q3000k720p", PositionMs: 60_000},
	}
	if got := service.InterestsIn(1); !slices.Equal(got, want) {
		t.Errorf("told it will step down at 60 s: %+v; want %+v", got, want)
	}
	foreseeing.IsPaused = true
	if err := service.SayInterest(t.Context(), "tv", holder, foreseeing); err != nil {
		t.Fatal(err)
	}
	if got := service.InterestsIn(1); len(got) != 2 ||
		got[1] != (chunks.Interest{StreamName: "q3000k720p", PositionMs: 60_000, IsStopped: true}) {
		t.Errorf("paused: %+v; want the 720p it will step down to stopped at 60 s", got)
	}
	if err := service.SayInterest(t.Context(), "tv", holder, Interest{PositionMs: 35_000}); err != nil {
		t.Fatal(err)
	}
	if got := service.InterestsIn(1); len(got) != 1 {
		t.Errorf("its word again, of no step down: %+v; want its picture alone", got)
	}
	foreseeing.IsPaused = false
	if err := service.SayInterest(t.Context(), "tv", holder, foreseeing); err != nil {
		t.Fatal(err)
	}
	playing.wantFetched(chunkOf("q3000k720p", 60_000), clock.Now())
	want = []chunks.Interest{
		{StreamName: "q3000k720p", PositionMs: 60_000},
		{StreamName: "picture", PositionMs: 60_000},
	}
	if got := service.InterestsIn(1); !slices.Equal(got, want) {
		t.Errorf("stepped down as it said: %+v; want %+v, the 720p its picture and the one it left kept", got, want)
	}
}

// Each stream is wanted from where its own asks put it, and a picture loaded ahead of a late sound
// leaves the sound where it is (D355 §1); the start, a seek's picture, asked for where the seek took
// the player, and its word move both, a paused player's seek's picture too, though not a picture it
// loads ahead while paused (§2); and
// none of them moves where the playback reported it plays, its resume position (§5). One position,
// moved by each stream's asks, jumped back and forth between them, and the sound's run was judged from
// where the picture was.
func TestInterestsIn_EachStreamIsWhereItsOwnAsksPutItAndASeekMovesBoth(t *testing.T) {
	t.Parallel()
	clock := clocktest.NewFake(time.Date(2026, 10, 27, 20, 0, 0, 0, time.UTC))
	holder := Holder{UserID: 1, SessionKey: "s", Reach: auth.EveryLibrary()}
	playing := &tokenPlayback{userID: 1, sessionKey: "s", fileID: 1, lastUsedAt: clock.Now(), positionMs: 25_000}
	service := uploadService(clock, 0, map[string]*tokenPlayback{"mac": playing})
	service.chunks = &stoppingChunks{}
	service.keepStart(playing, &chunks.Offer{StreamName: "q1200k480p", SoundStreamName: "sound0-96k", FromMs: 30_000})
	picture := askedFile{stream: "q1200k480p", dir: "1/chunks-q1200k480p/g", isChunk: true}
	sound := askedFile{stream: "sound0-96k", dir: "1/chunks-sound0-96k/g", isSound: true, isChunk: true}
	startingAt := func(asked askedFile, startMs int64) askedFile {
		asked.startMs = startMs
		return asked
	}
	positions := func() [2]int64 {
		got := service.InterestsIn(1)
		if len(got) != 2 {
			t.Fatalf("the interests = %+v; want the picture's and the sound's", got)
		}
		return [2]int64{got[0].PositionMs, got[1].PositionMs}
	}
	if got := positions(); got != [2]int64{30_000, 30_000} {
		t.Errorf("started on its ladder from 30 s: %v; want both there", got)
	}
	playing.wantFetched(startingAt(sound, 40_000), clock.Now())
	playing.wantFetched(startingAt(picture, 70_000), clock.Now())
	if got := positions(); got != [2]int64{70_000, 40_000} {
		t.Errorf("a picture loaded 30 s ahead of its sound: %v; want each where it asked, 70 s and 40 s", got)
	}
	sought := startingAt(picture, 300_000)
	sought.isSought, sought.chunk = true, 50
	playing.wantFetched(sought, clock.Now())
	if got := positions(); got != [2]int64{300_000, 300_000} {
		t.Errorf("a seek's picture at 300 s: %v; want both moved there", got)
	}
	for _, next := range []int{51, 52} {
		sought.chunk, sought.startMs = next, int64(next)*6000
		playing.wantFetched(sought, clock.Now())
	}
	if got := positions(); got[1] != 300_000 {
		t.Errorf("the seek's picture loaded two chunks on before its sound came: the sound is wanted from %d; "+
			"want it still from the seek's place, 300 s", got[1])
	}
	sought.chunk, sought.startMs = 90, 540_000
	playing.wantFetched(sought, clock.Now())
	if got := positions(); got != [2]int64{540_000, 540_000} {
		t.Errorf("another seek's picture, at 540 s: %v; want both moved there", got)
	}
	paused := Interest{PositionMs: 120_000, IsPaused: true}
	if err := service.SayInterest(t.Context(), "mac", holder, paused); err != nil {
		t.Fatal(err)
	}
	if got := positions(); got != [2]int64{120_000, 120_000} {
		t.Errorf("the player's word, paused at 120 s: %v; want both moved there", got)
	}
	playing.wantFetched(startingAt(picture, 150_000), clock.Now())
	if got := positions(); got != [2]int64{120_000, 120_000} {
		t.Errorf("a picture loaded ahead while paused: %v; want both where it paused", got)
	}
	sought.startMs = 110_000
	playing.wantFetched(sought, clock.Now())
	if got := positions(); got != [2]int64{110_000, 110_000} {
		t.Errorf("a seek's picture asked for while paused, the chunk before where it paused: %v; want both there",
			got)
	}
	if got := service.InterestsIn(1); !got[0].IsStopped || !got[1].IsStopped {
		t.Errorf("after a seek's picture asked for while paused: %+v; want it still stopped", got)
	}
	if playing.positionMs != 25_000 {
		t.Errorf("the reported position = %d ms; want the 25 s its player reported, moved by no ask",
			playing.positionMs)
	}
}

// A chunk its player waits for behind where its stream is wanted from is wanted from its start, beside
// the stream, for as long as the player waits, though the player's word and its asks for chunks ahead
// move the stream past it; a wait for a chunk ahead adds nothing, and a paused player's is stopped as
// it is. Hls.js, resumed on chunk 189's start, waited 30 s for the sound's chunk 188 as the sound's
// interest stood at 189 and then 190, and no run of 188 was planned (file 18554 on staging, 2026-12-12).
func TestInterestsIn_AChunkItsPlayerWaitsForBehindItsStreamIsWantedWhileItWaits(t *testing.T) {
	t.Parallel()
	clock := clocktest.NewFake(time.Date(2026, 12, 12, 17, 27, 40, 0, time.UTC))
	holder := Holder{UserID: 1, SessionKey: "s", Reach: auth.EveryLibrary()}
	playing := &tokenPlayback{userID: 1, sessionKey: "s", fileID: 1, lastUsedAt: clock.Now()}
	service := uploadService(clock, 0, map[string]*tokenPlayback{"mac": playing})
	service.chunks = &stoppingChunks{}
	resumed := &chunks.Offer{StreamName: "q1200k480p", SoundStreamName: "sound0-96k", FromMs: 1_069_777}
	service.keepStart(playing, resumed)
	sound := askedFile{stream: "sound0-96k", dir: "1/chunks-sound0-96k/g", isSound: true, isChunk: true}
	chunkAt := func(chunk int, startMs int64) askedFile {
		asked := sound
		asked.chunk, asked.startMs = chunk, startMs
		return asked
	}
	soundsWanted := func() []chunks.Interest {
		var wanted []chunks.Interest
		for _, each := range service.InterestsIn(1) {
			if each.StreamName == "sound0-96k" {
				wanted = append(wanted, each)
			}
		}
		return wanted
	}
	behind := chunkAt(188, 1_059_350)
	endGet := service.awaits("mac", behind)
	playing.wantFetched(behind, clock.Now())
	// The player's word of where it plays, said with the same seek, lands after the ask.
	if err := service.SayInterest(t.Context(), "mac", holder, Interest{PositionMs: 1_069_797}); err != nil {
		t.Fatal(err)
	}
	endGet()
	endWait := service.awaits("mac", behind)
	playing.wantFetched(chunkAt(190, 1_080_204), clock.Now())
	endAhead := service.awaits("mac", chunkAt(191, 1_090_000))
	want := []chunks.Interest{
		{StreamName: "sound0-96k", PositionMs: 1_080_204}, {StreamName: "sound0-96k", PositionMs: 1_059_350},
	}
	if got := soundsWanted(); !slices.Equal(got, want) {
		t.Errorf("waiting for chunk 188 behind its sound at 190, and for 191 ahead: %+v; want %+v", got, want)
	}
	paused := Interest{PositionMs: 1_080_204, IsPaused: true}
	if err := service.SayInterest(t.Context(), "mac", holder, paused); err != nil {
		t.Fatal(err)
	}
	if got := soundsWanted(); len(got) != 2 || !got[1].IsStopped || got[1].PositionMs != 1_059_350 {
		t.Errorf("paused while it waits for chunk 188: %+v; want 188 wanted, stopped", got)
	}
	endWait()
	endAhead()
	if got := soundsWanted(); len(got) != 1 || got[0].PositionMs != 1_080_204 {
		t.Errorf("its waits over: %+v; want the sound alone, from 190", got)
	}
}

// A player's word replaces what it wanted, a stream it leaves empty kept, and the film's unwanted
// runs stop at once; a stall's offer is wanted beside it (D247 §2). Leaving its page, it wants what it
// keeps ahead, its offer no more; gone to another film, nothing (D309 §1, §2, §7).
func TestSayInterest_ReplacesWhatThePlayerWantedAndLeavingSaysWhy(t *testing.T) {
	t.Parallel()
	clock := clocktest.NewFake(time.Date(2026, 10, 17, 20, 0, 0, 0, time.UTC))
	fake := &stoppingChunks{}
	holder := Holder{UserID: 1, SessionKey: "s", Reach: auth.EveryLibrary()}
	playing := &tokenPlayback{userID: 1, sessionKey: "s", fileID: 1, lastUsedAt: clock.Now()}
	service := uploadService(clock, 0, map[string]*tokenPlayback{"mac": playing})
	service.chunks = fake
	playing.wantFetched(
		askedFile{stream: "sound0-96k", dir: "1/chunks-sound0-96k/g", isSound: true, isChunk: true}, clock.Now())
	said := Interest{PictureStream: "q400k360p", PositionMs: 600_000}
	if err := service.SayInterest(t.Context(), "mac", holder, said); err != nil {
		t.Fatal(err)
	}
	playing.offer = &chunks.Offer{StreamName: "q700k432p", SoundStreamName: "sound0-96k", FromMs: 590_000}
	want := []chunks.Interest{
		{StreamName: "q400k360p", PositionMs: 600_000},
		{StreamName: "sound0-96k", PositionMs: 600_000},
		{StreamName: "q700k432p", PositionMs: 590_000},
		{StreamName: "sound0-96k", PositionMs: 590_000},
	}
	if got := service.InterestsIn(1); !slices.Equal(got, want) {
		t.Errorf("the interests = %+v; want %+v", got, want)
	}
	if _, err := service.Leave(t.Context(), "mac", holder, Left); err != nil {
		t.Fatal(err)
	}
	want = []chunks.Interest{
		{StreamName: "q400k360p", PositionMs: 600_000, IsStopped: true},
		{StreamName: "sound0-96k", PositionMs: 600_000, IsStopped: true},
	}
	if got := service.InterestsIn(1); !slices.Equal(got, want) {
		t.Errorf("after leaving its page: %+v; want what it keeps ahead, %+v", got, want)
	}
	if len(fake.released) != 0 {
		t.Errorf("leaving its page let go of film %v's work; want it kept until another film is chosen", fake.released)
	}
	if _, err := service.Leave(t.Context(), "mac", holder, Replaced); err != nil {
		t.Fatal(err)
	}
	if got := service.InterestsIn(1); len(got) != 0 || !slices.Equal(fake.released, []int64{1}) {
		t.Errorf("gone to another film: %+v, released %v; want none, film 1's work let go of", got, fake.released)
	}
	if !slices.Equal(fake.stopped, []int64{1, 1, 1}) {
		t.Errorf("the films whose unwanted runs were stopped = %v; want film 1 at the word and at each leave",
			fake.stopped)
	}
}

// A player that starts another film has gone to it from every other film it played, paused or not:
// their runs stop at once; another player's are left alone (D309 §7).
func TestReplaceOthers_APlayerStartingAnotherFilmLeavesTheOthersForGood(t *testing.T) {
	t.Parallel()
	clock := clocktest.NewFake(time.Date(2026, 10, 17, 20, 0, 0, 0, time.UTC))
	paused := &tokenPlayback{deviceID: 4, fileID: 1, interest: playerInterest{disposition: Paused}}
	again := &tokenPlayback{deviceID: 4, fileID: 2}
	elsewhere := &tokenPlayback{deviceID: 5, fileID: 1}
	service := uploadService(clock, 0, map[string]*tokenPlayback{"a": paused, "b": again, "c": elsewhere})
	if replaced := service.tokens.replaceOthers(playerOf(4, ""), 2); !slices.Equal(replaced, []int64{1}) {
		t.Errorf("the films left for good = %v; want film 1", replaced)
	}
	if paused.interest.disposition != Replaced || again.interest.disposition != Playing ||
		elsewhere.interest.disposition != Playing {
		t.Errorf("the dispositions = %q, %q, %q; want the device's other film replaced, alone",
			paused.interest.disposition, again.interest.disposition, elsewhere.interest.disposition)
	}
}

// Each store is kept at the highest tier any playback gives it, by where its player stands and how
// long since it was last heard (D309 §8): in use while playing; likely, paused or silent, for 5
// minutes; maybe to 20, and for 10 once it left its page; unlikely, unnamed, once it went to another
// film and after.
func TestStoreTiers_AreTheHighestAnyPlayerGivesEachStore(t *testing.T) {
	t.Parallel()
	clock := clocktest.NewFake(time.Date(2026, 10, 17, 20, 0, 0, 0, time.UTC))
	now := clock.Now()
	heardAgo := func(dir string, disposition Disposition, ago time.Duration) *tokenPlayback {
		return &tokenPlayback{
			lastUsedAt: now.Add(-ago), interest: playerInterest{pictureDir: dir, disposition: disposition},
		}
	}
	service := uploadService(clock, 0, map[string]*tokenPlayback{
		"playing":       heardAgo("playing", Playing, time.Minute),
		"silent":        heardAgo("silent", Playing, 3*time.Minute),
		"paused":        heardAgo("paused", Paused, 4*time.Minute),
		"paused longer": heardAgo("paused longer", Paused, 6*time.Minute),
		"paused gone":   heardAgo("paused gone", Paused, 21*time.Minute),
		"left":          heardAgo("left", Left, 9*time.Minute),
		"left gone":     heardAgo("left gone", Left, 11*time.Minute),
		"replaced":      heardAgo("replaced", Replaced, 0),
		// The same store, played by a player paused a moment and by one that left: the higher keeps it.
		"shared paused": heardAgo("shared", Paused, time.Minute),
		"shared left":   heardAgo("shared", Left, time.Minute),
	})
	service.settings = keepingSettings{}
	tiers, err := service.StoreTiers(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]nodeproto.KeepTier{
		"playing": nodeproto.KeepInUse, "silent": nodeproto.KeepLikely, "paused": nodeproto.KeepLikely,
		"paused longer": nodeproto.KeepMaybe, "left": nodeproto.KeepMaybe, "shared": nodeproto.KeepLikely,
	}
	if !maps.Equal(tiers, want) {
		t.Errorf("the tiers = %v; want %v", tiers, want)
	}
}

// A player playing its file as it is that switched to another of its tracks in place says the sound it
// plays, by the name its tracks give it: it wants none of the film's chunks for it, and a stall's
// offer starts that sound, not the one the playback started with (chunks' playingSoundOf;
// audio-switch-and-retiming-2026-11-01.md §1.2).
func TestSayInterest_APlayerOffTheLadderSaysTheSoundAStallStartsAndWantsNoChunks(t *testing.T) {
	t.Parallel()
	clock := clocktest.NewFake(time.Date(2026, 11, 1, 20, 0, 0, 0, time.UTC))
	holder := Holder{UserID: 1, SessionKey: "s", Reach: auth.EveryLibrary()}
	direct := &tokenPlayback{
		userID: 1, sessionKey: "s", fileID: 1, lastUsedAt: clock.Now(), startingAudio: &AudioTrack{},
	}
	service := uploadService(clock, 0, map[string]*tokenPlayback{"safari": direct})
	service.chunks = &stoppingChunks{}
	said := Interest{SoundStream: "sound1-own", PositionMs: 60_000}
	if err := service.SayInterest(t.Context(), "safari", holder, said); err != nil {
		t.Fatal(err)
	}
	if got := service.InterestsIn(1); len(got) != 0 {
		t.Errorf("the interests = %+v; want none of a player playing the file as it is", got)
	}
	if got := chunksPlaybackOf(*direct); got.PlayingSound != "sound1-own" || got.StartingAudioTrackIndex != 0 {
		t.Errorf("as the chunks see it = %+v; want it playing the second track, started on the first", got)
	}
}

// chunkOf is a player's ask of film 1's chunk of picture stream starting at startMs.
func chunkOf(stream string, startMs int64) askedFile {
	return askedFile{stream: stream, dir: "1/chunks-" + stream + "/g", startMs: startMs, isChunk: true}
}
