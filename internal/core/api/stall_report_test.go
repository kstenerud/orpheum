// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// stallReport is a report of seq that says the player stalled at positionMs on a link of 2 Mb/s.
func stallReport(seq, positionMs int64) map[string]any {
	body := reportBody(seq, positionMs, 0)
	body["stalls"] = []any{map[string]any{
		"positionMs": positionMs, "readyState": 1, "isPaused": true,
		"videoBuffered": "306.80-317.06", "audioBuffered": "296.40-317.23", "lastError": "bufferStalledError: stalled",
		"steps": "level 2; frag 2/31 loading; frag 2/31 aborted",
	}}
	body["linkKbps"] = 2000
	return body
}

// lowerQualityOf is the lower quality a report's answer offers, or nil.
func lowerQualityOf(t *testing.T, answer response) *api.LadderBody {
	t.Helper()
	if answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	var output api.ReportOutput
	if err := json.Unmarshal([]byte(answer.body), &output.Body); err != nil {
		t.Fatal(err)
	}
	return output.Body.LowerQuality
}

// A player's first stall starts the quality its link carries, and its sound, where it was, and is
// answered with it, not ready yet; every report after it is answered with it too, so the player
// learns when it is ready (D253 §1, D247 §6). Film 1 averages 2.4 Mb/s, so a link of 2 Mb/s, 1.4
// for the picture, gets 1200k. Its playback started before the film was cut, so not on its ladder
// (D260 §1).
func TestReport_AFirstStallIsAnsweredWithTheLowerQualityItStartedAndSoIsEveryReportAfter(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.shelveAudioStreams(t)
	playing := harness.play(t, user, chrome(1))
	harness.keepFilmOnesTimeline(t)
	if offered := lowerQualityOf(t, harness.report(t, user, playing, reportBody(1, 9_000, 0))); offered != nil {
		t.Errorf("a report before any stall was answered with %+v; want nothing", offered)
	}
	want := api.LadderBody{
		URL: api.Prefix + "/bytes/media/chunks/" + playing.MediaToken + "/master.m3u8", StartBitRateKbps: 1_896,
		QualityKbps: 1200, Height: 480, IsReady: false, FilmPictureKbps: 2400, LinkSharePercent: 70,
	}
	if offered := lowerQualityOf(t, harness.report(t, user, playing, stallReport(2, 12_000))); offered == nil ||
		*offered != want {
		t.Errorf("the first stall was answered with %+v; want %+v, not ready yet", offered, want)
	}
	if runs := harness.openJobs(t, jobs.KindMakeChunks); len(runs) != 2 {
		t.Errorf("after the first stall, the runs open = %d; want the quality's and the sound's", len(runs))
	}
	if again := lowerQualityOf(t, harness.report(t, user, playing, reportBody(3, 14_000, 0))); again == nil ||
		*again != want {
		t.Errorf("a report after the stall was answered with %+v; want the same offer, %+v", again, want)
	}
	// Each stall, and the offer, is logged with where, the quality and whether it is ready
	// (staging, 2026-10-06).
	logged := harness.logs.String()
	for _, want := range []string{
		testutil.EventInJSON("stallsReported"), `"stallPositionsMs":[12000]`,
		`"stallReadyStates":[1]`, `"stallsPaused":[true]`, `"stallVideoBuffered":["306.80-317.06"]`,
		`"stallAudioBuffered":["296.40-317.23"]`, `"stallLastErrors":["bufferStalledError: stalled"]`,
		`"stallSteps":["level 2; frag 2/31 loading; frag 2/31 aborted"]`,
		testutil.EventInJSON("lowerQualityOffered"), `"qualityKbps":1200`, `"isReady":false`,
	} {
		if !strings.Contains(logged, want) {
			t.Errorf("the stall and the offer were not logged as they happened, %s missing:\n%s", want, logged)
		}
	}
}

