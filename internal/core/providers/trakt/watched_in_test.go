// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// newImportFixture is a linked person and the scrobble tests' titles, the episode found by its own
// TVDB id as well as following it, as a matched title is, in the series the fake's show matches.
// The library is whole before linking, so the first pass's mark of it is the one kept (D746).
func newImportFixture(t *testing.T) linksFixture {
	t.Helper()
	fixture := newLinksFixture(t)
	fixture.seedTitles(t)
	fixture.seedSeries(t)
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO item_provider_id (item_id, provider, provider_id) VALUES (11, 'tvdb', '2002')`)
	fixture.link(t)
	return fixture
}

// seriesTitle is the series the fixture's episode is in, following the TVDB id the fake gives
// fakeShow: the show a person's Trakt holds the episode's entries under matches it (D748 section 1).
const seriesTitle = 20

// seedSeries makes seriesTitle, the episode its first, in its first season.
func (fixture linksFixture) seedSeries(t *testing.T) {
	t.Helper()
	storetest.ExecRaw(t, fixture.database.Path(),
		fmt.Sprintf(`INSERT INTO item
		  (id, kind, filing_library_id, added_at_ms, followed_source, followed_source_id, identification_state)
		  VALUES (%d, 'series', 1, 1, 'tvdb', '%d', 'identified')`, seriesTitle, fakeShowTVDB),
		fmt.Sprintf(`INSERT INTO sequence (id, kind, created_by) VALUES (%d, 'series', 'scanner')`, seriesTitle),
		fmt.Sprintf(`INSERT INTO ordering (id, sequence_id, name) VALUES (1, %d, 'aired')`, seriesTitle),
		storetest.Positions(fmt.Sprintf("(1, %d, 1, 1, 10001)", episodeTitle)))
}

// filmPlay and episodePlay are a play in a person's history at Trakt, as Trakt gives it.
func filmPlay(historyID int64, watchedAt time.Time, tmdb int64) map[string]any {
	return map[string]any{
		"id": historyID, "watched_at": watchedAt.UTC().Format(time.RFC3339), "action": "watch", "type": "movie",
		"movie": map[string]any{"ids": map[string]any{"trakt": historyID + 1000, "tmdb": tmdb, "imdb": nil}},
	}
}

// episodePlay is a play of the episode with TVDB id 2002, the one episode the fixture holds.
func episodePlay(historyID int64, watchedAt time.Time) map[string]any {
	return episodePlayByTVDB(historyID, watchedAt, 2002)
}

// episodePlayByTVDB is a play of an episode named at Trakt by its TVDB id alone.
func episodePlayByTVDB(historyID int64, watchedAt time.Time, tvdb int64) map[string]any {
	return map[string]any{
		"id": historyID, "watched_at": watchedAt.UTC().Format(time.RFC3339), "action": "scrobble", "type": "episode",
		"episode": map[string]any{"ids": map[string]any{"trakt": historyID + 2000, "tvdb": tvdb, "tmdb": nil}},
	}
}

// episodePlayByTMDB is a play of an episode named at Trakt by its TMDB id alone.
func episodePlayByTMDB(historyID int64, watchedAt time.Time, tmdb int64) map[string]any {
	return map[string]any{
		"id": historyID, "watched_at": watchedAt.UTC().Format(time.RFC3339), "action": "scrobble", "type": "episode",
		"episode": map[string]any{"ids": map[string]any{"trakt": historyID + 2000, "tmdb": tmdb, "tvdb": nil}},
	}
}

// watchedHere is how many live plays a watched title holds, how its latest came and when (D622 §6),
// "none" where it is not watched.
func (fixture linksFixture) watchedHere(t *testing.T, title int64) string {
	t.Helper()
	rows := storetest.QueryRaw(t, fixture.database.Path(), fmt.Sprintf(
		`SELECT count(play.id) || ' by ' || coalesce((SELECT latest.how FROM live_work_play AS latest
		    WHERE latest.user_id = work_watched.user_id AND latest.work_id = work_watched.work_id
		    ORDER BY latest.played_at_ms DESC, latest.id DESC LIMIT 1), '-') || ' at ' ||
		    coalesce(max(play.played_at_ms), '-')
		  FROM work_watched
		  LEFT JOIN live_work_play AS play
		    ON play.user_id = work_watched.user_id AND play.work_id = work_watched.work_id
		  WHERE work_watched.user_id = %d AND work_watched.work_id = %d AND work_watched.watched_at_ms IS NOT NULL
		  GROUP BY work_watched.user_id, work_watched.work_id`, person, title))
	if len(rows) == 0 {
		return "none"
	}
	return rows[0]
}

// What a person watched at Trakt, read title by title for the titles here alone, marks the titles
// here it names by their own ids watched, each counted once a play, its last watch Trakt's; and a
// mark from Trakt is never sent back to it (D610 rule 7; D622 §7).
func TestImport_WhatThePersonWatchedAtTraktIsMarkedWatchedHereAndNotSentBack(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	day := fixture.clock.Now().Add(-24 * time.Hour).Truncate(time.Second)
	fixture.fake.watched("movies", filmPlay(1, day, 101), filmPlay(2, day.Add(time.Hour), 999))
	fixture.fake.watched("episodes",
		episodePlay(3, day.Add(2*time.Hour)), episodePlay(4, day.Add(-time.Hour)))
	fixture.ticks(t, 8)
	if got, want := fixture.watchedHere(t, film), fmt.Sprintf("1 by trakt at %d", day.UnixMilli()); got != want {
		t.Errorf("the film watched once at Trakt is %s here; want %s", got, want)
	}
	want := fmt.Sprintf("2 by trakt at %d", day.Add(2*time.Hour).UnixMilli())
	if got := fixture.watchedHere(t, episodeTitle); got != want {
		t.Errorf("the episode watched twice at Trakt is %s here; want %s", got, want)
	}
	if got := len(fixture.fake.requestsTo("/sync/history/movies/1101")); got != 1 {
		t.Errorf("the film here had its entries asked for %d times; want once", got)
	}
	if got := len(fixture.fake.requestsTo("/sync/history/movies/1999")); got != 0 {
		t.Errorf("a film not here had its entries asked for %d times; want never", got)
	}
	fixture.ticks(t, 5)
	fixture.wantScrobbles(t)
}

// An episode is matched, and sent, by the TMDB id it follows, which is all an episode found in its
// series' listing has: its play at Trakt watches it here, and its own play is sent by that id (D746).
func TestImport_AnEpisodeIsMatchedAndSentByTheTMDBIDItFollows(t *testing.T) {
	t.Parallel()
	fixture := newLinksFixture(t)
	fixture.seedTitles(t)
	fixture.seedSeries(t)
	storetest.ExecRaw(t, fixture.database.Path(), fmt.Sprintf(
		`UPDATE item SET followed_source = 'tmdb', followed_source_id = '3003' WHERE id = %d`, episodeTitle))
	fixture.link(t)
	at := fixture.clock.Now().Add(-time.Hour).Truncate(time.Second)
	fixture.fake.watched("episodes", episodePlayByTMDB(1, at, 3003))
	fixture.ticks(t, 8)
	want := fmt.Sprintf("1 by trakt at %d", at.UnixMilli())
	if got := fixture.watchedHere(t, episodeTitle); got != want {
		t.Errorf("watched at Trakt, the episode following TMDB 3003 is %s here; want %s", got, want)
	}
	fixture.play(t, "started", episodeFile, 0)
	fixture.ticks(t, 2)
	fixture.wantScrobbles(t, "start episode map[tmdb:3003] at 0")
}

// Trakt's history is read again only once Trakt says the person's watching changed, asked within
// the hour (rule 3): a Trakt where nothing changed costs one request an hour.
func TestImport_AnUnchangedTraktIsAskedHourlyAndItsHistoryNotReadAgain(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	fixture.fake.watched("movies", filmPlay(1, fixture.clock.Now().Add(-time.Hour), 101))
	// Linking asked once, before the film was watched; an hour on, Trakt says it changed.
	fixture.ticks(t, 8)
	fixture.clock.Advance(time.Hour)
	fixture.ticks(t, 8)
	if got := fixture.watchedHere(t, film); !strings.HasPrefix(got, "1 by trak") {
		t.Fatalf("watched at Trakt, the film is %s here; want counted 1", got)
	}
	asked, read := len(fixture.fake.requestsTo("/sync/last_activities")), fixture.fake.count()
	fixture.clock.Advance(time.Hour)
	fixture.ticks(t, 8)
	if got := len(fixture.fake.requestsTo("/sync/last_activities")); got != asked+1 {
		t.Errorf("in an hour and 8 s Trakt was asked what changed %d times; want once", got-asked)
	}
	if got := fixture.fake.count(); got != read+1 {
		t.Errorf("with nothing changed, Trakt was sent %d requests; want the one asking", got-read)
	}
	fixture.fake.watched("movies",
		filmPlay(2, fixture.clock.Now(), 101), filmPlay(1, fixture.clock.Now().Add(-2*time.Hour), 101))
	fixture.clock.Advance(time.Hour)
	fixture.ticks(t, 8)
	if got := fixture.watchedHere(t, film); !strings.HasPrefix(got, "2 by trak") {
		t.Errorf("watched again at Trakt, the film is %s here; want counted 2", got)
	}
}

// A title identified after its play was read is watched within the hour, though nothing changed at
// Trakt: the library's mark moved, so the person's next pass reads their whole Trakt again (D746).
func TestImport_ATitleAddedLaterIsWatchedWithinTheHour(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	fixture.fake.watched("movies", filmPlay(1, fixture.clock.Now().Add(-time.Hour), 113))
	// Linking asked once, before the film was watched; an hour on, Trakt says it changed.
	fixture.ticks(t, 8)
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got := fixture.watchedHere(t, filmWithNoIDs); got != "none" {
		t.Fatalf("a film with no id Trakt names is %s; want none", got)
	}
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO item_provider_id (item_id, provider, provider_id) VALUES (13, 'tmdb', '113')`)
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got := fixture.watchedHere(t, filmWithNoIDs); !strings.HasPrefix(got, "1 by trak") {
		t.Errorf("an hour after its id was found, Trakt unchanged, the film is %s; want watched from Trakt", got)
	}
}

