// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// The pull (D622 §5, §7), against the fake Trakt: what a person changes at their own Trakt comes
// here, read in two steps and only where it changed.

// watchedReads is how many times the watched list was read.
func (fixture linksFixture) watchedReads() int {
	return len(fixture.fake.requestsTo("/sync/watched/movies")) + len(fixture.fake.requestsTo("/sync/watched/shows"))
}

// retiredHere is the person's retired plays of title, each by its entry at Trakt and why it went.
func (fixture linksFixture) retiredHere(t *testing.T, title int64) []string {
	t.Helper()
	return storetest.QueryRaw(t, fixture.database.Path(), fmt.Sprintf(
		`SELECT coalesce(trakt_history_id, '-') || ' ' || removed_why FROM work_play
		  WHERE user_id = %d AND work_id = %d AND removed_at_ms IS NOT NULL ORDER BY id`, person, title))
}

// A person whose last activities at Trakt are unchanged costs one request an hour, the watched list
// not read (D622 §7).
func TestPull_NothingIsReadWhenLastActivitiesIsUnchanged(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	fixture.fake.watched("movies", filmPlay(1, fixture.clock.Now().Add(-time.Hour), 101))
	fixture.ticks(t, 8)
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	lists, sent := fixture.watchedReads(), fixture.fake.count()
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got := fixture.fake.count() - sent; got != 1 {
		t.Errorf("with nothing changed at Trakt, an hour sent %d requests; want the one asking", got)
	}
	if got := fixture.watchedReads() - lists; got != 0 {
		t.Errorf("with nothing changed at Trakt, the watched list was read %d times; want none", got)
	}
}

// Once the watched list says a title changed, that title's entries alone are read; one unchanged
// is not read again (D622 §7).
func TestPull_OnlyChangedTitlesEntriesAreRead(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	day := fixture.clock.Now().Add(-24 * time.Hour).Truncate(time.Second)
	fixture.fake.watched("movies", filmPlay(1, day, 101), filmPlay(2, day, 105))
	fixture.ticks(t, 8)
	fixture.fake.watched("movies", filmPlay(3, fixture.clock.Now().Truncate(time.Second), 101),
		filmPlay(1, day, 101), filmPlay(2, day, 105))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got := len(fixture.fake.requestsTo("/sync/history/movies/1101")); got != 2 {
		t.Errorf("the film watched again at Trakt had its entries read %d times; want twice", got)
	}
	if got := len(fixture.fake.requestsTo("/sync/history/movies/1105")); got != 1 {
		t.Errorf("the film unchanged at Trakt had its entries read %d times; want once, the first pass", got)
	}
	if got := fixture.playsHere(t, film); len(got) != 2 {
		t.Errorf("watched twice at Trakt, the film holds plays %v; want two", got)
	}
}

// An entry added at Trakt that no play here references becomes a play, at Trakt's time and
// referencing it, and watches its title (D622 §5).
func TestPull_AnEntryAddedElsewhereBecomesAPlay(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	at := fixture.clock.Now().Add(-time.Hour).Truncate(time.Second)
	fixture.fake.watched("movies", filmPlay(7, at, 101))
	fixture.ticks(t, 8)
	want := []string{fmt.Sprintf("trakt@%d|7|%d", at.UnixMilli(), at.UnixMilli())}
	if got := fixture.playsHere(t, film); !slices.Equal(got, want) {
		t.Errorf("added at Trakt, the film holds plays %v; want %v", got, want)
	}
	if got := fixture.watchedHere(t, film); !strings.HasPrefix(got, "1 by trakt") {
		t.Errorf("added at Trakt, the film is %s; want watched", got)
	}
}

// A play whose entry was removed at Trakt is retired as gone; the title's other plays stay, and a
// title left with none is no longer watched (D622 §5, §6).
func TestPull_AnEntryGoneRetiresItsPlay(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	day := fixture.clock.Now().Add(-24 * time.Hour).Truncate(time.Second)
	fixture.fake.watched("movies", filmPlay(2, day.Add(time.Hour), 101), filmPlay(1, day, 101))
	fixture.ticks(t, 8)
	fixture.fake.watched("movies", filmPlay(2, day.Add(time.Hour), 101))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got, want := fixture.retiredHere(t, film), []string{"1 gone"}; !slices.Equal(got, want) {
		t.Errorf("with its first entry removed at Trakt, the film's retired plays are %v; want %v", got, want)
	}
	if got := fixture.playsHere(t, film); len(got) != 1 || !strings.Contains(got[0], "|2|") {
		t.Errorf("the film's live plays are %v; want the one referencing entry 2", got)
	}
	fixture.fake.watched("movies", filmPlay(3, day, 105))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got := fixture.watchedHere(t, film); got != "none" {
		t.Errorf("with every entry removed at Trakt, the film is %s; want none", got)
	}
}

