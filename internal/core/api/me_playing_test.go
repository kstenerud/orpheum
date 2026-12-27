// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// myPlaying is GET /me/playing's answer to token, which must be 200.
func (harness testHarness) myPlaying(t *testing.T, token string) []api.DevicePlayingBody {
	t.Helper()
	answered := harness.do(t, http.MethodGet, "/me/playing", token, nil)
	var playing api.MyPlayingOutput
	if err := json.Unmarshal([]byte(answered.body), &playing.Body); err != nil || answered.status != http.StatusOK {
		t.Fatalf("GET /me/playing = %d %s", answered.status, answered.body)
	}
	return playing.Body.Devices
}

// What a device of the person's plays in its own session, Watch Together or not, is listed to another
// of theirs, with the cast its browser makes, and every page of theirs is told as it changes (D872
// §1); that device takes it over by Host here, and the one it was on is cut off, told it moved away,
// its cast offered again (D872 §3, §5).
func TestMyPlaying_AnotherDevicesFilmIsListedAndTakenOver(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	mac := harness.createAdminAndSignIn(t)
	phone := harness.signIn(t, "owner", "owner-password")
	phoneLive := harness.dialLive(t, phone)
	phoneLive.awaitOwnSession()
	own := harness.dialLive(t, mac).awaitOwnSession()
	player := harness.dialTogetherSignedIn(t, own.MembershipCredential, mac)
	player.awaitWelcome()
	putOn(player, player, 1)
	saysItCasts(player, &together.Casting{Kind: together.CastingGoogleCast, ReceiverName: "the TV"})
	phoneLive.await(live.MessagePlaying, func(live.Outbound) bool { return true })
	listed := harness.myPlaying(t, phone)
	if len(listed) != 1 {
		t.Fatalf("the phone is shown %d devices playing; want the Mac's alone", len(listed))
	}
	want := api.PlayingReceiverBody{Kind: "googleCast", Name: "the TV"}
	if got := listed[0]; got.SessionID != own.SessionID || got.FileID != 1 || !got.IsPlaying || got.IsThisDevice ||
		got.Receiver == nil || *got.Receiver != want {
		t.Fatalf("the phone is shown %+v; want the Mac's own session playing film 1 on the TV", got)
	}
	player.send(together.Inbound{Type: together.MessageState, IsPlaying: true, PositionMs: 42_000, FileID: 1})
	player.send(together.Inbound{Type: together.MessageCommand, Command: together.CommandPause})
	player.awaitGroup(together.GroupPaused)
	checkTakenOverAt42s(t, harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/host-here", own.SessionID),
		phone, nil))
	if reason := player.awaitEnded(); reason != "movedAway" {
		t.Errorf("the Mac was told %q; want movedAway", reason)
	}
}

// checkTakenOverAt42s checks the phone's take over of the Mac's film, paused at 42 s while cast to
// the TV, answers a credential for it, the place the film stood at the move rather than the Playing
// list's (staging, 2026-12-27), and the Mac's Google Cast offered again (D872 §3, §5).
func checkTakenOverAt42s(t *testing.T, moved response) {
	t.Helper()
	var here api.OpenTogetherOutput
	if err := json.Unmarshal([]byte(moved.body), &here.Body); err != nil || moved.status != http.StatusOK ||
		here.Body.MembershipCredential == "" {
		t.Fatalf("the phone taking over = %d %s; want a credential for it", moved.status, moved.body)
	}
	if got := here.Body.PositionMs; got == nil || *got != 42_000 {
		t.Errorf("the take over resumes at %v; want 42000, where the Mac's film stood", got)
	}
	again := api.CastAgainBody{Kind: "googleCast", ReceiverName: "the TV"}
	if got := here.Body.CastAgain; got == nil || *got != again {
		t.Errorf("the take over offers %+v again; want the Mac's Google Cast to the TV", got)
	}
}

// Another person's own session is no session to Host here: taken over by none of theirs (D872 §3).
func TestMyPlaying_AnotherPersonsOwnSessionIsNotTakenOver(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	partner := harness.signIn(t, "partner", "partner-password")
	own := harness.dialLive(t, admin).awaitOwnSession()
	if listed := harness.myPlaying(t, partner); len(listed) != 0 {
		t.Errorf("the partner is shown %+v; want none of the owner's devices", listed)
	}
	wantError(t, harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/host-here", own.SessionID), partner, nil),
		http.StatusNotFound, api.CodeNotFound)
}
