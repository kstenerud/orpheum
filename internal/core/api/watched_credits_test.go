// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"fmt"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// film11Standing is film 11 (file 2, 1,200 s) as its person sees it everywhere a file's finish
// counts: "watched home=<Continue Watching> play=<resume> page=<its page's resume> list=<its list's
// percent> folder=<its folder's resume>".
func (harness testHarness) film11Standing(t *testing.T, token string) string {
	t.Helper()
	var page struct {
		Versions []struct {
			Files []struct {
				ResumePositionMs int64 `json:"resumePositionMs"`
			} `json:"files"`
		} `json:"versions"`
	}
	harness.readJSON(t, "/items/11", token, &page)
	pageResume := int64(-1)
	if len(page.Versions) > 0 && len(page.Versions[0].Files) > 0 {
		pageResume = page.Versions[0].Files[0].ResumePositionMs
	}
	var folder api.FolderOutput
	harness.readJSON(t, "/libraries/1/folders?sort=name", token, &folder.Body)
	folderResume := int64(-1)
	for _, video := range folder.Body.Videos {
		if video.FileID == 2 {
			folderResume = video.ResumePositionMs
		}
	}
	return fmt.Sprintf("%t home=%s play=%d page=%d list=%s folder=%d", harness.isTitleWatched(t, token, 11),
		harness.homeIDs(t, token), harness.play(t, token, chrome(2)).ResumePositionMs, pageResume,
		harness.titlesProgress(t, "/items?kind=film&sort=name&limit=10", token), folderResume)
}

// creditsOfFilm11 gives file 2 the credits segments its detectors found: a chapter's at 300 s, which
// a later one passes over, and the fingerprint's at startMs, the latest, where its credits start. Both
// films are given sort keys, so the films list lists them.
func (harness testHarness) creditsOfFilm11(t *testing.T, startMs int64) {
	t.Helper()
	storetest.ExecRaw(t, harness.databasePath,
		"INSERT INTO sort_key (item_id, locale, listing, collation_key) VALUES (10, 'en', 'movie', X'01'), "+
			"(11, 'en', 'movie', X'02')",
		fmt.Sprintf(
			`INSERT INTO media_segment (file_id, type, start_ms, end_ms, provider, confidence_share) VALUES
		 (2, 'credits', 300000, 360000, 'chapters', 1), (2, 'credits', %d, 1200000, 'fingerprint', 0.9)`, startMs))
}

// Where a film's credits are known, they finish it at their start, the point Up next is offered at,
// though that is short of finishedAfterPercent's 90%: a play reaching it makes it watched, takes it
// off Continue Watching and its list's bar, and plays it next from its start (D615 §1).
func TestWatched_KnownCreditsFinishAFilmAtTheirStartBeforeThePercentage(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	harness.creditsOfFilm11(t, 1_000_000) // 83% of 1,200 s
	harness.report(t, user, harness.play(t, user, chrome(2)), reportBody(1, 990_000, 0))
	harness.clock.Advance(time.Second)
	if got, want := harness.film11Standing(t, user),
		"false home=11:false play=990000 page=990000 list=10:0:0/0 11:82:0/0 folder=990000"; got != want {
		t.Errorf("left 10 s before its credits: %q; want %q, partway", got, want)
	}
	harness.report(t, user, harness.play(t, user, chrome(2)), reportBody(1, 1_000_000, 0))
	harness.clock.Advance(time.Second)
	if got, want := harness.film11Standing(t, user),
		"true home= play=0 page=0 list=10:0:0/0 11:0:0/0 folder=0"; got != want {
		t.Errorf("left at its credits' start, 83%%: %q; want %q, finished", got, want)
	}
}

// Where a film's credits are known and start past finishedAfterPercent, the percentage finishes
// nothing: a play past 90% and short of the credits is partway, and the credits' start finishes it
// (D615 §1: their start decides where they are known). A seek there counts as playing there, as a
// position past the percentage always has: the report's position decides, however it was reached.
func TestWatched_KnownCreditsPastThePercentageFinishAFilmOnlyAtTheirStart(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	harness.creditsOfFilm11(t, 1_170_000) // 97.5% of 1,200 s
	harness.report(t, user, harness.play(t, user, chrome(2)), reportBody(1, 1_150_000, 0))
	harness.clock.Advance(time.Second)
	if got, want := harness.film11Standing(t, user),
		"false home=11:false play=1150000 page=1150000 list=10:0:0/0 11:95:0/0 folder=1150000"; got != want {
		t.Errorf("left at 95.8%%, short of its credits: %q; want %q, partway", got, want)
	}
	seeked := reportBody(1, 1_170_000, 0)
	seeked["events"] = []any{
		map[string]any{"kind": "started", "positionMs": 100_000, "happenedMonoMs": 990_000},
		map[string]any{"kind": "seeked", "positionMs": 1_170_000, "happenedMonoMs": 995_000},
	}
	harness.report(t, user, harness.play(t, user, chrome(2)), seeked)
	harness.clock.Advance(time.Second)
	if got, want := harness.film11Standing(t, user),
		"true home= play=0 page=0 list=10:0:0/0 11:0:0/0 folder=0"; got != want {
		t.Errorf("sought to its credits' start: %q; want %q, finished", got, want)
	}
}

// Credits said to start before half of a film are not believed (D615 §4): a play past them is
// partway, and finishedAfterPercent finishes the film, as where no credits are known.
func TestWatched_CreditsBeforeHalfOfAFilmAreNotBelievedAndThePercentageFinishesIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	harness.creditsOfFilm11(t, 480_000) // 40% of 1,200 s
	harness.report(t, user, harness.play(t, user, chrome(2)), reportBody(1, 500_000, 0))
	harness.clock.Advance(time.Second)
	if got, want := harness.film11Standing(t, user),
		"false home=11:false play=500000 page=500000 list=10:0:0/0 11:41:0/0 folder=500000"; got != want {
		t.Errorf("left past credits said to start at 40%%: %q; want %q, partway", got, want)
	}
	harness.report(t, user, harness.play(t, user, chrome(2)), reportBody(1, 1_100_000, 0))
	harness.clock.Advance(time.Second)
	if got, want := harness.film11Standing(t, user),
		"true home= play=0 page=0 list=10:0:0/0 11:0:0/0 folder=0"; got != want {
		t.Errorf("left at 91.7%%: %q; want %q, finished by the percentage", got, want)
	}
}

// A film watched to 95% before its credits were known stays watched and is not partway once they
// are found to start later, at 97.5%: in a title already watched a position is partway only short
// of both finishes (D641). Continue Watching leaves it out, and the player, its page, its list's bar
// and its folder start it from its start. Watching by playing keeps D615's finish: the same position
// in the film not yet watched is partway (TestWatched_KnownCreditsPastThePercentageFinishAFilmOnlyAtTheirStart).
func TestWatched_AWatchedFilmShortOfCreditsFoundLaterIsNotPartway(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	harness.report(t, user, harness.play(t, user, chrome(2)), reportBody(1, 1_150_000, 0))
	harness.clock.Advance(time.Second)
	harness.creditsOfFilm11(t, 1_170_000) // 97.5% of 1,200 s
	if got, want := harness.film11Standing(t, user),
		"true home= play=0 page=0 list=10:0:0/0 11:0:0/0 folder=0"; got != want {
		t.Errorf("watched at 95.8%%, its credits then found at 97.5%%: %q; want %q, watched and not partway", got, want)
	}
}