// A title gone from the watched list has the plays referencing its entries retired, and the plays
// here referencing none kept (D622 §5; stage 4's brief).
func TestPull_ATitleGoneFromTraktRetiresItsReferencedPlaysAlone(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	day := fixture.clock.Now().Add(-24 * time.Hour).Truncate(time.Second)
	fixture.fake.watched("movies", filmPlay(1, day, 101))
	fixture.ticks(t, 8)
	storetest.ExecRaw(t, fixture.database.Path(), fmt.Sprintf(
		`INSERT INTO work_play (user_id, work_id, played_at_ms, how) VALUES (%d, %d, %d, 'play')`,
		person, film, day.Add(time.Hour).UnixMilli()))
	fixture.fake.watched("movies")
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got, want := fixture.retiredHere(t, film), []string{"1 gone"}; !slices.Equal(got, want) {
		t.Errorf("gone from Trakt, the film's retired plays are %v; want %v", got, want)
	}
	if got := fixture.playsHere(t, film); len(got) != 1 || !strings.HasPrefix(got[0], "play@") {
		t.Errorf("gone from Trakt, the film's live plays are %v; want the one made here, referencing none", got)
	}
}

// A play whose write waits to be sent is left alone by a pass that finds its entry gone: once sent,
// Trakt holds it (D622 §5).
func TestPull_APlayWaitingToBeSentIsLeftAlone(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	day := fixture.clock.Now().Add(-24 * time.Hour).Truncate(time.Second)
	storetest.ExecRaw(t, fixture.database.Path(), fmt.Sprintf(
		`INSERT INTO work_play (id, user_id, work_id, played_at_ms, how, trakt_history_id, trakt_watched_at_ms)
		 VALUES (50, %d, %d, %d, 'play', 9, %d)`, person, film, day.UnixMilli(), day.UnixMilli()),
		fmt.Sprintf(`INSERT INTO trakt_write (user_id, work_id, action, play_id, made_at_ms, via)
			VALUES (%d, %d, 'add', 50, %d, 'history')`, person, film, day.UnixMilli()))
	pass := &pullPass{userID: person, titles: []pullTitle{
		{traktID: 1101, line: "0|", held: []int64{film}, isRead: true},
	}}
	err := fixture.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		_, keepErr := fixture.links.keepPass(t.Context(), queries, person, pass, fixture.clock.Now().UnixMilli())
		return keepErr
	})
	if err != nil {
		t.Fatal(err)
	}
	if got := fixture.retiredHere(t, film); len(got) != 0 {
		t.Errorf("with its write waiting, the play was retired: %v; want it left alone", got)
	}
}

// A show the watched list gives without its seasons, as the pass asks for it, is read: its
// episodes' entries become plays (D622 §7, D748 section 3).
func TestPull_AShowWithoutSeasonsIsRead(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	at := fixture.clock.Now().Add(-time.Hour).Truncate(time.Second)
	fixture.fake.watched("episodes", episodePlay(4, at))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got := len(fixture.fake.requestsTo(fmt.Sprintf("/sync/history/shows/%d", fakeShow))); got != 1 {
		t.Errorf("the show without seasons had its entries read %d times; want once", got)
	}
	if got := fixture.watchedHere(t, episodeTitle); !strings.HasPrefix(got, "1 by trakt") {
		t.Errorf("watched at Trakt in a show without seasons, the episode is %s; want watched", got)
	}
}

