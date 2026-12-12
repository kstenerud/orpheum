// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// A player that moves to another quality keeps the run of the one it left for leftPictureKeptFor,
// then stops it (D532 §2, amending D309 §2). On the production NAS two runs of 720p left from before
// the player moved to 360p went on, one measured slow, and the 360p run it needed was evicted in their
// place (the owner's film, 2026-10-17); stopped at once, a Fire TV stepping back down met the quality
// it left unmade, and stalled (film 200 on staging, 2026-11-21). Its word that it paused, by its own
// token, is taken; another's is refused.
func TestInterest_ARunOfAQualityThePlayerLeftStops(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	token := harness.play(t, user, chrome(1)).MediaToken
	harness.keepFilmOnesTimeline(t)
	harness.measureFilmOnesLoudness(t)
	base := api.Prefix + "/bytes/media/chunks/" + token + "/"
	for _, stream := range []string{"q700k432p", "q400k360p"} {
		if answer := harness.getBytePath(t, base+stream+"/00001.m4s", user, true, ""); answer.status !=
			http.StatusTooEarly {
			t.Fatalf("%s's chunk 1, not made yet: %d %s; want 425", stream, answer.status, answer.body)
		}
	}
	playing := map[string]any{"pictureStream": "q400k360p", "positionMs": 10_000, "isPaused": false}
	if answer := harness.do(t, http.MethodPut, "/playback/"+token+"/wants", user, playing); answer.status !=
		http.StatusNoContent {
		t.Fatalf("the player's word, playing: %d %s; want 204", answer.status, answer.body)
	}
	if logged := harness.logs.String(); strings.Contains(logged, `"logEvent":"unwantedChunkRunStopped"`) {
		t.Fatalf("a run stopped within five minutes of the player leaving its quality:\n%s", logged)
	}
	harness.clock.Advance(5*time.Minute + time.Second)
	if answer := harness.do(t, http.MethodPut, "/playback/"+token+"/wants", user, playing); answer.status !=
		http.StatusNoContent {
		t.Fatalf("the player's word, five minutes on: %d %s; want 204", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "unwantedChunkRunStopped",
		`"storeDir":"1/chunks-q700k432p/`, `"firstChunk":1,`)

	said := map[string]any{"pictureStream": "q400k360p", "positionMs": 10_000, "isPaused": true}
	if answer := harness.do(t, http.MethodPut, "/playback/"+token+"/wants", user, said); answer.status !=
		http.StatusNoContent {
		t.Errorf("the player's word: %d %s; want 204", answer.status, answer.body)
	}
	if answer := harness.do(t, http.MethodPut, "/playback/not-a-token/wants", user, said); answer.status !=
		http.StatusNotFound {
		t.Errorf("a word on a playback not its own: %d %s; want 404", answer.status, answer.body)
	}
	// Leaving, it says why: its page, or another film (D309 §7); nothing else.
	if answer := harness.do(t, http.MethodDelete, "/playback/"+token+"?reason=sideways", user, nil); answer.status !=
		http.StatusUnprocessableEntity {
		t.Errorf("a leave for no reason it knows: %d %s; want 422", answer.status, answer.body)
	}
	if answer := harness.do(t, http.MethodDelete, "/playback/"+token+"?reason=replaced", user, nil); answer.status !=
		http.StatusNoContent {
		t.Errorf("a leave for another film: %d %s; want 204", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "playerLeft", `"reason":"replaced"`)
}

// A player's word that it will step down to a quality starts that quality's run from where it will,
// before it asks for any of it (D532 §1): a Fire TV stepping down for its buffer's memory met the
// quality unmade and stalled (film 200 on staging, 2026-11-21). A quality it is not offered is
// refused nothing: its own ask meets it as it would.
func TestInterest_APlayersWordOfAStepDownStartsThatQualitysRun(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	token := harness.play(t, user, chrome(1)).MediaToken
	harness.keepFilmOnesTimeline(t)
	harness.measureFilmOnesLoudness(t)
	// Playing on its ladder, on 432p.
	chunk := api.Prefix + "/bytes/media/chunks/" + token + "/q700k432p/00001.m4s"
	if answer := harness.getBytePath(t, chunk, user, true, ""); answer.status != http.StatusTooEarly {
		t.Fatalf("432p's chunk 1, not made yet: %d %s; want 425", answer.status, answer.body)
	}
	unknown := map[string]any{
		"positionMs": 0, "isPaused": false, "stepDownPictureStream": "q1k1p", "stepDownFromMs": 10_000,
	}
	if answer := harness.do(t, http.MethodPut, "/playback/"+token+"/wants", user, unknown); answer.status !=
		http.StatusNoContent {
		t.Errorf("a word of a step down to a quality not offered: %d %s; want 204", answer.status, answer.body)
	}
	said := map[string]any{
		"positionMs": 0, "isPaused": false, "stepDownPictureStream": "q400k360p", "stepDownFromMs": 10_000,
	}
	if answer := harness.do(t, http.MethodPut, "/playback/"+token+"/wants", user, said); answer.status !=
		http.StatusNoContent {
		t.Fatalf("the player's word of its step down: %d %s; want 204", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "chunkRunQueued", `"fileId":1,`, `"stream":"q400k360p"`, `"firstChunk":1,`)
}

// A player paused where a seek took it wants the chunk it asks for there, though the chunk starts
// before where it paused: hls.js, sought onto a chunk's very start, steps back to the chunk before
// when what it loaded starts a moment after its position. A Watch Together group waiting on a jump
// had paused its players exactly on chunk 205's start, its run had made 205 to 210 and stopped at
// their keep-ahead, and every player then asked for 204 where the seek took it, planned no run as
// behind where each wanted, for good (staging, 2026-10-30, a cast receiver leading).
func TestInterest_APausedPlayersSoughtAskBehindWhereItPausedStartsARunThere(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	token := harness.play(t, user, chrome(1)).MediaToken
	harness.keepFilmOnesTimeline(t)
	grid, _, err := harness.chunks.Grid(t.Context(), 1)
	if err != nil {
		t.Fatal(err)
	}
	// Chunk 2, where the seek landed, is made, and the player loaded it.
	harness.nodeBytes.mutex.Lock()
	storeKey := harness.filmOnesStoreKey(t, "q700k432p", grid.ID())
	harness.nodeBytes.files[nodeproto.PathBytesChunks+"1/chunks-q700k432p/"+storeKey+"/00002.m4s"] = "chunk two"
	harness.nodeBytes.mutex.Unlock()
	base := api.Prefix + "/bytes/media/chunks/" + token + "/q700k432p/"
	if made := harness.getSought(t, base+"00002.m4s", user); made != http.StatusOK {
		t.Fatalf("the seek's chunk, made: %d; want 200", made)
	}
	// Its group waits, its player paused exactly on chunk 2's start.
	said := map[string]any{"pictureStream": "q700k432p", "positionMs": grid.StartsMs[2], "isPaused": true}
	if answer := harness.do(t, http.MethodPut, "/playback/"+token+"/wants", user, said); answer.status !=
		http.StatusNoContent {
		t.Fatalf("the player's word, paused: %d %s; want 204", answer.status, answer.body)
	}
	if before := harness.getSought(t, base+"00001.m4s", user); before != http.StatusTooEarly {
		t.Fatalf("the chunk before, not made yet: %d; want 425", before)
	}
	// The run is queued before the player is answered.
	runs := harness.openJobs(t, jobs.KindMakeChunks)
	if len(runs) != 1 || runs[0].ArgsJSON != `{"firstChunk":1,"lastChunk":1}` {
		t.Errorf("the runs queued: %+v; want one of chunk 1 alone:\n%s", runs, harness.logs.String())
	}
}

// getSought asks for a store's file at path as a player loading where a seek took it says it does
// (Orpheum-Sought, D284 §2), and returns its answer's status.
func (harness testHarness) getSought(t *testing.T, path, user string) int {
	t.Helper()
	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, harness.httpServer.URL+path, http.NoBody)
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set("Authorization", "Bearer "+user)
	request.Header.Set("Orpheum-Sought", "true")
	answer, err := harness.httpServer.Client().Do(request)
	if err != nil {
		t.Fatal(err)
	}
	_ = answer.Body.Close() //nolint:errcheck // its status is all that is read
	return answer.StatusCode
}

// A paused player's own ask for the chunk before its place, not where a seek took it, starts a run
// there. A cast receiver handed a film resumed on chunk 43's start (D626) said it paused there, as its
// group waited, and hls.js asked for chunk 42 first; the ask moved nothing, so chunk 42 was behind
// where the player was wanted, and its picture waited 40 s for a run none planned (file 1235 on the
// production NAS, 2026-12-07).
func TestInterest_APausedPlayersAskBehindWhereItPausedStartsARunThere(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	token := harness.play(t, user, chrome(1)).MediaToken
	harness.keepFilmOnesTimeline(t)
	grid, _, err := harness.chunks.Grid(t.Context(), 1)
	if err != nil {
		t.Fatal(err)
	}
	// Chunk 2, where it resumes, is made, and the player has it.
	harness.nodeBytes.mutex.Lock()
	storeKey := harness.filmOnesStoreKey(t, "q700k432p", grid.ID())
	harness.nodeBytes.files[nodeproto.PathBytesChunks+"1/chunks-q700k432p/"+storeKey+"/00002.m4s"] = "chunk two"
	harness.nodeBytes.mutex.Unlock()
	base := api.Prefix + "/bytes/media/chunks/" + token + "/q700k432p/"
	if made := harness.getBytePath(t, base+"00002.m4s", user, false, "").status; made != http.StatusOK {
		t.Fatalf("the resume's chunk, made: %d; want 200", made)
	}
	said := map[string]any{"pictureStream": "q700k432p", "positionMs": grid.StartsMs[2], "isPaused": true}
	if answer := harness.do(t, http.MethodPut, "/playback/"+token+"/wants", user, said); answer.status !=
		http.StatusNoContent {
		t.Fatalf("the player's word, paused: %d %s; want 204", answer.status, answer.body)
	}
	if before := harness.getBytePath(t, base+"00001.m4s", user, false, "").status; before != http.StatusTooEarly {
		t.Fatalf("the chunk before, not made yet: %d; want 425", before)
	}
	runs := harness.openJobs(t, jobs.KindMakeChunks)
	if len(runs) != 1 || runs[0].ArgsJSON != `{"firstChunk":1,"lastChunk":1}` {
		t.Errorf("the runs queued: %+v; want one of chunk 1 alone:\n%s", runs, harness.logs.String())
	}
}

// A playing player's wait for the chunk just behind its place, its HEAD held, starts that chunk's run,
// though its word of where it plays stands past it: a chunk a playing player asks for just behind its
// place is made (the owner, 2026-12-12). Resumed on chunk 189's start, hls.js asked for the sound's
// chunk 188 as the player said, with the same seek, that it played a moment into 189; no run of 188
// was planned for its GET nor its wait, and the film started after 31 s (file 18554 on staging,
// 2026-12-12).
func TestInterest_APlayingPlayersWaitForTheChunkBehindItsPlaceStartsARunThere(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	token := harness.play(t, user, chrome(1)).MediaToken
	harness.keepFilmOnesTimeline(t)
	grid, _, err := harness.chunks.Grid(t.Context(), 1)
	if err != nil {
		t.Fatal(err)
	}
	// Chunk 2, where it resumes, is made, and the player loaded it.
	harness.nodeBytes.mutex.Lock()
	storeKey := harness.filmOnesStoreKey(t, "q700k432p", grid.ID())
	harness.nodeBytes.files[nodeproto.PathBytesChunks+"1/chunks-q700k432p/"+storeKey+"/00002.m4s"] = "chunk two"
	harness.nodeBytes.mutex.Unlock()
	base := api.Prefix + "/bytes/media/chunks/" + token + "/q700k432p/"
	if made := harness.getBytePath(t, base+"00002.m4s", user, false, "").status; made != http.StatusOK {
		t.Fatalf("the resume's chunk, made: %d; want 200", made)
	}
	if before := harness.getBytePath(t, base+"00001.m4s", user, false, "").status; before != http.StatusTooEarly {
		t.Fatalf("the chunk behind, not made yet: %d; want 425", before)
	}
	// Its word of where it plays, a moment into chunk 2, lands after that ask.
	said := map[string]any{"pictureStream": "q700k432p", "positionMs": grid.StartsMs[2] + 20, "isPaused": false}
	if answer := harness.do(t, http.MethodPut, "/playback/"+token+"/wants", user, said); answer.status !=
		http.StatusNoContent {
		t.Fatalf("the player's word, playing: %d %s; want 204", answer.status, answer.body)
	}
	if waited := harness.askBytePath(t, http.MethodHead, base+"00001.m4s", user, false, ""); waited.status !=
		http.StatusTooEarly {
		t.Fatalf("the wait for the chunk behind, never made here: %d; want 425", waited.status)
	}
	runs := harness.openJobs(t, jobs.KindMakeChunks)
	if len(runs) != 1 || runs[0].ArgsJSON != `{"firstChunk":1,"lastChunk":1}` {
		t.Errorf("the runs queued: %+v; want one of chunk 1 alone:\n%s", runs, harness.logs.String())
	}
	if logged := harness.logs.String(); strings.Contains(logged, `"logEvent":"chunkWaitNeverCovered"`) {
		t.Errorf("the wait ended with no run of its chunk planned:\n%s", logged)
	}
}
