// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"slices"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// The writes to a person's own Trakt (D622 stage 3), each against the fake Trakt in both of the
// ways an account holds a title's plays.

// writeSettings is the admin's switch, as the playback package reads its settings.
type writeSettings struct{ *switchSettings }

func (writeSettings) Int(context.Context, settings.Key) (int64, error) { return 0, nil }

func (writeSettings) Duration(context.Context, settings.Key) (time.Duration, error) { return 0, nil }

// bothModes runs test against an account holding one play a title and one holding every play.
func bothModes(t *testing.T, test func(t *testing.T, fixture linksFixture, service *playback.Service)) {
	t.Helper()
	for name, mode := range map[string]fakeHistoryMode{"one play": fakeOnePlay, "several plays": fakeSeveralPlays} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			fixture := newScrobbleFixture(t)
			fixture.fake.holdPlays(mode)
			fixture.fake.useClock(fixture.clock)
			test(t, fixture, playback.NewService(playback.Parts{
				Database: fixture.database, Settings: writeSettings{fixture.settings}, Clock: fixture.clock,
			}))
		})
	}
}

// references is each of the film's live plays here, oldest first, by the entry at Trakt it references, "-"
// for none.
func (fixture linksFixture) references(t *testing.T) []string {
	t.Helper()
	return storetest.QueryRaw(t, fixture.database.Path(), fmt.Sprintf(
		`SELECT coalesce(trakt_history_id, '-') FROM live_work_play WHERE user_id = %d AND work_id = %d
		 ORDER BY played_at_ms, id`, person, film))
}

// waiting is how many writes wait in the queue to Trakt.
func (fixture linksFixture) waiting(t *testing.T) int {
	t.Helper()
	return len(storetest.QueryRaw(t, fixture.database.Path(), `SELECT id FROM trakt_write`))
}

// entryIDs is the history ids of the fake Trakt's entries, oldest made first.
func entryIDs(entries []fakeEntry) []string {
	ids := make([]string, 0, len(entries))
	for _, entry := range entries {
		ids = append(ids, fmt.Sprint(entry.id))
	}
	slices.Sort(ids)
	return ids
}

// took makes the fake Trakt hold a play of the film by TMDB id tmdb at at, as a send it answered
// nothing to would have.
func (fake *fakeTrakt) took(tmdb int64, at time.Time) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	title, _ := fake.titleOf(false, map[string]any{"ids": map[string]any{"tmdb": float64(tmdb)}})
	fake.record(fakeAccessToken, title, at.UTC().Truncate(time.Minute))
}

// A finished play is sent as a stop, and its play references the entry Trakt's answer named.
func TestWrites_AFinishedPlayReferencesTheEntryTraktAnswered(t *testing.T) {
	t.Parallel()
	bothModes(t, func(t *testing.T, fixture linksFixture, _ *playback.Service) {
		t.Helper()
		fixture.play(t, "completed", filmFile, fileLength*9/10)
		fixture.watchedByPlay(t, film)
		fixture.ticks(t, 3)
		fixture.wantScrobbles(t,
			"pause movie map[imdb:tt0000101 tmdb:101] at 90",
			"stop movie map[imdb:tt0000101 tmdb:101] at 90")
		entries := fixture.fake.entries()
		if got := fixture.references(t); len(entries) != 1 || !slices.Equal(got, entryIDs(entries)) {
			t.Errorf("the play references %v; want the one entry Trakt holds, of %v", got, entries)
		}
		if fixture.waiting(t) != 0 {
			t.Errorf("%d writes wait; want none", fixture.waiting(t))
		}
	})
}

// A play Trakt holds in the entry another play here references supersedes it: the older play goes
// and the newer references the entry; one Trakt holds apart keeps its own (D622 settled list).
func TestWrites_ASupersedeReplacesTheOlderPlay(t *testing.T) {
	t.Parallel()
	bothModes(t, func(t *testing.T, fixture linksFixture, _ *playback.Service) {
		t.Helper()
		fixture.watchedByPlay(t, film)
		fixture.ticks(t, 3)
		fixture.clock.Advance(3 * time.Hour)
		fixture.watchedByPlay(t, film)
		fixture.ticks(t, 3)
		entries := fixture.fake.entries()
		if got := fixture.references(t); !slices.Equal(got, entryIDs(entries)) {
			t.Errorf("the plays here reference %v; want one play for each entry at Trakt, %v", got, entryIDs(entries))
		}
	})
}

