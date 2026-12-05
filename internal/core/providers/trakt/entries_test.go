// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/platform/bounded"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

var (
	filmA   = Title{TMDB: 101}
	filmB   = Title{TMDB: 102}
	episode = Title{IsEpisode: true, TVDB: 201}
)

func fakeAccess() secrets.Value {
	return secrets.NewValue(fakeAccessToken)
}

// A stop Trakt takes answers the history entry it made (D622 §4); a start answers none, and a stop
// answered by a page that is not Trakt's JSON is Trakt not answering.
func TestClient_AStopAnswersItsHistoryID(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	client := fake.client(t)
	started, err := client.Scrobble(t.Context(), fakeAccess(), ScrobbleStart, filmA, 10)
	if err != nil || started != (Scrobbled{}) {
		t.Errorf("a start = %+v, %v; want nothing answered", started, err)
	}
	stopped, err := client.Scrobble(t.Context(), fakeAccess(), ScrobbleStop, filmA, 95)
	if err != nil {
		t.Fatal(err)
	}
	entries := fake.entries()
	if len(entries) != 1 || stopped.HistoryID != entries[0].id || stopped.Held {
		t.Errorf("a stop = %+v; want the id of Trakt's one entry %+v", stopped, entries)
	}
	fake.answerWith("/scrobble/stop", http.StatusCreated, "<html>a proxy's page</html>", nil)
	if _, err := client.Scrobble(t.Context(), fakeAccess(), ScrobbleStop, filmB, 95); !errors.Is(err, errGarbled) {
		t.Errorf("a stop answered by a page = %v; want it not Trakt's answer", err)
	}
}

// A stop inside the title's length of its last watch is held (409): no failure, no id, and the
// held entry's time and when a stop is taken again.
func TestClient_AHeldStopNamesTheEntry(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	now := clocktest.NewFake(time.Date(2026, 12, 5, 20, 0, 0, 0, time.UTC))
	fake.useClock(now)
	client := fake.client(t)
	first, err := client.Scrobble(t.Context(), fakeAccess(), ScrobbleStop, filmA, 95)
	if err != nil {
		t.Fatal(err)
	}
	watchedAt := fake.entries()[0].watchedAt
	now.Advance(30 * time.Minute)
	held, err := client.Scrobble(t.Context(), fakeAccess(), ScrobbleStop, filmA, 95)
	if err != nil {
		t.Fatal(err)
	}
	want := Scrobbled{Held: true, WatchedAt: watchedAt, ExpiresAt: watchedAt.Add(fakeFilmRuntime)}
	if !held.Held || held.HistoryID != 0 || !held.WatchedAt.Equal(want.WatchedAt) ||
		!held.ExpiresAt.Equal(want.ExpiresAt) {
		t.Errorf("a stop held = %+v; want %+v (the first's id was %d)", held, want, first.HistoryID)
	}
}