// A Watch Together guest by link, signed in to nothing, reports by their membership: nothing is kept
// of what they watched, and their stalls are answered as anyone's (D191, D243 §2, D253 §1), on a
// playback started before the film was cut.
func TestReport_AGuestByLinksReportKeepsNothingAndTheirStallsAreAnswered(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	opened := harness.openTogether(t, admin)
	membership := harness.joinByLink(t, admin, opened.Body.SessionID, "my partner", "Anna")
	host := harness.dialTogether(t, opened.Body.MembershipCredential)
	host.awaitWelcome()
	viewer := harness.dialTogether(t, membership.Body.MembershipCredential)
	viewer.awaitWelcome()
	putOn(host, viewer, 1)
	started := harness.viewerPlayback(t, membership.Body.MembershipCredential)
	var playing decision
	if err := json.Unmarshal([]byte(started.body), &playing); err != nil || started.status != http.StatusOK {
		t.Fatalf("POST /together/playback = %d %s", started.status, started.body)
	}
	harness.keepFilmOnesTimeline(t)
	credential := membership.Body.MembershipCredential
	first := stallReport(1, 12_000)
	first["events"] = []any{map[string]any{"kind": "started", "positionMs": 0, "happenedMonoMs": 999_000}}
	if offered := lowerQualityOf(t, harness.report(t, credential, playing, first)); offered == nil ||
		offered.QualityKbps != 1200 {
		t.Errorf("the viewer's first stall was answered with %+v; want 1200k", offered)
	}
	// Nobody's watching is kept: not the host's, whose library it is, nor anyone's.
	for _, userID := range []int64{0, 1} {
		key := sqlcgen.ListPlayEventsOfFileParams{UserID: userID, FileID: 1}
		events, err := harness.database.Read().ListPlayEventsOfFile(t.Context(), key)
		if err != nil || len(events) != 0 {
			t.Errorf("the viewer's reports kept %+v (%v) for user %d; want nothing", events, err, userID)
		}
	}
}

// A Watch Together viewer signed in to an account has their watching kept as their own, as if they
// had played the film alone: the play log's events, their place in the file and, played to its
// finish, the title watched; none of it is the host's (D191, D243 §2; the owner, 2026-12-04).
func TestReport_ASignedInViewersWatchingIsKeptAsTheirOwn(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	partner := harness.signInPartner(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	opened := harness.openTogether(t, admin)
	membership := harness.joinByLinkAs(t, admin, partner, opened.Body.SessionID)
	host := harness.dialTogether(t, opened.Body.MembershipCredential)
	host.awaitWelcome()
	credential := membership.Body.MembershipCredential
	viewer := harness.dialTogether(t, credential)
	viewer.awaitWelcome()
	putOn(host, viewer, 2)
	started := harness.viewerPlayback(t, credential)
	var playing decision
	if err := json.Unmarshal([]byte(started.body), &playing); err != nil || started.status != http.StatusOK {
		t.Fatalf("POST /together/playback = %d %s", started.status, started.body)
	}
	// Film 2 is 1,200 s long: a play to 1,150 s finishes it (D370 §1).
	if answer := harness.report(t, credential, playing, reportBody(1, 1_150_000, 0)); answer.status != http.StatusOK {
		t.Fatalf("the viewer's report: %d %s", answer.status, answer.body)
	}
	for _, kept := range []struct{ what, query, want string }{
		{"the play log", "SELECT user.name, kind, position_ms FROM play_event " +
			"JOIN user ON user.id = play_event.user_id", "partner|started|1150000"},
		{"the place in the file", "SELECT user.name, file_id, position_ms FROM play_position " +
			"JOIN user ON user.id = play_position.user_id", "partner|2|1150000"},
		{"the watched mark", "SELECT user.name, work_id FROM work_watched " +
			"JOIN user ON user.id = work_watched.user_id WHERE watched_at_ms IS NOT NULL", "partner|11"},
	} {
		if got := storetest.QueryRaw(t, harness.databasePath, kept.query); strings.Join(got, " ") != kept.want {
			t.Errorf("%s kept %q; want %q, the signed-in viewer's own", kept.what, got, kept.want)
		}
	}
}

// A report carrying how long the playback took to start is logged, with the link's speed, so a slow
// start shows in the log.
func TestReport_HowLongAPlaybackTookToStartIsLogged(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 4_000, 0)
	body["linkKbps"] = 2500
	body["startup"] = map[string]any{
		"decidedAfterMs": 180, "firstDataAfterMs": 2400, "playingAfterMs": 3100,
		"preloadSteps": "level 4; frag 4/0 loaded; level 0",
		"sound": map[string]any{
			"isThroughWebAudio": true, "baseLatencyMs": 10, "earlierMs": 250, "delayMs": 40, "latencyCountedMs": 90,
			"codecs": "video avc1.64001f; audio mp4a.40.2", "mapping": "initPTS main 0.000",
		},
	}
	if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	logged := harness.logs.String()
	for _, want := range []string{
		testutil.EventInJSON("playbackPlaying"), `"decidedAfterMs":180`, `"firstDataAfterMs":2400`,
		`"playingAfterMs":3100`, `"linkKbps":2500`, `"preloadSteps":"level 4; frag 4/0 loaded; level 0"`,
		testutil.EventInJSON("playbackSound"), `"isThroughWebAudio":true`, `"baseLatencyMs":10`,
		`"outputLatencyMs":"none"`,
		`"earlierMs":250`, `"delayMs":40`, `"latencyCountedMs":90`,
		`"codecs":"video avc1.64001f; audio mp4a.40.2"`, `"mapping":"initPTS main 0.000"`,
	} {
		if !strings.Contains(logged, want) {
			t.Errorf("the log has no %s:\n%s", want, logged)
		}
	}
}

