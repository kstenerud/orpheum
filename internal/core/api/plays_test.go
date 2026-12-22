// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// playsOf are the live plays the person (user 1) holds of film 11, each as "how" or, with when, as
// "how@played_at", in the order held.
func (harness testHarness) playsOf(t *testing.T, withWhen bool) []string {
	t.Helper()
	columns := "how"
	if withWhen {
		columns = "how || '@' || played_at_ms || '|' || coalesce(trakt_history_id, '-') || '|' || " +
			"coalesce(trakt_watched_at_ms, '-')"
	}
	return storetest.QueryRaw(t, harness.databasePath,
		"SELECT "+columns+" FROM live_work_play WHERE user_id = 1 AND work_id = 11 ORDER BY played_at_ms, id")
}

// playToFinish plays film 2, filed as film 11, past its finish in one playback: 1,200 s long, past
// 90% is its finish.
func (harness testHarness) playToFinish(t *testing.T, token string) {
	t.Helper()
	harness.report(t, token, harness.play(t, token, chrome(2)), reportBody(1, 1_150_000, 0))
}

// Each playback that reaches the watched point holds one play, however many of its reports pass it
// (D622 §6, stage 2).
func TestPlays_EachPlaybackToItsFinishIsOnePlay(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	first := harness.play(t, user, chrome(2))
	harness.report(t, user, first, reportBody(1, 1_150_000, 0))
	harness.clock.Advance(10 * time.Second)
	harness.report(t, user, first, reportBody(2, 1_160_000, 0))
	if got := harness.playsOf(t, false); !slices.Equal(got, []string{"play"}) {
		t.Errorf("one playback crossing its finish twice holds plays %v; want one by playing", got)
	}
	harness.clock.Advance(time.Hour)
	harness.playToFinish(t, user)
	if got := harness.playsOf(t, false); !slices.Equal(got, []string{"play", "play"}) {
		t.Errorf("two playbacks to their finish hold plays %v; want two by playing", got)
	}
}

// A mark watched by hand adds a play, at the mark, only to a title that holds none; marking a
// watched title watched again adds none (D622 §6, stage 2).
func TestPlays_AMarkByHandAddsAPlayOnlyToAnUnwatchedTitle(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	harness.mark(t, http.MethodPut, "/items/11/watched", user)
	want := []string{fmt.Sprintf("hand@%d|-|-", harness.clock.Now().UnixMilli())}
	if got := harness.playsOf(t, true); !slices.Equal(got, want) {
		t.Errorf("marked watched by hand, the film holds plays %v; want %v", got, want)
	}
	harness.clock.Advance(time.Minute)
	harness.mark(t, http.MethodPut, "/items/11/watched", user)
	if got := harness.playsOf(t, true); !slices.Equal(got, want) {
		t.Errorf("marked watched again, the film holds plays %v; want %v, unchanged", got, want)
	}
	harness.clock.Advance(time.Minute)
	harness.mark(t, http.MethodDelete, "/items/11/watched", user)
	harness.clock.Advance(time.Minute)
	harness.playToFinish(t, user)
	harness.clock.Advance(time.Minute)
	harness.mark(t, http.MethodPut, "/items/11/watched", user)
	if got := harness.playsOf(t, false); !slices.Equal(got, []string{"play"}) {
		t.Errorf("played to its finish, then marked watched, the film holds plays %v; want the one by playing", got)
	}
}

// A mark unwatched removes every play the person holds of the title, however it came (D622 §3).
func TestPlays_AMarkUnwatchedRemovesEveryPlay(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	harness.playToFinish(t, user)
	harness.clock.Advance(time.Hour)
	harness.playToFinish(t, user)
	storetest.ExecRaw(t, harness.databasePath, `INSERT INTO work_play
		(user_id, work_id, played_at_ms, how, trakt_history_id, trakt_watched_at_ms) VALUES (1, 11, 5, 'trakt', 77, 6)`)
	if got := harness.playsOf(t, false); len(got) != 3 {
		t.Fatalf("before the mark, the film holds plays %v; want three", got)
	}
	harness.clock.Advance(time.Minute)
	harness.mark(t, http.MethodDelete, "/items/11/watched", user)
	if got := harness.playsOf(t, false); len(got) != 0 {
		t.Errorf("marked unwatched, the film holds plays %v; want none", got)
	}
}