// A stop Trakt holds within its window (409) is that play taken, no failure: it is tied to the
// entry Trakt named by its time.
func TestWrites_AHeldStopIsNoFailure(t *testing.T) {
	t.Parallel()
	bothModes(t, func(t *testing.T, fixture linksFixture, _ *playback.Service) {
		t.Helper()
		fixture.watchedByPlay(t, film)
		fixture.ticks(t, 3)
		fixture.clock.Advance(10 * time.Minute)
		fixture.watchedByPlay(t, film)
		fixture.ticks(t, 3)
		entries := fixture.fake.entries()
		if got := fixture.references(t); len(entries) != 1 || !slices.Equal(got, entryIDs(entries)) {
			t.Errorf("after a held stop the plays reference %v; want one, the entry Trakt holds, of %v", got, entries)
		}
		if fixture.waiting(t) != 0 || fixture.logged("traktWriteFailed") != 0 {
			t.Errorf("%d writes wait and %d failures were logged; want none", fixture.waiting(t),
				fixture.logged("traktWriteFailed"))
		}
	})
}

// A stop Trakt held names the entry it held by its time, and the play references that entry, though
// it is not the title's newest: an account holding every play, with an older and a newer entry each
// referenced here (D622 settled list). The newer entry's play stays live, the older's is superseded.
func TestWrites_AHeldStopReferencesTheEntryItNamesNotTheNewest(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.fake.holdPlays(fakeSeveralPlays)
	fixture.fake.useClock(fixture.clock)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 3)
	fixture.clock.Advance(3 * time.Hour)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 3)
	entries := fixture.fake.entries()
	if len(entries) != 2 || !slices.Equal(fixture.references(t), entryIDs(entries)) {
		t.Fatalf("the two plays reference %v; want the two entries Trakt holds, %v", fixture.references(t), entries)
	}
	older := entries[0]
	fixture.fake.answerWith("/scrobble/stop", http.StatusConflict, fmt.Sprintf(`{"watched_at":%q,"expires_at":%q}`,
		older.watchedAt.Format(traktTime), older.watchedAt.Add(fakeFilmRuntime).Format(traktTime)), nil)
	fixture.clock.Advance(3 * time.Hour)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 3)
	want := []string{fmt.Sprint(entries[1].id), fmt.Sprint(older.id)}
	if got := fixture.references(t); !slices.Equal(got, want) {
		t.Errorf("after a stop held at entry %d the live plays reference %v; want %v, the newest play the held entry",
			older.id, got, want)
	}
}

// A mark by hand is sent as a history add at its time here, and read back for its entry.
func TestWrites_AMarkByHandIsSentAndReadBack(t *testing.T) {
	t.Parallel()
	bothModes(t, func(t *testing.T, fixture linksFixture, service *playback.Service) {
		t.Helper()
		if _, err := service.MarkWatched(t.Context(), person, []int64{film}, true); err != nil {
			t.Fatal(err)
		}
		fixture.ticks(t, 4)
		entries := fixture.fake.entries()
		if got := fixture.references(t); len(entries) != 1 || !slices.Equal(got, entryIDs(entries)) {
			t.Errorf("the mark's play references %v; want the entry Trakt holds, of %v", got, entries)
		}
		if adds := len(fixture.fake.requestsTo("/sync/history")); adds != 1 || len(fixture.scrobbles(t)) != 0 {
			t.Errorf("Trakt was sent %d history adds and %v; want one add, no scrobble", adds, fixture.scrobbles(t))
		}
	})
}

// A play's later try, after its stop failed, is a history add carrying Orpheum's time for the play,
// not Trakt's time of the send.
func TestWrites_ALaterTryCarriesOrpheumsTime(t *testing.T) {
	t.Parallel()
	bothModes(t, func(t *testing.T, fixture linksFixture, _ *playback.Service) {
		t.Helper()
		played := fixture.clock.Now()
		fixture.fake.answer("/scrobble/stop", 429)
		fixture.watchedByPlay(t, film)
		fixture.ticks(t, 2)
		fixture.clock.Advance(30 * time.Minute)
		fixture.ticks(t, 3)
		entries := fixture.fake.entries()
		if len(entries) != 1 || !entries[0].watchedAt.Equal(played.UTC().Truncate(time.Minute)) {
			t.Errorf("Trakt holds %v; want the play at its time here, %v", entries, played)
		}
	})
}