// A report carrying how long the person's seeks took to play again is logged, each with where it
// went, the link's speed and the player's last steps, its quality's choices with why, so a jump that
// felt slow is measured (the owner, 2026-10-12) and one that dropped to 360p explained (2026-10-20).
func TestReport_HowLongASeekTookToPlayAgainIsLogged(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 4_000, 0)
	body["linkKbps"] = 10_400
	body["seeks"] = []map[string]any{{
		"fromPositionMs": 2_759_000, "toPositionMs": 1_461_000, "readyAfterMs": 6900,
		"pictureAfterMs": 1300, "soundAfterMs": 4900,
		"steps": "ceiling 4 to 0: link 900 kb/s, 0.0 s ahead; level 0",
	}}
	if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	logged := harness.logs.String()
	for _, want := range []string{
		testutil.EventInJSON("seekReady"), `"fromPositionMs":2759000`, `"toPositionMs":1461000`,
		`"readyAfterMs":6900`, `"isPaused":false`, `"linkKbps":10400`, `"pictureAfterMs":1300`,
		`"soundAfterMs":4900`, `"steps":"ceiling 4 to 0: link 900 kb/s, 0.0 s ahead; level 0"`,
	} {
		if !strings.Contains(logged, want) {
			t.Errorf("the log has no %s:\n%s", want, logged)
		}
	}
}

// The link's last samples a stall and a seek carry are logged in fields of their own, apart from
// the player's steps, so they never share the steps' 400 characters and the log can be searched for
// them (D352 §5).
func TestReport_TheLinksSamplesAreLoggedApartFromTheSteps(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	const samples = "samples 4 812345B 1203ms fb340ms, 4 790000B 1100ms fb320ms"
	body := reportBody(1, 4_000, 0)
	body["stalls"] = []any{map[string]any{"positionMs": 4_000, "steps": "frag 2/31 aborted", "linkSamples": samples}}
	body["seeks"] = []map[string]any{{
		"fromPositionMs": 2_759_000, "toPositionMs": 1_461_000, "readyAfterMs": 6900,
		"steps": "ceiling 4 to 0", "linkSamples": samples,
	}}
	if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	logged := harness.logs.String()
	for _, want := range []string{`"stallLinkSamples":["` + samples + `"]`, `"linkSamples":"` + samples + `"`} {
		if !strings.Contains(logged, want) {
			t.Errorf("the log has no %s:\n%s", want, logged)
		}
	}
}