// A show kept by a pass of an older matcher, none of its episodes matched, is read again once the
// matcher's version is raised, though nothing changed at Trakt: its episode is watched within the
// hour, with no one acting (D746).
func TestPull_ARaisedMatcherVersionReadsAShowKeptUnmatchedAgain(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	playedAt := fixture.clock.Now().Add(-time.Hour).Truncate(time.Second)
	fixture.fake.watched("episodes", episodePlay(4, playedAt))
	fixture.ticks(t, 8)
	// As the older matcher left it: the show's line kept, its episode matched to nothing.
	storetest.ExecRaw(t, fixture.database.Path(),
		fmt.Sprintf(`DELETE FROM work_play WHERE work_id = %d`, episodeTitle),
		fmt.Sprintf(`DELETE FROM work_watched WHERE work_id = %d`, episodeTitle),
		fmt.Sprintf(`DELETE FROM trakt_work WHERE work_id = %d`, episodeTitle),
		fmt.Sprintf(`UPDATE trakt_link SET read_mark = '%d' || substr(read_mark, instr(read_mark, '|'))`,
			matcherVersion-1))
	if rows := storetest.QueryRaw(t, fixture.database.Path(), `SELECT trakt_show_id FROM trakt_show`); len(rows) != 1 {
		t.Fatalf("the shows' lines kept = %v; want the show's", rows)
	}
	reads := len(fixture.fake.requestsTo(fmt.Sprintf("/sync/history/shows/%d", fakeShow)))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got := len(fixture.fake.requestsTo(fmt.Sprintf("/sync/history/shows/%d", fakeShow))) - reads; got != 1 {
		t.Errorf("after the matcher's version was raised, the show's entries were read %d times; want once", got)
	}
	want := fmt.Sprintf("1 by trakt at %d", playedAt.UnixMilli())
	if got := fixture.watchedHere(t, episodeTitle); got != want {
		t.Errorf("after the matcher's version was raised, the episode is %s; want %s", got, want)
	}
}

// A show of a person's Trakt that matches no series here is never read, however often its line
// moves: its entries could match no episode here (D748 section 1).
func TestPull_AShowMatchingNoSeriesHereIsNeverRead(t *testing.T) {
	t.Parallel()
	fixture := newLinksFixture(t)
	fixture.seedTitles(t)
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO item_provider_id (item_id, provider, provider_id) VALUES (11, 'tvdb', '2002')`)
	fixture.link(t)
	at := fixture.clock.Now().Add(-time.Hour).Truncate(time.Second)
	fixture.fake.watched("episodes", episodePlay(1, at))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	fixture.fake.watched("episodes", episodePlay(1, at), episodePlay(2, at.Add(time.Minute)))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got := len(fixture.fake.requestsTo("/sync/watched/shows")); got < 2 {
		t.Fatalf("the watched list was read %d times; want at least twice", got)
	}
	if got := len(fixture.fake.requestsTo(fmt.Sprintf("/sync/history/shows/%d", fakeShow))); got != 0 {
		t.Errorf("a show matching no series here had its entries read %d times; want never", got)
	}
}

// A film added to the library, Trakt unchanged, has its entries read at the next pass, and no
// other title's are read again: the library's mark moving reads the watched list, and the entries
// of the titles whose matches grew (D748 section 2).
func TestPull_ATitleAddedToTheLibraryReadsItsEntriesAlone(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	at := fixture.clock.Now().Add(-time.Hour).Truncate(time.Second)
	fixture.fake.watched("movies", filmPlay(1, at, 101), filmPlay(2, at, 113))
	fixture.fake.watched("episodes", episodePlay(3, at))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	reads := func(path string) int { return len(fixture.fake.requestsTo(path)) }
	showPath := fmt.Sprintf("/sync/history/shows/%d", fakeShow)
	filmReads, showReads := reads("/sync/history/movies/1101"), reads(showPath)
	if filmReads != 1 || showReads != 1 || reads("/sync/history/movies/1113") != 0 {
		t.Fatalf("the first pass read film 101 %d times, the show %d and film 113 %d; want 1, 1 and 0",
			filmReads, showReads, reads("/sync/history/movies/1113"))
	}
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO item_provider_id (item_id, provider, provider_id) VALUES (13, 'tmdb', '113')`)
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got := reads("/sync/history/movies/1113"); got != 1 {
		t.Errorf("the film added had its entries read %d times; want once", got)
	}
	if got := reads("/sync/history/movies/1101") - filmReads; got != 0 {
		t.Errorf("a film the change left alone had its entries read again %d times; want never", got)
	}
	if got := reads(showPath) - showReads; got != 0 {
		t.Errorf("a show the change left alone had its entries read again %d times; want never", got)
	}
}

