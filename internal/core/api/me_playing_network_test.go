// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// awayAddress is a public address no test connection comes from (RFC 5737): a device's request from
// it puts the device on another network than the test's own (D874 §2).
const awayAddress = "203.0.113.7:40000"

// seenFrom has the device token signs in on make a request from remote, through the server's whole
// handler, so the core sees it on remote's network.
func (harness testHarness) seenFrom(t *testing.T, token, remote string) {
	t.Helper()
	request := httptest.NewRequestWithContext(t.Context(), http.MethodGet, api.Prefix+"/me", http.NoBody)
	request.RemoteAddr = remote
	request.Header.Set("Authorization", "Bearer "+token)
	recorder := httptest.NewRecorder()
	harness.server.Handler().ServeHTTP(recorder, request)
	if recorder.Code != http.StatusOK {
		t.Fatalf("GET /me from %s = %d %s", remote, recorder.Code, recorder.Body.String())
	}
}

// A film a device of the person's plays on another network than the asking device's is not listed to
// it, and not taken over by it (D874 §1): a phone on mobile data does not take over the laptop at home.
func TestMyPlaying_AFilmOnAnotherNetworkIsNeitherListedNorTakenOver(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	mac := harness.createAdminAndSignIn(t)
	phone := harness.signIn(t, "owner", "owner-password")
	phoneLive := harness.dialLive(t, phone)
	own := harness.dialLive(t, mac).awaitOwnSession()
	player := harness.dialTogetherSignedIn(t, own.MembershipCredential, mac)
	player.awaitWelcome()
	putOn(player, player, 1)
	phoneLive.await(live.MessagePlaying, func(live.Outbound) bool { return true })
	harness.seenFrom(t, mac, awayAddress)
	if listed := harness.myPlaying(t, phone); len(listed) != 0 {
		t.Errorf("the phone is shown %+v; want none, the Mac on another network", listed)
	}
	wantError(t, harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/host-here", own.SessionID), phone,
		map[string]any{"move": "moveHere"}),
		http.StatusConflict, api.CodeOtherNetwork)
	harness.seenFrom(t, mac, "127.0.0.1:40000") // the Mac back on the phone's network
	if listed := harness.myPlaying(t, phone); len(listed) != 1 {
		t.Errorf("the phone is shown %d films; want the Mac's, back on its network", len(listed))
	}
}

// A film another device casts to a receiver on the asking device's network is listed to it, and taken
// over, though the sending device is on another network (D874 §1): the cast is the person's, through a
// device that may sleep, the receiver playing on (D873 §4).
func TestMyPlaying_ACastWhoseReceiverIsOnTheAskersNetworkIsListedWhereverItsSender(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	mac := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	phone := harness.signIn(t, "owner", "owner-password")
	phoneLive := harness.dialLive(t, phone)
	own := harness.dialLive(t, mac).awaitOwnSession()
	player := harness.dialTogetherSignedIn(t, own.MembershipCredential, mac)
	player.awaitWelcome()
	putOn(player, player, 1)
	guest := harness.guestReceiverFor(t, mac, "the TV").Body
	harness.dialLive(t, guest.Token).awaitConnected()
	startedCast(t, harness.do(t, http.MethodPost, "/me/casts", mac,
		map[string]any{"toDeviceId": guest.DeviceID, "fileId": 1, "positionMs": 0}))
	harness.playFor(t, guest.Token, chrome(1)) // the receiver plays it, seen on the phone's network
	saysItCasts(player, &together.Casting{Kind: together.CastingGoogleCast, ReceiverName: "the TV"})
	phoneLive.await(live.MessagePlaying, func(live.Outbound) bool { return true })
	harness.seenFrom(t, mac, awayAddress)
	if listed := harness.myPlaying(t, phone); len(listed) != 1 || listed[0].Film.SessionID != own.SessionID {
		t.Fatalf("the phone is shown %+v; want the Mac's film, its receiver on the phone's network", listed)
	}
	moved := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/host-here", own.SessionID), phone,
		map[string]any{"move": "takeOverCast"})
	if moved.status != http.StatusOK {
		t.Errorf("the phone taking over = %d %s; want it taken over", moved.status, moved.body)
	}
}