// A chunked player's notes on its link since its last report are logged, each sample with the time
// expected and its bound's, and each chunk given up or stuck with the transport and connection that
// carried it (bandwidth-sampling-2026-10-29.md P6; the owner, 2026-10-29: the logs are to show
// whether stalls are per-connection); a report sent again logs none twice, and a note past its
// length is cut.
func TestReport_TheLinksNotesAreLoggedWithWhatCarriedEachStuckChunk(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	const stuck = "gave up a chunk of 3, stuck: 5000 B in 6000 ms, none for 5500 ms;" +
		" carried WebRTC connection 2, up 41 s, 3 under way, last bytes 5512 ms ago"
	body := reportBody(1, 4_000, 0)
	body["linkNotes"] = []string{"sample 3 812345B 1203ms fb340ms exp900 lo1500", stuck, strings.Repeat("y", 300)}
	for range 2 {
		if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
			t.Fatalf("the report: %d %s", answer.status, answer.body)
		}
	}
	logged := harness.logs.String()
	want := `"linkNotes":["sample 3 812345B 1203ms fb340ms exp900 lo1500","` + stuck + `","` +
		strings.Repeat("y", 200) + `"]`
	if strings.Count(logged, want) != 1 {
		t.Errorf("the log has %d of %s, want it once:\n%s", strings.Count(logged, want), want, logged)
	}
}

// A chunk its page's long task excused is listed at info once a playback; those after it are not,
// and the playback's ended line counts them all with the longest task: one Fire TV playback logged
// 302 notes, most of them those (the owner, 2026-12-01).
func TestReport_OnlyThePlaybacksFirstChunkALongTaskExcusedIsListedAndItsEndCountsThem(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, admin, chrome(1))
	excused := func(taskMs string) string {
		return "excused a chunk of 4 on its way (131072 B in 2000 ms), the page busy: a long task of " + taskMs + " ms"
	}
	for seq, notes := range [][]string{{excused("812"), excused("90")}, {excused("2040"), "gave up a chunk of 3"}} {
		body := reportBody(int64(seq+1), 4_000, 0)
		body["linkNotes"] = notes
		if answer := harness.report(t, admin, playing, body); answer.status != http.StatusOK {
			t.Fatalf("the report: %d %s", answer.status, answer.body)
		}
	}
	listed := testutil.LinesWith(harness.logs.String(), "linkNotes")
	if len(listed) != 2 || !strings.Contains(listed[0], `"linkNotes":["`+excused("812")+`"]`) ||
		!strings.Contains(listed[1], `"linkNotes":["gave up a chunk of 3"]`) {
		t.Errorf("the notes listed at info: %q; want the first excused chunk, then the given-up one", listed)
	}
	harness.clock.Advance(5 * time.Hour) // past mediaTokenIdleExpiryHours' starting 4: the next use ends it
	if answer := harness.getBytePath(t, playing.URL, admin, false, ""); answer.status != http.StatusNotFound {
		t.Fatalf("a request idle past its time = %d; want 404, the playback ended", answer.status)
	}
	harness.logs.AwaitEvent(t, "playbackEnded", `"excusedLongTasks":3`, `"longestLongTaskMs":2040`)
}

// A report carrying where the player, asked to play, kept its position is logged with what its video
// showed: a phone's Brave stood at 0:00 "playing", and the log said only that it started (the owner's
// friend, 2026-10-12).
func TestReport_APlayerStandingStillIsLoggedWithWhatItsVideoShowed(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 0, 0)
	body["standstills"] = []map[string]any{{
		"positionMs": 0, "forMs": 5000, "readyState": 4, "networkState": 1, "buffered": "0.00-31.20",
		"lastError": "", "videoWidth": 0, "videoHeight": 0, "decodedFrames": 0, "droppedFrames": 0,
		"isMuted": false, "volume": 1, "isPageHidden": false,
	}}
	if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	logged := harness.logs.String()
	for _, want := range []string{
		testutil.EventInJSON("positionStoodStill"), `"forMs":5000`, `"readyState":4`,
		`"networkState":1`, `"buffered":"0.00-31.20"`, `"videoWidth":0`, `"decodedFrames":0`,
		`"isPageHidden":false`,
	} {
		if !strings.Contains(logged, want) {
			t.Errorf("the log has no %s:\n%s", want, logged)
		}
	}
}

