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

// newImportFixture is a linked person and the scrobble tests' titles, the episode findable by its
// own TVDB id as a matched title is.
func newImportFixture(t *testing.T) linksFixture {
	t.Helper()
	fixture := newScrobbleFixture(t)
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO item_provider_id (item_id, provider, provider_id) VALUES (11, 'tvdb', '2002')`)
	return fixture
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
	return map[string]any{
		"id": historyID, "watched_at": watchedAt.UTC().Format(time.RFC3339), "action": "scrobble", "type": "episode",
		"episode": map[string]any{"ids": map[string]any{"trakt": historyID + 2000, "tvdb": int64(2002), "tmdb": nil}},
	}
}

// watchedHere is how many live plays a watched title holds, how its latest came and when (D622 §6),
// "none" where it is not watched.
func (fixture linksFixture) watchedHere(t *testing.T, title int64) string {
	t.Helper()
	rows := storetest.QueryRaw(t, fixture.database.Path(), fmt.Sprintf(
		`SELECT count(play.id) || ' by ' || coalesce((SELECT latest.how FROM live_work_play AS latest
		    WHERE latest.user_id = work_watched.user_id AND latest.work_id = work_watched.work_id
		    ORDER BY latest.played_at DESC, latest.id DESC LIMIT 1), '-') || ' at ' ||
		    coalesce(max(play.played_at), '-')
		  FROM work_watched
		  LEFT JOIN live_work_play AS play
		    ON play.user_id = work_watched.user_id AND play.work_id = work_watched.work_id
		  WHERE work_watched.user_id = %d AND work_watched.work_id = %d AND work_watched.watched_at IS NOT NULL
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

// A title added to the library after its play was read is watched once the person's watching at
// Trakt next changes: its line was never kept, so it is read then (D622 §7).
func TestImport_ATitleAddedLaterIsMatchedWithoutAskingTrakt(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	fixture.fake.watched("movies", filmPlay(1, fixture.clock.Now().Add(-time.Hour), 104))
	fixture.ticks(t, 8)
	if got := fixture.watchedHere(t, 14); got != "none" {
		t.Fatalf("a film with no id Trakt names is %s; want none", got)
	}
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO item_provider_id (item_id, provider, provider_id) VALUES (14, 'tmdb', '104')`)
	fixture.fake.watched("movies", filmPlay(2, fixture.clock.Now(), 101),
		filmPlay(1, fixture.clock.Now().Add(-time.Hour), 104))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got := fixture.watchedHere(t, 14); !strings.HasPrefix(got, "1 by trak") {
		t.Errorf("after its id was found and Trakt changed, the film is %s; want watched from Trakt", got)
	}
}

// A title marked unwatched here stays unwatched against the plays at Trakt before the mark, and a
// play at Trakt after it watches it again (plans/trakt.md, What a person meets 4).
func TestImport_AnUnmarkHereBeatsOlderPlaysAtTrakt(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	now := fixture.clock.Now().UnixMilli()
	storetest.ExecRaw(t, fixture.database.Path(), fmt.Sprintf(
		`INSERT INTO work_watched (user_id, work_id, marked_at) VALUES (%d, %d, %d)`, person, film, now))
	fixture.fake.watched("movies", filmPlay(1, fixture.clock.Now().Add(-time.Hour), 101))
	fixture.ticks(t, 8)
	if got := fixture.watchedHere(t, film); got != "none" {
		t.Fatalf("marked unwatched here after its play at Trakt, the film is %s; want none", got)
	}
	fixture.fake.watched("movies",
		filmPlay(2, fixture.clock.Now(), 101), filmPlay(1, fixture.clock.Now().Add(-time.Hour), 101))
	fixture.clock.Advance(time.Hour)
	fixture.ticks(t, 8)
	if got := fixture.watchedHere(t, film); !strings.HasPrefix(got, "1 by trak") {
		t.Errorf("watched at Trakt after it was marked unwatched here, the film is %s; want counted 1", got)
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
		`SELECT how || '@' || played_at || '|' || coalesce(trakt_history_id, '-') || '|' ||
		   coalesce(trakt_watched_at, '-') FROM live_work_play WHERE user_id = %d AND work_id = %d ORDER BY id`,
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
		`INSERT INTO work_watched (user_id, work_id, watched_at) VALUES (%d, %d, %d)`,
		person, episodeTitle, first.UnixMilli()),
		fmt.Sprintf(`INSERT INTO work_play (user_id, work_id, played_at, how, trakt_history_id, trakt_watched_at)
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
