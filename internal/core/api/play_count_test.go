// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// playCountOf is how many times GET /items/11 says its person watched film 11, 0 where it says none.
func (harness testHarness) playCountOf(t *testing.T, token string) int64 {
	t.Helper()
	var title struct {
		PlayCount int64 `json:"playCount"`
	}
	harness.readJSON(t, "/items/11", token, &title)
	return title.PlayCount
}

// Each playback that reaches the watched point counts one watch, once however many of its reports
// pass it; a mark by hand of a title not watched counts one, of one already watched none; marking
// it unwatched counts none, and Undo puts the count back (D610 §4; plans/trakt.md, the play count
// and the audit's finding 5).
func TestPlayCount_EachPlaybackToItsFinishCountsOnceAndAMarkByHandOnlyWhenNotWatched(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	// Film 2 is 1,200 s long: past 90% is its finish.
	first := harness.play(t, user, chrome(2))
	harness.report(t, user, first, reportBody(1, 1_150_000, 0))
	harness.clock.Advance(10 * time.Second)
	harness.report(t, user, first, reportBody(2, 1_160_000, 0))
	if got := harness.playCountOf(t, user); got != 1 {
		t.Errorf("one playback, two reports past its finish: counted %d; want 1", got)
	}
	harness.clock.Advance(time.Hour)
	harness.report(t, user, harness.play(t, user, chrome(2)), reportBody(1, 1_150_000, 0))
	if got := harness.playCountOf(t, user); got != 2 {
		t.Errorf("a second playback to its finish: counted %d; want 2", got)
	}
	harness.clock.Advance(time.Second)
	harness.mark(t, http.MethodPut, "/items/11/watched", user)
	if got := harness.playCountOf(t, user); got != 2 {
		t.Errorf("marked watched by hand when watched: counted %d; want 2, unchanged", got)
	}
	harness.clock.Advance(time.Second)
	unmarked := harness.mark(t, http.MethodDelete, "/items/11/watched", user)
	if got := harness.playCountOf(t, user); got != 0 {
		t.Errorf("marked unwatched: counted %d; want 0", got)
	}
	byPlaying := storetest.QueryRaw(t, harness.databasePath,
		`SELECT count(*) FROM work_play WHERE work_id = 11 AND how = 'play'`)
	if len(unmarked) != 1 || len(unmarked[0].PlayIDs) != 2 || byPlaying[0] != "2" {
		t.Errorf("marked unwatched: previous %+v, %v plays by playing; want film 11 holding 2, both by playing",
			unmarked, byPlaying)
	}
	harness.clock.Advance(time.Second)
	harness.mark(t, http.MethodPut, "/items/11/watched", user)
	if got := harness.playCountOf(t, user); got != 1 {
		t.Errorf("marked watched by hand when not watched: counted %d; want 1", got)
	}
	harness.undo(t, user, unmarked)
	if got := harness.playCountOf(t, user); got != 2 {
		t.Errorf("the unmark undone: counted %d; want 2 again", got)
	}
}

// A title shows whether a change to its person's watching still waits to be sent to their Trakt
// (D622 section 8): a removal waiting says so as an add does, and nothing waiting says nothing.
func TestPlayCount_ATitleSaysAWriteToTraktWaits(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	isWaiting := func() bool {
		t.Helper()
		var title struct {
			IsTraktWaiting bool `json:"isTraktWaiting"`
		}
		harness.readJSON(t, "/items/11", user, &title)
		return title.IsTraktWaiting
	}
	if isWaiting() {
		t.Errorf("with nothing queued, film 11 says a write to Trakt waits; want not")
	}
	storetest.ExecRaw(t, harness.databasePath,
		`INSERT INTO trakt_write (user_id, work_id, action, made_at_ms, via) VALUES (1, 11, 'remove', 1, 'history')`)
	if !isWaiting() {
		t.Errorf("with its removal queued, film 11 says no write to Trakt waits; want one")
	}
}