// Each change of a player's play state is logged with where, once, a report sent again logging
// nothing more: a Mac playing alone paused and closed, and the log said only that it had started
// (the owner, 2026-10-12).
func TestReport_EachChangeOfAPlayersPlayStateIsLoggedOnce(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 4_000, 0)
	body["events"] = []any{
		map[string]any{"kind": "started", "positionMs": 4_000, "happenedMonoMs": 980_000},
		map[string]any{"kind": "paused", "positionMs": 9_000, "happenedMonoMs": 990_000},
		map[string]any{"kind": "abandoned", "positionMs": 9_000, "happenedMonoMs": 995_000},
	}
	for range 2 { // the second, a report sent again
		if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
			t.Fatalf("the report: %d %s", answer.status, answer.body)
		}
	}
	logged := harness.logs.String()
	for _, want := range []string{
		`"kind":"started","positionMs":4000`, `"kind":"paused","positionMs":9000`,
		`"kind":"abandoned","positionMs":9000`,
	} {
		if count := strings.Count(logged, want); count != 1 {
			t.Errorf("the log has %s %d times; want once:\n%s", want, count, logged)
		}
	}
	if len(testutil.LinesWith(logged, "playStateChanged")) == 0 {
		t.Errorf("the log names no change of play state:\n%s", logged)
	}
}

// A playback on its film's ladder moves along it by itself: its stalls start nothing and are offered
// nothing (D260 §1).
func TestReport_AStallOnTheLadderIsOfferedNothing(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.shelveAudioStreams(t)
	harness.keepFilmOnesTimeline(t)
	playing := harness.play(t, user, chrome(1))
	if playing.OnLadder == nil {
		t.Fatalf("film 1, cut, started %+v; want it on its ladder", playing)
	}
	started := len(harness.openJobs(t, jobs.KindMakeChunks))
	if offered := lowerQualityOf(t, harness.report(t, user, playing, stallReport(1, 12_000))); offered != nil {
		t.Errorf("a stall on the ladder was answered with %+v; want nothing", offered)
	}
	if runs := len(harness.openJobs(t, jobs.KindMakeChunks)); runs != started {
		t.Errorf("a stall on the ladder opened %d runs; want none", runs-started)
	}
}

// Each quality a player gave up as one its device cannot play is logged with where, so a film that
// freezes on one device says why (D266).
func TestReport_EachQualityAPlayerCannotPlayIsLogged(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 420_500, 0)
	body["unplayables"] = []map[string]any{{
		"qualityKbps": 36_208, "positionMs": 420_500, "readyState": 1, "isPaused": true,
		"videoBuffered": "416.29-499.62", "audioBuffered": "425.70-499.80", "lastError": "",
	}, {"qualityKbps": 20_104, "positionMs": 421_000}}
	if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	logged := harness.logs.String()
	if len(testutil.LinesWith(logged, "qualityUnplayable")) == 0 ||
		!strings.Contains(logged, `"qualityKbps":36208`) || !strings.Contains(logged, `"positionMs":420500`) ||
		!strings.Contains(logged, `"readyState":1`) || !strings.Contains(logged, `"isPaused":true`) ||
		!strings.Contains(logged, `"videoBuffered":"416.29-499.62"`) ||
		!strings.Contains(logged, `"audioBuffered":"425.70-499.80"`) {
		t.Errorf("the first unplayable quality was not logged:\n%s", logged)
	}
	if !strings.Contains(logged, `"qualityKbps":20104`) {
		t.Errorf("the second unplayable quality was not logged:\n%s", logged)
	}
}