// An add answers how many entries Trakt made and how many it changed instead, which an account of
// one play a title does to a second add (D622 §5, superseded), and the titles it found none of.
func TestClient_AnAddSaysWhetherItReplaced(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	fake.knowsNoTMDB(999)
	client := fake.client(t)
	day := time.Date(2026, 11, 1, 20, 0, 0, 0, time.UTC)
	added, err := client.AddToHistory(t.Context(), fakeAccess(), []HistoryAdd{
		{Title: filmA, WatchedAt: day}, {Title: episode}, {Title: Title{TMDB: 999}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if added.Added != 2 || added.Updated != 0 || !slices.Equal(added.NotFound, []Title{{TMDB: 999}}) {
		t.Errorf("a first add = %+v; want 2 added and the unknown film not found", added)
	}
	var sent struct {
		Movies   []map[string]any `json:"movies"`
		Episodes []map[string]any `json:"episodes"`
	}
	raw := fake.requestsTo("/sync/history")[0].Raw
	if err = json.Unmarshal(raw, &sent); err != nil {
		t.Fatal(err)
	}
	if len(sent.Movies) != 2 || sent.Movies[0]["watched_at"] != "2026-11-01T20:00:00.000Z" ||
		len(sent.Episodes) != 1 || sent.Episodes[0]["watched_at"] != nil {
		t.Errorf("the add sent %s; want the films with the given time, the episode with none", raw)
	}
	replaced, err := client.AddToHistory(t.Context(), fakeAccess(), []HistoryAdd{{Title: filmA}})
	if err != nil || replaced.Added != 0 || replaced.Updated != 1 {
		t.Errorf("a second add of a film = %+v, %v; want 1 updated, as Trakt replaces its one play", replaced, err)
	}
}

// A removal takes entries by their history ids and titles whole (D622 §3), and says what it found
// none of.
func TestClient_ARemoveTakesIDsAndTitles(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	fake.holdPlays(fakeSeveralPlays)
	client := fake.client(t)
	if _, err := client.AddToHistory(t.Context(), fakeAccess(), []HistoryAdd{
		{Title: filmA}, {Title: filmA}, {Title: filmB}, {Title: filmB},
	}); err != nil {
		t.Fatal(err)
	}
	entries := fake.entries()
	removed, err := client.RemoveFromHistory(t.Context(), fakeAccess(), []int64{entries[0].id, 42}, []Title{filmB})
	if err != nil {
		t.Fatal(err)
	}
	if removed.Deleted != 3 || !slices.Equal(removed.NotFoundEntries, []int64{42}) || len(removed.NotFound) != 0 {
		t.Errorf("the removal = %+v; want 3 deleted and the id 42 not found", removed)
	}
	if left := fake.entries(); len(left) != 1 || left[0].id != entries[1].id {
		t.Errorf("Trakt holds %+v after the removal; want film A's second entry alone", left)
	}
}

// The watched list reads a line a film and a line a show, a show Trakt gives without its seasons
// as one with none (measured 2026-12-05).
func TestClient_TheWatchedListReadsAShowWithoutSeasons(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	client := fake.client(t)
	if _, err := client.AddToHistory(t.Context(), fakeAccess(), []HistoryAdd{{Title: filmA}}); err != nil {
		t.Fatal(err)
	}
	fake.answerWith("/sync/watched/shows", http.StatusOK, `[
		{"plays": 1, "last_watched_at": "2026-12-05T17:15:00.000Z", "show": {"ids": {"trakt": 7, "tvdb": 70}}},
		{"plays": 2, "last_watched_at": "2026-12-04T10:00:00.000Z", "show": {"ids": {"trakt": 8, "tmdb": 80}},
		 "seasons": [{"number": 2, "episodes": [
			{"number": 3, "plays": 2, "last_watched_at": "2026-12-04T10:00:00.000Z"}]}]}
	]`, nil)
	films, shows, err := client.WatchedList(t.Context(), fakeAccess())
	if err != nil {
		t.Fatal(err)
	}
	if len(films) != 1 || films[0].TMDB != "101" || films[0].TraktID == 0 || films[0].Plays != 1 {
		t.Errorf("the films = %+v; want film 101 once, with Trakt's id", films)
	}
	want := []WatchedShow{
		{TraktID: 7, TVDB: "70", Plays: 1, LastWatchedAt: time.Date(2026, 12, 5, 17, 15, 0, 0, time.UTC)},
		{
			TraktID: 8, TMDB: "80", Plays: 2, LastWatchedAt: time.Date(2026, 12, 4, 10, 0, 0, 0, time.UTC),
			Episodes: []WatchedEpisode{
				{Season: 2, Number: 3, Plays: 2, LastWatchedAt: time.Date(2026, 12, 4, 10, 0, 0, 0, time.UTC)},
			},
		},
	}
	if len(shows) != 2 || shows[0].TraktID != 7 || len(shows[0].Episodes) != 0 || shows[1].TraktID != 8 ||
		!slices.Equal(shows[1].Episodes, want[1].Episodes) {
		t.Errorf("the shows = %+v; want %+v", shows, want)
	}
}

// The watched list, which Trakt gives in no pages, is read past the bound of every other answer,
// and one past its own bound is an error, never a truncated list.
func TestClient_TheWatchedListIsReadWholeOrNotAtAll(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	client := fake.client(t)
	line := `{"plays": 1, "last_watched_at": "2026-12-04T10:00:00.000Z", "show": {"ids": {"trakt": 8}}}`
	long := "[" + strings.Repeat(line+",", maxResponseBytes/len(line)+1) + line + "]"
	fake.answerWith("/sync/watched/shows", http.StatusOK, long, nil)
	_, shows, err := client.WatchedList(t.Context(), fakeAccess())
	if err != nil || len(shows) < maxResponseBytes/len(line) {
		t.Errorf("a list past %d bytes = %d shows, %v; want it read whole", maxResponseBytes, len(shows), err)
	}
	tooLong := `"` + strings.Repeat("x", watchedListMaxBytes) + `"`
	fake.answerWith("/sync/watched/shows", http.StatusOK, tooLong, nil)
	_, _, err = client.WatchedList(t.Context(), fakeAccess())
	if !errors.Is(err, bounded.ErrTooLarge) {
		t.Errorf("a list past its bound = %v; want ErrTooLarge", err)
	}
}

// A title's entries are read a page at a time to the last: a film's, and a show's episodes'.
func TestClient_TitleEntriesReadEveryPage(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	fake.holdPlays(fakeSeveralPlays)
	fake.knows(fakeTitle{trakt: 61, tmdb: 101, runtime: fakeFilmRuntime})
	fake.knows(fakeTitle{isEpisode: true, trakt: 62, tvdb: 201, show: 60, season: 1, number: 1})
	client := fake.client(t)
	adds := []HistoryAdd{{Title: episode}}
	for minute := range 2*historyPageSize + 5 {
		adds = append(adds, HistoryAdd{Title: filmA, WatchedAt: time.Date(2026, 1, 1, 0, minute, 0, 0, time.UTC)})
	}
	if _, err := client.AddToHistory(t.Context(), fakeAccess(), adds); err != nil {
		t.Fatal(err)
	}
	films, err := client.TitleEntries(t.Context(), fakeAccess(), EntriesOfFilm, 61)
	if err != nil {
		t.Fatal(err)
	}
	if len(films) != 2*historyPageSize+5 || films[0].TraktID != 61 || films[0].TMDB != "101" ||
		films[0].HistoryID == 0 || !films[0].WatchedAt.After(films[len(films)-1].WatchedAt) {
		t.Errorf("the film's entries = %d, the first %+v; want all %d, newest first", len(films), films[0],
			2*historyPageSize+5)
	}
	if pages := len(fake.requestsTo("/sync/history/movies/61")); pages != 3 {
		t.Errorf("the film's entries took %d pages; want 3", pages)
	}
	episodes, err := client.TitleEntries(t.Context(), fakeAccess(), EntriesOfShow, 60)
	if err != nil || len(episodes) != 1 || !episodes[0].IsEpisode || episodes[0].TVDB != "201" {
		t.Errorf("the show's entries = %+v, %v; want its one episode's", episodes, err)
	}
}

// The fake, holding one play a title as the real Trakt was measured to: a stop past the held
// window and a second add move the one entry's date and keep its id; a time is kept to the minute;
// last_activities moves on every change, a removal included.
func TestFakeTrakt_OnePlayATitleMovesItsOneEntry(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	client := fake.client(t)
	fake.state.clock.Advance(39*time.Second + 789*time.Millisecond)
	first, err := client.Scrobble(t.Context(), fakeAccess(), ScrobbleStop, filmA, 95)
	if err != nil {
		t.Fatal(err)
	}
	stamps := []string{watchedChanges(t, client)}
	if at := fake.entries()[0].watchedAt; at.Second() != 0 || at.Nanosecond() != 0 {
		t.Errorf("the entry's time = %v; want it cut to the minute", at)
	}
	fake.state.clock.Advance(3 * time.Hour)
	again, err := client.Scrobble(t.Context(), fakeAccess(), ScrobbleStop, filmA, 95)
	if err != nil || again.HistoryID != first.HistoryID {
		t.Errorf("a stop past the window = %+v, %v; want the same entry %d", again, err, first.HistoryID)
	}
	stamps = append(stamps, watchedChanges(t, client))
	if _, err := client.AddToHistory(t.Context(), fakeAccess(), []HistoryAdd{{Title: filmA}}); err != nil {
		t.Fatal(err)
	}
	if entries := fake.entries(); len(entries) != 1 || entries[0].id != first.HistoryID {
		t.Errorf("Trakt holds %+v; want the one entry %d", entries, first.HistoryID)
	}
	if _, err := client.RemoveFromHistory(t.Context(), fakeAccess(), []int64{first.HistoryID}, nil); err != nil {
		t.Fatal(err)
	}
	stamps = append(stamps, watchedChanges(t, client))
	if stamps[0] == stamps[1] || stamps[1] == stamps[2] {
		t.Errorf("last_activities = %q; want it moved by the stop and the removal", stamps)
	}
}

// The fake, holding several plays a title: each add and each stop past the held window is a new
// entry.
func TestFakeTrakt_SeveralPlaysMakeAnEntryEach(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	fake.holdPlays(fakeSeveralPlays)
	client := fake.client(t)
	first, err := client.Scrobble(t.Context(), fakeAccess(), ScrobbleStop, filmA, 95)
	if err != nil {
		t.Fatal(err)
	}
	fake.state.clock.Advance(3 * time.Hour)
	second, err := client.Scrobble(t.Context(), fakeAccess(), ScrobbleStop, filmA, 95)
	if err != nil || second.HistoryID == first.HistoryID || second.HistoryID == 0 {
		t.Errorf("a second stop = %+v, %v; want a new entry", second, err)
	}
	added, err := client.AddToHistory(t.Context(), fakeAccess(), []HistoryAdd{{Title: filmA}})
	if err != nil || added.Added != 1 || added.Updated != 0 {
		t.Errorf("an add = %+v, %v; want 1 added", added, err)
	}
	if entries := fake.entries(); len(entries) != 3 {
		t.Errorf("Trakt holds %d entries; want 3", len(entries))
	}
}

func watchedChanges(t *testing.T, client *Client) string {
	t.Helper()
	stamp, err := client.WatchedChanges(t.Context(), fakeAccess())
	if err != nil {
		t.Fatal(err)
	}
	return stamp
}