// Where the device taking over and the one taken from both cast, the asking device keeps the one it
// names (D875 §4, §20): Take over cast keeps "theirs", the film's cast following it here and its own
// ending; Move to keeps "mine", its own coming along into the film's session and the film's cast ending.
func TestMyPlaying_TakingOverWhereBothCastKeepsTheCastChosen(t *testing.T) {
	t.Parallel()
	for _, kept := range []string{"theirs", "mine"} {
		t.Run(kept, func(t *testing.T) {
			t.Parallel()
			harness := newHarness(t)
			mac := harness.createAdminAndSignIn(t)
			harness.shelveFilms(t)
			phone := harness.signIn(t, "owner", "owner-password")
			theirs := harness.castOwnFilm(t, mac, "the TV")
			mine := harness.castOwnFilm(t, phone, "the projector")
			moved := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/host-here", theirs.sessionID), phone,
				map[string]any{"move": map[string]string{"theirs": "takeOverCast", "mine": "moveTo"}[kept]})
			if moved.status != http.StatusOK {
				t.Fatalf("the phone taking over = %d %s", moved.status, moved.body)
			}
			listed := harness.do(t, http.MethodGet, "/me/casts", phone, nil).body
			isTheirsOn := strings.Contains(listed, fmt.Sprintf(`"castId":%d`, theirs.castID))
			isMineOn := strings.Contains(listed, fmt.Sprintf(`"castId":%d`, mine.castID))
			if left := harness.do(t, http.MethodGet, "/me/casts", mac, nil).body; strings.Contains(left,
				fmt.Sprintf(`"castId":%d`, theirs.castID)) {
				t.Errorf("kept %s, the Mac still sends the TV's cast: %s; want it the phone's or ended", kept, left)
			}
			if isTheirsOn != (kept == "theirs") || isMineOn != (kept == "mine") {
				t.Errorf("kept %s, the phone sends the TV's cast %v and the projector's %v; want only the %s",
					kept, isTheirsOn, isMineOn, kept)
			}
		})
	}
}

// A device that casts is still offered Take over cast of another's cast (D875 §7 item 2): whether a
// cast can follow is asked as if the asking device's own cast had ended, as a take over ends it.
func TestMyPlaying_ADeviceThatCastsIsOfferedAnothersCastToTakeOver(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	mac := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	phone := harness.signIn(t, "owner", "owner-password")
	theirs := harness.castOwnFilm(t, mac, "the TV")
	harness.castOwnFilm(t, phone, "the projector")
	for _, listed := range harness.myPlaying(t, phone) {
		if listed.Film.SessionID != theirs.sessionID {
			continue
		}
		if listed.Receiver == nil || !listed.Receiver.CanFollow {
			t.Errorf("the casting phone is shown the Mac's cast as %+v; want it reachable, to take over",
				listed.Receiver)
		}
		return
	}
	t.Error("the casting phone is not shown the Mac's film")
}

// A take over the core refuses changes nothing (D875 §5): the asking device, taking the cast over, has
// its own cast still on, not ended before the refusal.
func TestMyPlaying_ARefusedTakeOverLeavesTheAskersCastOn(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	phone := harness.signIn(t, "owner", "owner-password")
	mine := harness.castOwnFilm(t, phone, "the projector")
	refused := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/host-here", mine.sessionID+1000), phone,
		map[string]any{"move": "takeOverCast"})
	if refused.status == http.StatusOK {
		t.Fatalf("taking over a session there is not = %d %s; want it refused", refused.status, refused.body)
	}
	if listed := harness.do(t, http.MethodGet, "/me/casts", phone, nil).body; !strings.Contains(listed,
		fmt.Sprintf(`"castId":%d`, mine.castID)) {
		t.Errorf("after a refused take over the phone sends %s; want its projector's cast still on", listed)
	}
}