// A pause or a jump says where it came from, and each path the page moved to is logged beside it:
// two players' 0.2 s pauses and a 0.25 s jump forward were heard as hiccups, and the log said nothing
// of why (the owner, 2026-10-17).
func TestReport_APausesContextAndThePagesPathMovesAreLogged(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 4_000, 0)
	body["events"] = []any{
		map[string]any{"kind": "paused", "positionMs": 9_000, "happenedMonoMs": 990_000, "context": map[string]any{
			"isPageHidden": true, "mediaSessionAction": "pause", "readyState": 4, "audioBuffered": "8.000-12.000",
		}},
		map[string]any{"kind": "seeked", "positionMs": 9_251, "happenedMonoMs": 991_000, "context": map[string]any{
			"skippedBy": "hole",
		}},
		// A Fire TV's step back no one meant, and what asked it (staging, 2026-10-29).
		map[string]any{"kind": "seeked", "positionMs": 4_000, "happenedMonoMs": 991_200, "context": map[string]any{
			"soughtBy": "seekBack-media",
		}},
		// A Chromecast's seek to where it plays as another track is heard (staging, 2026-12-31).
		map[string]any{"kind": "seeked", "positionMs": 4_000, "happenedMonoMs": 991_400, "context": map[string]any{
			"skippedBy": "soundSwitch",
		}},
		// A Fire TV's second start 0.6 s after its first, and what it played on from (2026-10-28).
		map[string]any{"kind": "started", "positionMs": 9_300, "happenedMonoMs": 991_600, "context": map[string]any{
			"readyState": 4, "startedAfter": "waiting", "stoodMs": 180,
		}},
	}
	body["pathMoves"] = []any{map[string]any{"to": "WebRTC", "happenedMonoMs": 989_500}}
	if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	logged := harness.logs.String()
	for _, want := range []string{
		`"kind":"paused","positionMs":9000,"isPageHidden":true`, `"mediaSessionAction":"pause"`,
		`"audioBuffered":"8.000-12.000"`, `"kind":"seeked","positionMs":9251`, `"skippedBy":"hole"`,
		`"kind":"seeked","positionMs":4000`, `"soughtBy":"seekBack-media"`, `"skippedBy":"soundSwitch"`,
		`"kind":"started","positionMs":9300`, `"startedAfter":"waiting","stoodMs":180`,
		testutil.EventInJSON("pathMoved"), `"to":"WebRTC","happenedMonoMs":989500`,
	} {
		if !strings.Contains(logged, want) {
			t.Errorf("the log has no %s:\n%s", want, logged)
		}
	}
}

// A report carrying where the player's picture stood still while its clock ran is logged in one line,
// each freeze with what its player read there, and how many it left out; the report sent again logs
// nothing more. A Fire TV's picture stopped for half a second now and then, the sound playing on, and
// the log said nothing of it (the owner, 2026-12-01).
func TestReport_APlayersPictureFreezesAreLoggedOnceWithWhatItRead(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 61_000, 0)
	body["pictureFreezes"] = []map[string]any{{
		"positionMs": 60_200, "stoodStillMs": 1535, "clockRanMs": 1520, "mediaJumpMs": 1542,
		"decodedFrames": 1440, "droppedFrames": 9, "aheadMs": 12_400, "behindMs": 30_000,
		"videoAheadMs": 12_400, "audioAheadMs": 20_100, "playingLevel": 4, "playingLevelKbps": 27_500,
		"videoCodec": "hvc1.1.6.L120.90", "loadingLevel": 4, "loadingForMs": 900, "loadingBytes": 16_900_000,
		"lastChunkLevel": 4, "lastChunkBytes": 4_200_000, "lastChunkMs": 6000, "lastChunkLoadMs": 2100,
		"lastChunkKbps": 5600, "lastChunkAgoMs": 2400, "lastAppendMs": 48, "lastAppendAgoMs": 2300,
		"longestTaskMs": 88, "frameCallbackLateMs": 12, "jsHeapUsedMb": 41, "jsHeapLimitMb": 1024,
		"longestTaskCause": "longest script event-listener appended (player.js:120) 80 ms",
	}}
	body["pictureFreezesOmitted"] = 2
	for range 2 {
		if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
			t.Fatalf("the report: %d %s", answer.status, answer.body)
		}
	}
	logged := harness.logs.String()
	if got := strings.Count(logged, testutil.EventInJSON("pictureStoodStill")); got != 1 {
		t.Errorf("the log has %d picture freeze lines, want 1:\n%s", got, logged)
	}
	for _, want := range []string{
		`"positionMs":60200`, `"stoodStillMs":1535`, `"clockRanMs":1520`, `"mediaJumpMs":1542`,
		`"droppedFrames":9`, `"videoAheadMs":12400`, `"audioAheadMs":20100`, `"playingLevelKbps":27500`,
		`"videoCodec":"hvc1.1.6.L120.90"`, `"loadingBytes":16900000`, `"lastChunkKbps":5600`,
		`"lastAppendMs":48`, `"longestTaskMs":88`, `"frameCallbackLateMs":12`, `"jsHeapUsedMb":41`,
		`"pictureFreezesOmitted":2`,
		`"longestTaskCause":"longest script event-listener appended (player.js:120) 80 ms"`,
	} {
		if !strings.Contains(logged, want) {
			t.Errorf("the log has no %s:\n%s", want, logged)
		}
	}
}