// A write whose send had no answer has its title's entries read before it is sent again: an entry
// new since its first try that no play references is its own, and it is not sent twice.
func TestWrites_AnUnknownOutcomeIsReadBeforeResending(t *testing.T) {
	t.Parallel()
	bothModes(t, func(t *testing.T, fixture linksFixture, _ *playback.Service) {
		t.Helper()
		fixture.fake.answer("/scrobble/stop", 429)
		fixture.fake.answer("/sync/history", 429)
		fixture.watchedByPlay(t, film)
		fixture.ticks(t, 4)
		if len(fixture.scrobbles(t)) != 1 {
			t.Fatalf("Trakt was sent %v; want the stop tried", fixture.scrobbles(t))
		}
		storetest.ExecRaw(t, fixture.database.Path(), `UPDATE trakt_write SET is_uncertain = 1`)
		fixture.fake.took(101, fixture.clock.Now())
		tried := len(fixture.fake.requestsTo("/sync/history"))
		fixture.clock.Advance(time.Minute)
		fixture.ticks(t, 3)
		entries := fixture.fake.entries()
		if adds := len(fixture.fake.requestsTo("/sync/history")) - tried; adds != 0 || len(entries) != 1 {
			t.Errorf("Trakt was sent %d history adds and holds %v; want none sent again, the one entry", adds, entries)
		}
		if got := fixture.references(t); !slices.Equal(got, entryIDs(entries)) || fixture.waiting(t) != 0 {
			t.Errorf("the play references %v with %d waiting; want the entry %v, none", got, fixture.waiting(t),
				entryIDs(entries))
		}
	})
}

// A mark unwatched removes every play of the title at Trakt.
func TestWrites_AnUnmarkRemovesEveryPlayAtTrakt(t *testing.T) {
	t.Parallel()
	bothModes(t, func(t *testing.T, fixture linksFixture, service *playback.Service) {
		t.Helper()
		fixture.watchedByPlay(t, film)
		fixture.ticks(t, 3)
		fixture.clock.Advance(3 * time.Hour)
		fixture.watchedByPlay(t, film)
		if _, err := service.MarkWatched(t.Context(), person, []int64{film}, false); err != nil {
			t.Fatal(err)
		}
		fixture.ticks(t, 4)
		if entries := fixture.fake.entries(); len(entries) != 0 || fixture.waiting(t) != 0 {
			t.Errorf("after the unmark Trakt holds %v with %d waiting; want nothing", entries, fixture.waiting(t))
		}
	})
}

// The Undo of a mark watched removes the entry its play holds at Trakt; undone before it was sent,
// its add goes with its play and Trakt is sent nothing.
func TestWrites_UndoOfAMarkRemovesItsEntry(t *testing.T) {
	t.Parallel()
	bothModes(t, func(t *testing.T, fixture linksFixture, service *playback.Service) {
		t.Helper()
		before, err := service.MarkWatched(t.Context(), person, []int64{film}, true)
		if err != nil {
			t.Fatal(err)
		}
		fixture.ticks(t, 4)
		if restoreErr := service.RestoreWatched(t.Context(), person, before); restoreErr != nil {
			t.Fatal(restoreErr)
		}
		fixture.ticks(t, 3)
		if entries := fixture.fake.entries(); len(entries) != 0 {
			t.Errorf("after the Undo Trakt holds %v; want the mark's entry removed", entries)
		}
		before, err = service.MarkWatched(t.Context(), person, []int64{episodeTitle}, true)
		if err != nil {
			t.Fatal(err)
		}
		if restoreErr := service.RestoreWatched(t.Context(), person, before); restoreErr != nil {
			t.Fatal(restoreErr)
		}
		fixture.ticks(t, 3)
		if adds := len(fixture.fake.requestsTo("/sync/history")); adds != 1 || fixture.waiting(t) != 0 {
			t.Errorf("an Undo before the send left %d history adds and %d waiting; want the first mark's alone",
				adds, fixture.waiting(t))
		}
	})
}

// The Undo of a mark watched whose add was tried with no answer leaves a removal of what Trakt
// may have taken: the entry not there before the add's first try that no play here references.
// Lost with the add, Trakt's entry would bring the title back as watched at the next read.
func TestWrites_UndoOfAnUncertainMarkRemovesWhatTraktTook(t *testing.T) {
	t.Parallel()
	bothModes(t, func(t *testing.T, fixture linksFixture, service *playback.Service) {
		t.Helper()
		fixture.fake.answer("/sync/history", 429)
		before, err := service.MarkWatched(t.Context(), person, []int64{film}, true)
		if err != nil {
			t.Fatal(err)
		}
		fixture.ticks(t, 3)
		if tried := len(fixture.fake.requestsTo("/sync/history")); tried == 0 {
			t.Fatal("the mark's add was not tried")
		}
		storetest.ExecRaw(t, fixture.database.Path(), `UPDATE trakt_write SET is_uncertain = 1`)
		fixture.fake.took(101, fixture.clock.Now())
		if restoreErr := service.RestoreWatched(t.Context(), person, before); restoreErr != nil {
			t.Fatal(restoreErr)
		}
		fixture.clock.Advance(time.Minute)
		fixture.ticks(t, 4)
		if entries := fixture.fake.entries(); len(entries) != 0 || fixture.waiting(t) != 0 {
			t.Errorf("after the Undo Trakt holds %v with %d waiting; want the entry it took removed, none",
				entries, fixture.waiting(t))
		}
	})
}