// A title marked unwatched here is watched by an entry at Trakt, though the entry is the older: for
// a linked person Trakt is the truth, and no time here is compared with one of Trakt's (D622 §1,
// §10; the owner, 2026-12-06). It is the mark made before linking; one made while linked removes
// the entries at Trakt (TestWrites_AnUnmarkRemovesEveryPlayAtTrakt).
func TestImport_AnEntryAtTraktWatchesATitleMarkedUnwatchedHereSince(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	now := fixture.clock.Now().UnixMilli()
	storetest.ExecRaw(t, fixture.database.Path(), fmt.Sprintf(
		`INSERT INTO work_watched (user_id, work_id, marked_at_ms) VALUES (%d, %d, %d)`, person, film, now))
	fixture.fake.watched("movies", filmPlay(1, fixture.clock.Now().Add(-time.Hour), 101))
	fixture.ticks(t, 8)
	if got := fixture.watchedHere(t, film); !strings.HasPrefix(got, "1 by trak") {
		t.Errorf("marked unwatched here after its entry at Trakt, the film is %s; want watched by the entry", got)
	}
}

// Unlinking forgets what was read of Trakt; the titles it marked watched here stay watched.
// A refused token ends the link and its read.
func TestImport_UnlinkingForgetsWhatWasReadAndARefusedReadEndsTheLink(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	fixture.fake.watched("movies", filmPlay(1, fixture.clock.Now().Add(-time.Hour), 101))
	fixture.ticks(t, 8)
	const lines = `SELECT line FROM trakt_work WHERE line IS NOT NULL`
	if rows := storetest.QueryRaw(t, fixture.database.Path(), lines); len(rows) != 1 {
		t.Fatalf("after the read, the lines kept = %v; want the film's", rows)
	}
	if _, err := fixture.links.Unlink(t.Context(), person); err != nil {
		t.Fatal(err)
	}
	if rows := storetest.QueryRaw(t, fixture.database.Path(), lines); len(rows) != 0 {
		t.Errorf("after unlinking, the lines kept = %v; want nothing", rows)
	}
	if got := fixture.watchedHere(t, film); !strings.HasPrefix(got, "1 by trak") {
		t.Errorf("after unlinking, the film is %s; want still watched", got)
	}
	fixture.link(t)
	fixture.fake.answer("/sync/last_activities", http.StatusUnauthorized)
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 6)
	if state := fixture.state(t); state.Kind != KindNeedsLinkingAgain {
		t.Errorf("after Trakt refused the token on a read, the link is %+v; want needs linking again", state)
	}
}