// A series here gaining an episode, Trakt unchanged, has its show read again at the next pass, and
// the episode is watched by its entry (D748 section 2).
func TestPull_ASeriesGainingAnEpisodeReadsItsShowAgain(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	playedAt := fixture.clock.Now().Add(-time.Hour).Truncate(time.Second)
	fixture.fake.watched("episodes", episodePlay(1, playedAt), episodePlayByTVDB(2, playedAt, 2003))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	showPath := fmt.Sprintf("/sync/history/shows/%d", fakeShow)
	reads := len(fixture.fake.requestsTo(showPath))
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO item
		  (id, kind, filing_library_id, added_at_ms, followed_source, followed_source_id, identification_state)
		  VALUES (16, 'episode', 1, 1, 'tvdb', '2003', 'identified')`,
		`INSERT INTO work (id, kind) VALUES (16, 'episode')`,
		`INSERT INTO version (id, work_id, created_at_ms) VALUES (16, 16, 1)`,
		storetest.Positions("(1, 16, 1, 2, 10002)"))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got := len(fixture.fake.requestsTo(showPath)) - reads; got != 1 {
		t.Errorf("after its series gained an episode, the show's entries were read %d times; want once", got)
	}
	want := fmt.Sprintf("1 by trakt at %d", playedAt.UnixMilli())
	if got := fixture.watchedHere(t, 16); got != want {
		t.Errorf("the episode added is %s; want %s", got, want)
	}
}

// An entry at Trakt swapped for another of the same time is read: its line's plays and last play
// are as they were, and when it last changed moves (D748 section 3).
func TestPull_AnEntrySwappedForAnotherIsRead(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	at := fixture.clock.Now().Add(-time.Hour).Truncate(time.Second)
	fixture.fake.watched("movies", filmPlay(1, at, 101))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	fixture.fake.watched("movies", filmPlay(2, at, 101))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got := len(fixture.fake.requestsTo("/sync/history/movies/1101")); got != 2 {
		t.Errorf("the film's entries were read %d times; want twice, once for each entry", got)
	}
	rows := storetest.QueryRaw(t, fixture.database.Path(), fmt.Sprintf(
		`SELECT trakt_history_id FROM live_work_play WHERE user_id = %d AND work_id = %d`, person, film))
	if len(rows) != 1 || rows[0] != "2" {
		t.Errorf("the film's live plays reference the entries %v; want the second alone", rows)
	}
}

// A pass that fails part-way keeps nothing, its stamps included, and is made again after the
// person's wait: what changed is not lost (D622 §7).
func TestPull_AFailedPassRepeats(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	fixture.ticks(t, 8)
	fixture.fake.answer("/sync/history/movies/1101", http.StatusInternalServerError)
	fixture.fake.watched("movies", filmPlay(1, fixture.clock.Now().Add(-time.Hour), 101))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got := fixture.watchedHere(t, film); got != "none" {
		t.Fatalf("with its entries unread, the film is %s; want none yet", got)
	}
	fixture.fake.answerAgain("/sync/history/movies/1101")
	fixture.clock.Advance(firstBackoff)
	fixture.ticks(t, 8)
	if got := fixture.watchedHere(t, film); !strings.HasPrefix(got, "1 by trakt") {
		t.Errorf("once Trakt answered again, the film is %s; want watched", got)
	}
}

// Opening Home asks the person's Trakt what changed at the next tick, at most once a minute
// (homeAskInterval, D622 settled list).
func TestPull_OpeningHomeAsksAtMostOnceAMinute(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	fixture.ticks(t, 8)
	asks := func() int { return len(fixture.fake.requestsTo("/sync/last_activities")) }
	asked := asks()
	fixture.links.HomeOpened(person)
	fixture.ticks(t, 2)
	if got := asks() - asked; got != 1 {
		t.Fatalf("after Home was opened Trakt was asked %d times; want once", got)
	}
	fixture.links.HomeOpened(person)
	fixture.ticks(t, 2)
	if got := asks() - asked; got != 1 {
		t.Errorf("Home opened again within the minute asked Trakt %d times in all; want once", got)
	}
	fixture.clock.Advance(homeAskInterval)
	fixture.links.HomeOpened(person)
	fixture.ticks(t, 2)
	if got := asks() - asked; got != 2 {
		t.Errorf("Home opened a minute on asked Trakt %d times in all; want twice", got)
	}
}

// With the admin's switch off, nothing is read from anyone's Trakt, Home opened or not (D610).
func TestPull_TheSwitchOffReadsNothing(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	fixture.ticks(t, 8)
	fixture.settings.set(false)
	fixture.fake.watched("movies", filmPlay(1, fixture.clock.Now().Add(-time.Hour), 101))
	sent := fixture.fake.count()
	fixture.links.HomeOpened(person)
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got := fixture.fake.count() - sent; got != 0 {
		t.Errorf("with the switch off Trakt was sent %d requests; want none", got)
	}
	if got := fixture.watchedHere(t, film); got != "none" {
		t.Errorf("with the switch off, the film is %s; want none", got)
	}
}