// A text log, which production writes, says each freeze's optional readings as their values: it wrote
// each as its pointer's address, so the first freezes logged on production said nothing of what the
// player read (2026-12-02).
func TestPictureFreezeBody_ATextLogWritesItsReadingsNotTheirAddresses(t *testing.T) {
	t.Parallel()
	ahead, dropped := int64(12_400), int64(9)
	var written strings.Builder
	logger := slog.New(slog.NewTextHandler(&written, nil))
	logger.Info("a player's picture stood still", "pictureFreezes", []api.PictureFreezeBody{{
		PositionMs: 60_200, StoodStillMs: 257, AheadMs: &ahead, DroppedFrames: &dropped,
	}})
	logged := written.String()
	for _, want := range []string{`\"positionMs\":60200`, `\"aheadMs\":12400`, `\"droppedFrames\":9`} {
		if !strings.Contains(logged, want) {
			t.Errorf("the text log has no %s:\n%s", want, logged)
		}
	}
	if strings.Contains(logged, "0x") || strings.Contains(logged, "loadingLevel") {
		t.Errorf("the text log writes an address or an absent reading:\n%s", logged)
	}
}

// A report of more picture freezes than a report carries is refused, as every bound of a report is:
// the player keeps the longest and counts the rest.
func TestReport_MorePictureFreezesThanAReportCarriesAreRefused(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 61_000, 0)
	freezes := make([]map[string]any, 0, 6)
	for range 6 {
		freezes = append(freezes, map[string]any{
			"positionMs": 60_200, "stoodStillMs": 300, "clockRanMs": 300, "mediaJumpMs": 300,
		})
	}
	body["pictureFreezes"] = freezes
	if answer := harness.report(t, user, playing, body); answer.status != http.StatusUnprocessableEntity {
		t.Errorf("a report of 6 freezes: %d %s, want %d", answer.status, answer.body, http.StatusUnprocessableEntity)
	}
}

// The start of a playback is logged with the device's memory and processors, where its player said
// them, and whether it watches its picture for freezes: a Fire TV Stick of 922 MB froze its picture
// with its memory short (the owner, 2026-12-01).
func TestReport_APlaybacksStartIsLoggedWithItsDevicesMemoryAndProcessors(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 4_000, 0)
	body["startup"] = map[string]any{
		"decidedAfterMs": 180, "firstDataAfterMs": 2400, "playingAfterMs": 3100,
		"deviceMemoryGb": 0.5, "hardwareConcurrency": 4, "isPictureWatched": true,
	}
	if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	logged := harness.logs.String()
	for _, want := range []string{
		testutil.EventInJSON("playbackPlaying"), `"deviceMemoryGb":0.5`, `"hardwareConcurrency":4`,
		`"isPictureWatched":true`,
	} {
		if !strings.Contains(logged, want) {
			t.Errorf("the log has no %s:\n%s", want, logged)
		}
	}
}