// playsHere are the live plays the person holds of a title, each as how it came, its time, its entry at
// Trakt and Trakt's time for it, in the order held.
func (fixture linksFixture) playsHere(t *testing.T, title int64) []string {
	t.Helper()
	return storetest.QueryRaw(t, fixture.database.Path(), fmt.Sprintf(
		`SELECT how || '@' || played_at_ms || '|' || coalesce(trakt_history_id, '-') || '|' ||
		   coalesce(trakt_watched_at_ms, '-') FROM live_work_play WHERE user_id = %d AND work_id = %d ORDER BY id`,
		person, title))
}

// A play read from Trakt is held here once, at Trakt's time for it and referencing its entry: a
// read again adds none, and a later play at Trakt adds only itself (D622 §4, §6, stage 2). While
// the plays made here are not yet sent with their entries, a title holds no more plays from Trakt
// than Trakt's count of it, so one made here and read back is not held twice.
func TestPlays_APlayFromTraktIsHeldOnce(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	first := fixture.clock.Now().Add(-2 * time.Hour).Truncate(time.Second)
	// The episode was played here and sent through the queue: its play references Trakt's entry.
	storetest.ExecRaw(t, fixture.database.Path(), fmt.Sprintf(
		`INSERT INTO work_watched (user_id, work_id, watched_at_ms) VALUES (%d, %d, %d)`,
		person, episodeTitle, first.UnixMilli()),
		fmt.Sprintf(`INSERT INTO work_play (user_id, work_id, played_at_ms, how, trakt_history_id, trakt_watched_at_ms)
			VALUES (%d, %d, %d, 'play', 3, %d)`, person, episodeTitle, first.UnixMilli(), first.UnixMilli()))
	fixture.fake.watched("movies", filmPlay(1, first, 101))
	fixture.fake.watched("episodes", episodePlay(3, first))
	fixture.ticks(t, 8)
	fixture.clock.Advance(time.Hour)
	fixture.ticks(t, 8)
	want := []string{fmt.Sprintf("trakt@%d|1|%d", first.UnixMilli(), first.UnixMilli())}
	if got := fixture.playsHere(t, film); !slices.Equal(got, want) {
		t.Fatalf("watched once at Trakt, the film holds plays %v; want %v", got, want)
	}
	second := fixture.clock.Now().Add(-time.Minute).Truncate(time.Second)
	fixture.fake.watched("movies", filmPlay(2, second, 101), filmPlay(1, first, 101))
	fixture.clock.Advance(time.Hour)
	fixture.ticks(t, 8)
	fixture.clock.Advance(time.Hour)
	fixture.ticks(t, 8)
	want = append(want, fmt.Sprintf("trakt@%d|2|%d", second.UnixMilli(), second.UnixMilli()))
	if got := fixture.playsHere(t, film); !slices.Equal(got, want) {
		t.Errorf("watched again at Trakt and read twice, the film holds plays %v; want %v", got, want)
	}
	if got := fixture.playsHere(t, episodeTitle); len(got) != 1 || !strings.HasPrefix(got[0], "play@") {
		t.Errorf("played here and read back from Trakt, the episode holds plays %v; want the one by playing", got)
	}
}
