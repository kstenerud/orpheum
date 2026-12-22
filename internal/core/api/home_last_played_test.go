// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket/wsjson"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// lastPlayed is the owner's last thing played, as GET /home says it: "id:file:position", or "none".
func (harness testHarness) lastPlayed(t *testing.T, sessionToken string) string {
	t.Helper()
	answer := harness.do(t, http.MethodGet, "/home", sessionToken, nil)
	var home struct {
		LastPlayed *api.InProgressBody `json:"lastPlayed"`
	}
	if err := json.Unmarshal([]byte(answer.body), &home); err != nil || answer.status != http.StatusOK {
		t.Fatalf("GET /home = %d %s", answer.status, answer.body)
	}
	if home.LastPlayed == nil {
		return "none"
	}
	return fmt.Sprintf("%d:%d:%d", home.LastPlayed.ID, home.LastPlayed.FileID, home.LastPlayed.PositionMs)
}

// The bar shows the last thing played at any place, barely started or finished as well as partway,
// though Continue Watching shows neither (D763): it showed the last film partway, whatever played
// since (the owner, 2026-12-20).
func TestHome_LastPlayedIsTheLatestWorkPlayedAtAnyPlace(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	librarytest.Probe(t, harness.database, librarytest.ProbeSpec{
		FileID: 1, ProbeJSON: `{"format":{"durationMs":1000000}}`, DurationMs: 1000000,
	})
	if got := harness.lastPlayed(t, user); got != "none" {
		t.Errorf("nothing played: last played = %s, want none", got)
	}
	harness.setPositionReadAt(t, 2, 60_000, 100) // the pilot, partway
	harness.setPositionReadAt(t, 1, 20_000, 200) // Metropolis, 2%: barely started
	if got := harness.lastPlayed(t, user); got != "10:1:20000" {
		t.Errorf("barely started: last played = %s, want Metropolis at 20 s", got)
	}
	harness.setPositionReadAt(t, 1, 990_000, 300) // finished
	if got := harness.lastPlayed(t, user); got != "10:1:990000" {
		t.Errorf("finished: last played = %s, want Metropolis at its end", got)
	}
	harness.setPositionReadAt(t, 2, 70_000, 400) // the pilot again
	if got := harness.lastPlayed(t, user); got != "21:2:70000" {
		t.Errorf("after the pilot: last played = %s, want the pilot", got)
	}
}

// A work hidden since its last watching is passed over for the one played before it (D188).
func TestHome_LastPlayedPassesOverAWorkHiddenSince(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	harness.setPositionReadAt(t, 2, 60_000, 50)
	harness.setPositionReadAt(t, 1, 500_000, 100)
	harness.clock.Advance(1)
	if answer := harness.do(t, http.MethodPut, "/items/10/hidden", user, nil); answer.status != http.StatusNoContent {
		t.Fatalf("PUT /items/10/hidden = %d %s", answer.status, answer.body)
	}
	if got := harness.lastPlayed(t, user); got != "21:2:60000" {
		t.Errorf("Metropolis hidden: last played = %s, want the pilot", got)
	}
}

// A resume point taken from the person's Trakt is not played here, though taken since: the bar's ▶
// played another episode than the one last played (the owner, 2026-12-20). Continue Watching still
// shows it, where it resumes.
func TestHome_LastPlayedPassesOverAResumePointTakenFromTrakt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	librarytest.Probe(t, harness.database, librarytest.ProbeSpec{
		FileID: 1, ProbeJSON: `{"format":{"durationMs":1000000}}`, DurationMs: 1000000,
	})
	harness.setPositionReadAt(t, 2, 60_000, 100) // the pilot, played here
	err := harness.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return playback.KeepResumeFromTrakt(t.Context(), queries, 1,
			[]playback.TraktResume{{FileID: 1, PositionMs: 500_000}}, 200)
	})
	if err != nil {
		t.Fatal(err)
	}
	if got := harness.lastPlayed(t, user); got != "21:2:60000" {
		t.Errorf("Metropolis taken from Trakt since: last played = %s, want the pilot", got)
	}
	if got := rowsOf(harness.continueWatching(t, user)); !slices.Contains(got, "10:1:") {
		t.Errorf("Continue Watching = %v, want Metropolis, where Trakt's pause resumes", got)
	}
}

// hideLastPlayed hides the last thing played of the person signed in by sessionToken, as the bar's
// × does (D766 §5).
func (harness testHarness) hideLastPlayed(t *testing.T, sessionToken string) {
	t.Helper()
	if answer := harness.do(t, http.MethodPost, "/home/last-played/hide", sessionToken, nil); answer.status !=
		http.StatusNoContent {
		t.Fatalf("POST /home/last-played/hide = %d %s", answer.status, answer.body)
	}
}