// The Undo of a mark unwatched puts back the plays it removed, with their times, how they came and
// their entries at Trakt; the Undo of a mark watched removes the play it added (D622, settled while
// planning the build: Undo).
func TestPlays_UndoPutsThePlaysBack(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	harness.playToFinish(t, user)
	harness.clock.Advance(time.Hour)
	harness.playToFinish(t, user)
	storetest.ExecRaw(t, harness.databasePath, `INSERT INTO work_play
		(user_id, work_id, played_at_ms, how, trakt_history_id, trakt_watched_at_ms) VALUES (1, 11, 5, 'trakt', 77, 6)`)
	held := harness.playsOf(t, true)
	harness.clock.Advance(time.Minute)
	unmarked := harness.mark(t, http.MethodDelete, "/items/11/watched", user)
	harness.undo(t, user, unmarked)
	if got := harness.playsOf(t, true); !slices.Equal(got, held) {
		t.Errorf("the unwatch undone, the film holds plays %v; want %v back", got, held)
	}
	harness.clock.Advance(time.Minute)
	harness.mark(t, http.MethodDelete, "/items/11/watched", user)
	harness.clock.Advance(time.Minute)
	marked := harness.mark(t, http.MethodPut, "/items/11/watched", user)
	harness.undo(t, user, marked)
	if got := harness.playsOf(t, false); len(got) != 0 {
		t.Errorf("a mark watched undone, the film holds plays %v; want none, as before it", got)
	}
}

// The count a title shows is the number of plays the person holds of it (D622 §6), not a count kept
// apart from them.
func TestPlays_TheCountShownIsThePlaysHeld(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	harness.mark(t, http.MethodPut, "/items/11/watched", user)
	storetest.ExecRaw(t, harness.databasePath,
		`INSERT INTO work_play (user_id, work_id, played_at_ms, how) VALUES (1, 11, 5, 'carried'), (1, 11, 6,
			'carried')`)
	if got := harness.playCountOf(t, user); got != 3 {
		t.Errorf("holding three plays, the film shows counted %d; want 3", got)
	}
}

// One request marking a season watched gives each of its episodes a play by hand, and, the person
// linked to Trakt, queues each one's add (D622 §6, §8): the season's mark is its episodes' marks.
func TestPlays_ASeasonMarkGivesEachEpisodeAPlay(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveDVDOrder(t)
	storetest.ExecRaw(t, harness.databasePath, `INSERT INTO item_provider_id (item_id, provider, provider_id)
		SELECT id, 'tvdb', '90' || id FROM work WHERE kind = 'episode'`)
	harness.linkTrakt(t, user)
	previous := harness.mark(t, http.MethodPut, "/items/20/groups/1/watched", user)
	if len(previous) != 3 {
		t.Fatalf("season 1 marked: previous %+v; want its three episodes", previous)
	}
	var want []string
	for _, episode := range previous {
		want = append(want, fmt.Sprintf("%d hand", episode.ItemID))
	}
	slices.Sort(want)
	plays := storetest.QueryRaw(t, harness.databasePath,
		"SELECT work_id || ' ' || how FROM live_work_play WHERE user_id = 1 ORDER BY work_id")
	if !slices.Equal(plays, want) {
		t.Errorf("season 1 marked: the plays held are %v; want %v", plays, want)
	}
	queued := storetest.QueryRaw(t, harness.databasePath, `SELECT trakt_write.work_id || ' ' || work_play.how
		FROM trakt_write CROSS JOIN work_play ON work_play.id = trakt_write.play_id
		WHERE trakt_write.user_id = 1 AND trakt_write.action = 'add' ORDER BY trakt_write.work_id`)
	if !slices.Equal(queued, want) {
		t.Errorf("season 1 marked while linked: the adds queued are %v; want one for each episode's play %v",
			queued, want)
	}
}