// A title Trakt finds by none of its ids is said once, by its id alone, kept as refused and never
// queued again.
func TestWrites_ARefusedTitleLeavesWithALogLine(t *testing.T) {
	t.Parallel()
	bothModes(t, func(t *testing.T, fixture linksFixture, _ *playback.Service) {
		t.Helper()
		fixture.fake.knowsNoTMDB(104)
		fixture.watchedByPlay(t, 14)
		fixture.ticks(t, 3)
		lines := strings.Count(fixture.log.String(), "logEvent=traktTitleRefused workId=14\n")
		if lines != 1 || fixture.waiting(t) != 0 {
			t.Errorf("logged %d lines and %d writes wait; want one line naming the title alone, none waiting:\n%s",
				lines, fixture.waiting(t), fixture.log.String())
		}
		fixture.watchedByPlay(t, 14)
		if refused := storetest.QueryRaw(t, fixture.database.Path(),
			`SELECT is_refused FROM trakt_work WHERE work_id = 14`); len(refused) != 1 || refused[0] != "1" ||
			fixture.waiting(t) != 0 {
			t.Errorf("kept as refused %v with %d waiting after another play; want refused, none", refused,
				fixture.waiting(t))
		}
	})
}

// What waits in the queue outlasts Trakt not answering and a restart, and is sent after.
func TestWrites_TheQueueOutlivesARestartAndAnOutage(t *testing.T) {
	t.Parallel()
	bothModes(t, func(t *testing.T, fixture linksFixture, _ *playback.Service) {
		t.Helper()
		refused := os.NewSyscallError("connect", syscall.ECONNREFUSED)
		fixture.fake.fail(&net.OpError{Op: "dial", Net: "tcp", Err: refused})
		fixture.watchedByPlay(t, film)
		fixture.ticks(t, 30)
		if fixture.waiting(t) != 1 {
			t.Fatalf("in Trakt's outage %d writes wait; want the play's", fixture.waiting(t))
		}
		fixture.fake.fail(nil)
		restarted := fixture
		restarted.links = NewLinks(fixture.fake.client(t), fixture.database, fixture.links.sealer, fixture.settings,
			fixture.clock, slog.New(slog.NewTextHandler(fixture.log, &slog.HandlerOptions{Level: slog.LevelDebug})))
		restarted.minutes(t, 90)
		restarted.ticks(t, 3)
		entries := fixture.fake.entries()
		if got := fixture.references(t); len(entries) != 1 || !slices.Equal(got, entryIDs(entries)) ||
			fixture.waiting(t) != 0 {
			t.Errorf("after the restart the play references %v, Trakt holds %v; want it sent", got, entries)
		}
	})
}

// The switch turned off empties every queue and queues nothing; on again, nothing done meanwhile
// is sent.
func TestWrites_TheSwitchOffDropsAndEmpties(t *testing.T) {
	t.Parallel()
	bothModes(t, func(t *testing.T, fixture linksFixture, service *playback.Service) {
		t.Helper()
		fixture.watchedByPlay(t, film)
		fixture.settings.set(false)
		fixture.ticks(t, 2)
		if fixture.waiting(t) != 0 {
			t.Errorf("with the switch off %d writes wait; want the queue emptied", fixture.waiting(t))
		}
		fixture.watchedByPlay(t, episodeTitle)
		if _, err := service.MarkWatched(t.Context(), person, []int64{14}, true); err != nil {
			t.Fatal(err)
		}
		if fixture.waiting(t) != 0 {
			t.Errorf("with the switch off %d writes were queued; want none", fixture.waiting(t))
		}
		fixture.settings.set(true)
		fixture.ticks(t, 4)
		if entries := fixture.fake.entries(); len(entries) != 0 {
			t.Errorf("on again, Trakt holds %v; want nothing done while off", entries)
		}
	})
}

// A mark by hand is sent (D622 §2); a play from before the person linked is not.
func TestScrobble_AMarkByHandIsSentAndAPlayFromBeforeLinkingIsNot(t *testing.T) {
	t.Parallel()
	fixture := newLinksFixture(t)
	fixture.seedTitles(t)
	fixture.watchedByPlay(t, episodeTitle)
	fixture.clock.Advance(time.Second)
	fixture.link(t)
	service := playback.NewService(playback.Parts{
		Database: fixture.database, Settings: writeSettings{fixture.settings}, Clock: fixture.clock,
	})
	if _, err := service.MarkWatched(t.Context(), person, []int64{film}, true); err != nil {
		t.Fatal(err)
	}
	fixture.ticks(t, 4)
	fixture.wantScrobbles(t)
	entries := fixture.fake.entries()
	if len(entries) != 1 || entries[0].title.tmdb != 101 {
		t.Errorf("Trakt holds %v; want the film marked by hand alone", entries)
	}
}