// After the bar's ×, the person's last thing played is gone from Home, another person's left as it
// was, until a playback of theirs first plays: the closed film's late report, its playback played
// before the hide, never brings it back (D766 §5, the owner's choice of 2026-12-20).
func TestHome_TheLastPlayedHiddenIsGoneUntilAPlaybackFirstPlays(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	owner := harness.createAdminAndSignIn(t)
	partnerID, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser})
	if err != nil {
		t.Fatal(err)
	}
	partner := harness.signIn(t, "partner", "partner-password")
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	librarytest.Watch(t, harness.database, librarytest.WatchSpec{
		UserID: partnerID, FileID: 2, PositionMs: 30_000, ReadAtMs: 100,
	})
	closed := harness.play(t, owner, chrome(2))
	harness.report(t, owner, closed, reportBody(1, 20_000, 0))
	harness.clock.Advance(time.Second)
	harness.hideLastPlayed(t, owner)
	if got := harness.lastPlayed(t, owner); got != "none" {
		t.Errorf("hidden: last played = %s, want none", got)
	}
	if got := harness.lastPlayed(t, partner); got == "none" {
		t.Errorf("another person's, after the owner's hide: last played = none, want theirs")
	}
	harness.clock.Advance(time.Second)
	harness.report(t, owner, closed, reportBody(2, 25_000, 0)) // the closed film's late report
	if got := harness.lastPlayed(t, owner); got != "none" {
		t.Errorf("after the closed film's late report: last played = %s, want none still", got)
	}
	harness.clock.Advance(time.Second)
	next := harness.play(t, owner, chrome(2))
	harness.report(t, owner, next, reportBody(1, 40_000, 0))
	if got := harness.lastPlayed(t, owner); !strings.HasSuffix(got, ":2:40000") {
		t.Errorf("a playback played since the hide: last played = %s, want file 2 at 40 s", got)
	}
}

// The bar's × tells every page of its person, on each of their devices, and none of another person's,
// so each bar of theirs reads Home again and leaves the last thing played out at once (D766 §5).
func TestHome_HidingTheLastPlayedTellsEveryPageOfThePersonAndNoOther(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phone := harness.createAdminAndSignIn(t)
	tv := harness.signIn(t, "owner", "owner-password")
	partner := harness.signInPartner(t)
	tvSocket := harness.dialLive(t, tv)
	tvSocket.awaitConnected()
	partnerSocket := harness.dialLive(t, partner)
	partnerSocket.awaitConnected()
	harness.hideLastPlayed(t, phone)
	tvSocket.await(live.MessageLastPlayedChanged, func(live.Outbound) bool { return true })
	partnerSocket.awaitPongWithout(live.MessageLastPlayedChanged)
}

// A playback's first report that it played, the last thing played hidden, tells every page of its
// person that it is back, and a playback's next report tells none: their bars read Home again then
// alone (D766 §5).
func TestHome_APlaybackFirstPlayingTellsThePersonsPagesTheLastPlayedIsBack(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phone := harness.createAdminAndSignIn(t)
	tv := harness.signIn(t, "owner", "owner-password")
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	tvSocket := harness.dialLive(t, tv)
	tvSocket.awaitConnected()
	harness.hideLastPlayed(t, phone)
	tvSocket.await(live.MessageLastPlayedChanged, func(live.Outbound) bool { return true })
	playing := harness.play(t, phone, chrome(2))
	harness.report(t, phone, playing, reportBody(1, 20_000, 0))
	tvSocket.await(live.MessageLastPlayedChanged, func(live.Outbound) bool { return true })
	harness.report(t, phone, playing, reportBody(2, 25_000, 0))
	tvSocket.awaitPongWithout(live.MessageLastPlayedChanged)
}

// awaitPongWithout pings and reads until the pong, failing the test where a message of kind comes
// first: the core sends a connection's messages in order, so one told before the ping came before.
func (opened liveSocket) awaitPongWithout(kind live.MessageType) {
	opened.t.Helper()
	ctx, cancel := context.WithTimeout(opened.t.Context(), 5*time.Second)
	defer cancel()
	if err := wsjson.Write(ctx, opened.connection, live.Inbound{Type: live.MessagePing}); err != nil {
		opened.t.Fatal(err)
	}
	for {
		var message live.Outbound
		if err := wsjson.Read(ctx, opened.connection, &message); err != nil {
			opened.t.Fatalf("no pong: %v", err)
		}
		if message.Type == kind {
			opened.t.Fatalf("told %s, which was not this person's", kind)
		}
		if message.Type == live.MessagePong {
			return
		}
	}
}