// A move asked for what has changed since the asking device was shown it is refused as stale, and
// changes nothing (D875 §5): the asking device's cast plays on.
func TestMyPlaying_AMoveShownWhatHasChangedIsRefusedAsStale(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	mac := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	phone := harness.signIn(t, "owner", "owner-password")
	theirs := harness.castOwnFilm(t, mac, "the TV")
	mine := harness.castOwnFilm(t, phone, "the projector")
	wantError(t, harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/host-here", theirs.sessionID), phone,
		map[string]any{"move": "moveHere", "shown": map[string]any{
			"fileId": 2, "castId": theirs.castID, "myCastId": mine.castID,
		}}), http.StatusConflict, api.CodeStale)
	if listed := harness.do(t, http.MethodGet, "/me/casts", phone, nil).body; !strings.Contains(listed,
		fmt.Sprintf(`"castId":%d`, mine.castID)) {
		t.Errorf("after a stale move the phone sends %s; want its projector's cast still on", listed)
	}
}

// ownCast is a device's own session and the cast it sends of its film.
type ownCast struct {
	sessionID, castID int64
}

// castOwnFilm has the device token signs in on play film 1 in its own session and cast it to a
// Google Cast guest receiver named receiver, which plays it.
func (harness testHarness) castOwnFilm(t *testing.T, token, receiver string) ownCast {
	t.Helper()
	own := harness.dialLive(t, token).awaitOwnSession()
	player := harness.dialTogetherSignedIn(t, own.MembershipCredential, token)
	player.awaitWelcome()
	putOn(player, player, 1)
	guest := harness.guestReceiverFor(t, token, receiver).Body
	harness.dialLive(t, guest.Token).awaitConnected()
	cast := startedCast(t, harness.do(t, http.MethodPost, "/me/casts", token,
		map[string]any{"toDeviceId": guest.DeviceID, "fileId": 1, "positionMs": 0}))
	harness.playFor(t, guest.Token, chrome(1))
	saysItCasts(player, &together.Casting{Kind: together.CastingGoogleCast, ReceiverName: receiver})
	return ownCast{sessionID: own.SessionID, castID: cast.CastID}
}

// A seat a signed-in guest holds on one device is listed to their other device on its network, as a
// seat, and taken over there by the seat's move; on another network it is neither (D872 §6, D874 §1).
func TestMyPlaying_ASignedInGuestsSeatIsListedAndTakenOverOnItsNetwork(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	laptop := harness.signIn(t, "partner", "partner-password")
	phone := harness.signIn(t, "partner", "partner-password")
	harness.dialLive(t, laptop).awaitConnected()
	opened := harness.openTogether(t, admin)
	host := harness.dialTogetherSignedIn(t, opened.Body.MembershipCredential, admin)
	host.awaitWelcome()
	joined := harness.joinByLinkAs(t, admin, laptop, opened.Body.SessionID)
	seat := harness.dialTogetherSignedIn(t, joined.Body.MembershipCredential, laptop)
	seat.awaitWelcome()
	putOn(host, seat, 1)
	listed := harness.myPlaying(t, phone)
	if len(listed) != 1 || !listed[0].Film.IsSeat || listed[0].Film.SessionID != opened.Body.SessionID {
		t.Fatalf("the phone is shown %+v; want the laptop's seat in the host's session", listed)
	}
	path := fmt.Sprintf("/together/%d/part-here", opened.Body.SessionID)
	harness.seenFrom(t, laptop, awayAddress)
	if away := harness.myPlaying(t, phone); len(away) != 0 {
		t.Errorf("the phone is shown %+v; want none, the laptop on another network", away)
	}
	moveHere := map[string]any{"move": "moveHere"}
	wantError(t, harness.do(t, http.MethodPost, path, phone, moveHere), http.StatusConflict, api.CodeOtherNetwork)
	harness.seenFrom(t, laptop, "127.0.0.1:40000")
	if moved := harness.do(t, http.MethodPost, path, phone, moveHere); moved.status != http.StatusOK {
		t.Errorf("the phone taking the seat over = %d %s; want it moved here", moved.status, moved.body)
	}
}
