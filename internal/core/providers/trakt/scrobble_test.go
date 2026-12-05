// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// The titles the scrobble tests play, each the one title of its file of fileLength, but for
// fileOfTwo, filed as two films.
const (
	filmFile      = int64(10) // film 10: TMDB 101 and IMDb tt0000101
	episodeFile   = int64(11) // episode 11: TVDB 2002
	extraFile     = int64(12) // extra 12: TMDB 103
	noIDFile      = int64(13) // film 13: no id at all
	fileOfTwo     = int64(14) // films 14 and 15, each TMDB
	fileLength    = int64(1_000_000)
	film          = int64(10)
	episodeTitle  = int64(11)
	extraTitle    = int64(12)
	filmWithNoIDs = int64(13)
)

// seedTitles files the scrobble tests' titles.
func (fixture linksFixture) seedTitles(t *testing.T) {
	t.Helper()
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO node (id, name, enrolled_at) VALUES (1, 'nas', 1)`,
		`INSERT INTO library
		  (id, name, kind, metadata_source, change_detection, check_every_hours, is_writable, created_at)
		  VALUES (1, 'Films', 'movie', 'nfo_then_tmdb', 'interval', 6, 0, 1)`,
		`INSERT INTO item
		  (id, kind, filing_library_id, added_at, followed_source, followed_source_id, identification_state)
		  VALUES (10, 'movie', 1, 1, 'tmdb', '101', 'identified'),
		         (11, 'episode', 1, 1, 'tvdb', '2002', 'identified'),
		         (12, 'extra', 1, 1, 'tmdb', '103', 'identified'),
		         (13, 'movie', 1, 1, 'none', NULL, 'unidentified'),
		         (14, 'movie', 1, 1, 'tmdb', '104', 'identified'),
		         (15, 'movie', 1, 1, 'tmdb', '105', 'identified')`,
		`INSERT INTO item_provider_id (item_id, provider, provider_id)
		  VALUES (10, 'tmdb', '101'), (10, 'imdb', 'tt0000101')`,
		`INSERT INTO work (id, kind) VALUES (10, 'movie'), (11, 'episode'), (12, 'extra'), (13, 'movie'),
		  (14, 'movie'), (15, 'movie')`,
		`INSERT INTO version (id, work_id, created_at) VALUES (10, 10, 1), (11, 11, 1), (12, 12, 1), (13, 13, 1),
		  (14, 14, 1), (15, 15, 1)`,
		`INSERT INTO file (id, size_bytes) VALUES (10, 1), (11, 1), (12, 1), (13, 1), (14, 1)`,
		`INSERT INTO place
		  (id, file_id, node_id, path, reported_path_raw, modified_at, filing, first_seen_at, last_seen_at)
		  SELECT id AS place_id, id AS file_id, 1, '/a/' || id || '.mp4', CAST('/a/' || id || '.mp4' AS BLOB),
		    1, 'read', 1, 1
		  FROM file`,
		`INSERT INTO file_filing
		  (file_id, library_kind, filing, filing_reason, version_id, part_index, identified_from_path)
		  VALUES (10, 'movie', 'listed', 'movie folder', 10, 1, '/a/10.mp4'),
		         (11, 'movie', 'listed', 'movie folder', 11, 1, '/a/11.mp4'),
		         (12, 'movie', 'listed', 'movie folder', 12, 1, '/a/12.mp4'),
		         (13, 'movie', 'listed', 'movie folder', 13, 1, '/a/13.mp4'),
		         (14, 'movie', 'listed', 'movie folder', 14, 1, '/a/14.mp4'),
		         (14, 'other', 'listed', 'movie folder', 15, 1, '/a/14.mp4')`,
		fmt.Sprintf(`INSERT INTO file_probe (file_id, probe_json, duration_ms) VALUES
		  (10, '{}', %[1]d), (11, '{}', %[1]d), (12, '{}', %[1]d), (13, '{}', %[1]d), (14, '{}', %[1]d)`, fileLength),
	)
}

// play logs person's playing of file and keeps their position in it, as the playback package does,
// now.
func (fixture linksFixture) play(t *testing.T, kind string, file, positionMs int64) {
	t.Helper()
	now := fixture.clock.Now().UnixMilli()
	storetest.ExecRaw(t, fixture.database.Path(), fmt.Sprintf(
		`INSERT INTO play_event (user_id, file_id, kind, position_ms, happened_at) VALUES (%d, %d, '%s', %d, %d)`,
		person, file, kind, positionMs, now), fmt.Sprintf(
		`INSERT INTO play_position (user_id, file_id, position_ms, report_seq, updated_at, position_read_at)
		  VALUES (%[1]d, %[2]d, %[3]d, 1, %[4]d, %[4]d)
		  ON CONFLICT (user_id, file_id) DO UPDATE SET position_ms = excluded.position_ms,
		    updated_at = excluded.updated_at, position_read_at = excluded.position_read_at`,
		person, file, positionMs, now))
}

// watchedByPlay makes title watched now, as a play past its watched point does: one watch more, a
// play held, and, as the playback package writes it, the play queued for the person's Trakt as a
// stop at their place in the file, when the switch is on and the title is due (D622 §8).
func (fixture linksFixture) watchedByPlay(t *testing.T, title int64) {
	t.Helper()
	ctx := t.Context()
	now := fixture.clock.Now().UnixMilli()
	isOn, err := fixture.settings.Bool(ctx, settings.ShouldUseTrakt)
	if err != nil {
		t.Fatal(err)
	}
	progress := playback.TraktProgress(0, 0)
	if positions := storetest.QueryRaw(t, fixture.database.Path(), fmt.Sprintf(
		`SELECT play_position.position_ms FROM version
		  JOIN file_filing ON file_filing.version_id = version.id
		  JOIN play_position ON play_position.user_id = %d AND play_position.file_id = file_filing.file_id
		  WHERE version.work_id = %d ORDER BY play_position.position_read_at DESC LIMIT 1`,
		person, title)); len(positions) == 1 {
		position, parseErr := strconv.ParseInt(positions[0], 10, 64)
		if parseErr != nil {
			t.Fatal(parseErr)
		}
		progress = playback.TraktProgress(position, fileLength)
	}
	err = fixture.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		playID, insertErr := queries.InsertWorkPlay(ctx, sqlcgen.InsertWorkPlayParams{
			UserID: person, WorkID: title, PlayedAt: now, How: playback.SourcePlay,
		})
		if insertErr != nil {
			return fmt.Errorf("hold the play: %w", insertErr)
		}
		if !isOn {
			return nil
		}
		due, dueErr := queries.GetTraktWriteDue(ctx, sqlcgen.GetTraktWriteDueParams{UserID: person, WorkID: title})
		if dueErr != nil {
			return fmt.Errorf("read whether the play is due: %w", dueErr)
		}
		if due != 1 {
			return nil
		}
		_, insertErr = queries.InsertTraktWrite(ctx, sqlcgen.InsertTraktWriteParams{
			UserID: person, WorkID: title, Action: playback.TraktAdd, PlayID: &playID, At: now,
			Progress: &progress, Via: playback.TraktViaScrobble,
		})
		if insertErr != nil {
			return fmt.Errorf("queue the play: %w", insertErr)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	storetest.ExecRaw(t, fixture.database.Path(), fmt.Sprintf(
		`INSERT INTO work_watched (user_id, work_id, watched_at, play_count, last_watched_at, source)
		  VALUES (%[1]d, %[2]d, %[3]d, 1, %[3]d, 'play')
		  ON CONFLICT (user_id, work_id) DO UPDATE SET play_count = play_count + 1,
		    last_watched_at = excluded.last_watched_at, source = 'play'`,
		person, title, fixture.clock.Now().UnixMilli()))
}

// ticks lets a second pass, n times, ticking after each.
func (fixture linksFixture) ticks(t *testing.T, n int) {
	t.Helper()
	for range n {
		fixture.clock.Advance(time.Second)
		fixture.links.Tick(t.Context())
	}
}

// sentScrobble is a scrobble as the fake Trakt took it.
type sentScrobble struct {
	Action   string
	Kind     string
	IDs      map[string]any
	Progress float64
	Bearer   string
}

func (sent sentScrobble) String() string {
	return fmt.Sprintf("%s %s %v at %.0f", sent.Action, sent.Kind, sent.IDs, sent.Progress)
}

// scrobbles are the scrobbles the fake Trakt was sent, in order.
func (fixture linksFixture) scrobbles(t *testing.T) []sentScrobble {
	t.Helper()
	fixture.fake.mutex.Lock()
	defer fixture.fake.mutex.Unlock()
	var sent []sentScrobble
	for _, request := range fixture.fake.requests {
		action, isScrobble := strings.CutPrefix(request.Path, "/scrobble/")
		if !isScrobble {
			continue
		}
		var body map[string]json.RawMessage
		if err := json.Unmarshal(request.Raw, &body); err != nil {
			t.Fatalf("a scrobble's body %q: %v", request.Raw, err)
		}
		one := sentScrobble{Action: action, Bearer: request.Header.Get("Authorization")}
		if err := json.Unmarshal(body["progress"], &one.Progress); err != nil {
			t.Fatalf("a scrobble's progress in %q: %v", request.Raw, err)
		}
		for _, kind := range []string{"movie", "episode"} {
			if title, has := body[kind]; has {
				var ids struct {
					IDs map[string]any `json:"ids"`
				}
				if err := json.Unmarshal(title, &ids); err != nil {
					t.Fatal(err)
				}
				one.Kind, one.IDs = kind, ids.IDs
			}
		}
		sent = append(sent, one)
	}
	return sent
}

func (fixture linksFixture) wantScrobbles(t *testing.T, want ...string) {
	t.Helper()
	sent := fixture.scrobbles(t)
	got := make([]string, 0, len(sent))
	for _, one := range sent {
		got = append(got, one.String())
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("Trakt was sent\n  %s\nwant\n  %s", strings.Join(got, "\n  "), strings.Join(want, "\n  "))
	}
}

// newScrobbleFixture is a person linked, with the titles filed.
func newScrobbleFixture(t *testing.T) linksFixture {
	t.Helper()
	fixture := newLinksFixture(t)
	fixture.seedTitles(t)
	fixture.link(t)
	return fixture
}

// A film's play is sent as it starts and pauses, by its own ids, at its share of the file, with the
// person's own token and never faster than a write a second.
func TestScrobble_AFilmsPlayIsSentAsItStartsAndPausesByItsIDs(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.play(t, "started", filmFile, 0)
	fixture.play(t, "seeked", filmFile, 300_000)
	fixture.play(t, "paused", filmFile, 500_000)
	fixture.ticks(t, 1)
	if sent := fixture.scrobbles(t); len(sent) != 1 {
		t.Fatalf("one tick sent %v; want only the start, a write a second", sent)
	}
	fixture.ticks(t, 3)
	fixture.wantScrobbles(t,
		"start movie map[imdb:tt0000101 tmdb:101] at 0",
		"pause movie map[imdb:tt0000101 tmdb:101] at 50")
	for _, sent := range fixture.scrobbles(t) {
		if sent.Bearer != "Bearer "+fakeAccessToken {
			t.Errorf("a scrobble was sent with %q; want the person's own token", sent.Bearer)
		}
	}
}

// Trakt ignores a pause under 1 % of a title with a 422, so none is sent.
func TestScrobble_APauseInTheFirstHundredthIsNotSent(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.play(t, "started", filmFile, 0)
	fixture.play(t, "paused", filmFile, 9_000)
	fixture.ticks(t, 5)
	fixture.wantScrobbles(t, "start movie map[imdb:tt0000101 tmdb:101] at 0")
}

// A scrobble Trakt ignores (422) is that scrobble's answer, no failure of Trakt's: the person's
// next start is sent a second on, with no wait.
func TestScrobble_AScrobbleTraktIgnoresHoldsBackNothingAfterIt(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.fake.answer("/scrobble/pause", http.StatusUnprocessableEntity)
	fixture.play(t, "started", filmFile, 0)
	fixture.play(t, "paused", filmFile, 500_000)
	fixture.ticks(t, 3)
	fixture.play(t, "started", filmFile, 500_000)
	fixture.ticks(t, 3)
	fixture.wantScrobbles(t,
		"start movie map[imdb:tt0000101 tmdb:101] at 0",
		"pause movie map[imdb:tt0000101 tmdb:101] at 50",
		"start movie map[imdb:tt0000101 tmdb:101] at 50")
}

// Trakt would call 85 a play; once the title became watched here, one stop at the person's
// position is sent, once (D615 §3).
func TestScrobble_AStopIsSentOnceTheTitleBecameWatchedHereAndNeverBelowIt(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.play(t, "started", filmFile, 0)
	fixture.play(t, "abandoned", filmFile, 850_000)
	fixture.ticks(t, 4)
	fixture.wantScrobbles(t,
		"start movie map[imdb:tt0000101 tmdb:101] at 0",
		"pause movie map[imdb:tt0000101 tmdb:101] at 85")
	fixture.play(t, "completed", filmFile, fileLength)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 6)
	fixture.wantScrobbles(t,
		"start movie map[imdb:tt0000101 tmdb:101] at 0",
		"pause movie map[imdb:tt0000101 tmdb:101] at 85",
		"pause movie map[imdb:tt0000101 tmdb:101] at 100",
		"stop movie map[imdb:tt0000101 tmdb:101] at 100")
}

// A title already watched, played again, is sent as any play, and its finish here, another watch,
// as another stop (the owner, 2026-12-04: a rewatch, "whichever is the more efficient way").
func TestScrobble_ARewatchIsSentAsAnyPlayAndItsFinishAsAnotherStop(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.play(t, "completed", filmFile, fileLength)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 4)
	fixture.play(t, "started", filmFile, 0)
	fixture.ticks(t, 3)
	fixture.play(t, "completed", filmFile, fileLength)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 4)
	fixture.wantScrobbles(t,
		"pause movie map[imdb:tt0000101 tmdb:101] at 100",
		"stop movie map[imdb:tt0000101 tmdb:101] at 100",
		"start movie map[imdb:tt0000101 tmdb:101] at 0",
		"pause movie map[imdb:tt0000101 tmdb:101] at 100",
		"stop movie map[imdb:tt0000101 tmdb:101] at 100")
}

// A stop carries the person's real progress, where they were in the file when it was sent, and
// never under 80, Trakt's least for a play: a title watched at 93% is sent at 93, one whose
// position is not known at 80 (the owner, 2026-12-04: "give the real progress (at least 80)").
func TestScrobble_AStopCarriesTheRealProgressAndNeverUnder80(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.play(t, "completed", filmFile, 930_000)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 4)
	fixture.watchedByPlay(t, episodeTitle)
	fixture.ticks(t, 3)
	fixture.wantScrobbles(t,
		"pause movie map[imdb:tt0000101 tmdb:101] at 93",
		"stop movie map[imdb:tt0000101 tmdb:101] at 93",
		"stop episode map[tvdb:2002] at 80")
}

// A person with no link has nothing sent.
func TestScrobble_NothingIsSentWithoutALink(t *testing.T) {
	t.Parallel()
	fixture := newLinksFixture(t)
	fixture.seedTitles(t)
	fixture.ticks(t, 1)
	fixture.play(t, "started", filmFile, 0)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 4)
	if count := fixture.fake.count(); count != 0 {
		t.Errorf("with no link, Trakt was sent %d requests; want none", count)
	}
}

// While the admin has Trakt off nothing is sent, and what was played or became watched meanwhile
// is not sent when it is turned back on.
func TestScrobble_WhileTheSwitchIsOffNothingIsSentThenOrLater(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.settings.set(false)
	fixture.ticks(t, 1)
	fixture.play(t, "started", filmFile, 0)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 3)
	fixture.settings.set(true)
	fixture.ticks(t, 4)
	fixture.wantScrobbles(t)
}

// An episode is sent as an episode by its own ids; an extra, and a file of two films, are not
// sent at all.
func TestScrobble_OnlyAFilmOrAnEpisodeIsSent(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.play(t, "started", extraFile, 0)
	fixture.play(t, "started", fileOfTwo, 0)
	fixture.play(t, "started", episodeFile, 0)
	fixture.watchedByPlay(t, extraTitle)
	fixture.ticks(t, 4)
	fixture.wantScrobbles(t, "start episode map[tvdb:2002] at 0")
}

// A title with no id Trakt accepts is not sent, and the log says so at DEBUG by its id.
func TestScrobble_ATitleWithNoIDIsNotSentAndSaysSoByItsID(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.play(t, "started", noIDFile, 0)
	fixture.watchedByPlay(t, filmWithNoIDs)
	fixture.ticks(t, 4)
	fixture.wantScrobbles(t)
	if !strings.Contains(fixture.log.String(), fmt.Sprintf("titleId=%d", filmWithNoIDs)) ||
		!strings.Contains(fixture.log.String(), "level=DEBUG") {
		t.Errorf("the log does not say at DEBUG that title %d has no id:\n%s", filmWithNoIDs, fixture.log.String())
	}
}

// A scrobble Trakt took is said at DEBUG by its title's id and its action, so a walk can be read
// from the log.
func TestScrobble_AScrobbleTraktTookIsSaidAtDebug(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.play(t, "started", filmFile, 0)
	fixture.ticks(t, 3)
	fixture.wantScrobbles(t, "start movie map[imdb:tt0000101 tmdb:101] at 0")
	said := fixture.log.String()
	if !strings.Contains(said, "logEvent=traktScrobbleSent") || !strings.Contains(said, "action=start") ||
		!strings.Contains(said, fmt.Sprintf("titleId=%d", film)) {
		t.Errorf("the log does not say the start of title %d was taken:\n%s", film, said)
	}
}

func TestScrobble_ARefusedTokenEndsTheLink(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.fake.answer("/scrobble/start", http.StatusUnauthorized)
	fixture.play(t, "started", filmFile, 0)
	fixture.ticks(t, 2)
	if state := fixture.state(t); state.Kind != KindNeedsLinkingAgain {
		t.Fatalf("after Trakt refused the token, the link is %+v; want needs linking again", state)
	}
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 3)
	if sent := fixture.scrobbles(t); len(sent) != 1 {
		t.Errorf("after the refusal Trakt was sent %v; want only the refused start", sent)
	}
}

// While Trakt fails, a stop waits a minute, and its play is sent when Trakt answers again, as a
// history add read back (D622 settled list: a later try is AddToHistory); starts and pauses in the
// meantime are dropped, never sent late.
func TestScrobble_AStopWaitsOutTraktFailingAndIsSentAfter(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.fake.answer("/scrobble/stop", http.StatusServiceUnavailable)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 30)
	if sent := fixture.scrobbles(t); len(sent) != 1 {
		t.Fatalf("in 30 s of Trakt failing it was sent %v; want one try, then a minute's wait", sent)
	}
	fixture.play(t, "started", episodeFile, 0)
	fixture.ticks(t, 1)
	fixture.clock.Advance(time.Minute)
	fixture.links.Tick(t.Context())
	fixture.ticks(t, 30)
	fixture.wantScrobbles(t, "stop movie map[imdb:tt0000101 tmdb:101] at 80")
	if adds, entries := len(fixture.fake.requestsTo("/sync/history")), fixture.fake.entries(); adds != 1 ||
		len(entries) != 1 {
		t.Errorf("a minute later Trakt was sent %d history adds and holds %v; want the play added once", adds, entries)
	}
}

// A stop Trakt answers 409 to, one it already took, is kept as sent and not sent again.
func TestScrobble_AStopTraktAlreadyTookIsKeptAsSent(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.fake.answer("/scrobble/stop", http.StatusConflict)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 5)
	fixture.wantScrobbles(t, "stop movie map[imdb:tt0000101 tmdb:101] at 80")
}

// Unlinking forgets what was kept of the person's titles at Trakt and what was still to be sent,
// with the link (D622 section 12).
func TestScrobble_UnlinkingForgetsWhatWasSent(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 3)
	fixture.watchedByPlay(t, episodeTitle)
	kept := storetest.QueryRaw(t, fixture.database.Path(), `SELECT work_id FROM trakt_work`)
	waiting := storetest.QueryRaw(t, fixture.database.Path(), `SELECT work_id FROM trakt_write`)
	if len(kept) != 1 || len(waiting) != 1 {
		t.Fatalf("after the stop, kept %v and waiting %v; want the film kept, the episode waiting", kept, waiting)
	}
	if _, err := fixture.links.Unlink(t.Context(), person); err != nil {
		t.Fatal(err)
	}
	kept = storetest.QueryRaw(t, fixture.database.Path(), `SELECT work_id FROM trakt_work`)
	waiting = storetest.QueryRaw(t, fixture.database.Path(), `SELECT work_id FROM trakt_write`)
	if len(kept) != 0 || len(waiting) != 0 {
		t.Errorf("after unlinking, kept %v and waiting %v; want nothing", kept, waiting)
	}
}

// A refresh keeps when the person linked: a title watched between linking and the refresh is
// still sent.
func TestScrobble_ARefreshKeepsWhenThePersonLinked(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.fake.answer("/scrobble/stop", http.StatusServiceUnavailable)
	fixture.clock.Advance(time.Hour)
	fixture.watchedByPlay(t, film)
	fixture.clock.Advance(6 * 24 * time.Hour)
	fixture.links.Tick(t.Context())
	if refreshes := len(fixture.fake.requestsTo("/oauth/token")); refreshes != 1 {
		t.Fatalf("Trakt was asked %d refreshes; want 1", refreshes)
	}
	fixture.fake.answer("/scrobble/stop", http.StatusCreated)
	fixture.clock.Advance(time.Hour)
	fixture.ticks(t, 2)
	sent := fixture.scrobbles(t)
	if len(sent) == 0 || sent[len(sent)-1].Bearer != "Bearer "+fakeNewAccess {
		t.Errorf("after the refresh Trakt was sent %v; want the stop, with the new token", sent)
	}
}
