// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// localAddress is the test's own network, the one every test connection comes from.
const localAddress = "127.0.0.1:40000"

// casts is what GET /me/casts says to the device token signs in on.
func (harness testHarness) casts(t *testing.T, token string) []api.CastBody {
	t.Helper()
	var mine api.MyCastsOutput
	listed := harness.do(t, http.MethodGet, "/me/casts", token, nil)
	if err := json.Unmarshal([]byte(listed.body), &mine.Body); err != nil || listed.status != http.StatusOK {
		t.Fatalf("GET /me/casts = %d %s", listed.status, listed.body)
	}
	return mine.Body.Casts
}

// A cast goes only to a device on the asking device's network, as a take over does, and one to a
// device on another is refused, otherNetwork, changing nothing: the cast the asker sends goes on
// (D875 §5, §6).
func TestCast_ToADeviceOnAnotherNetworkIsRefusedAndChangesNothing(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	laptopToken := harness.signIn(t, "owner", "owner-password")
	television, laptop := harness.thisDevice(t, tvToken), harness.thisDevice(t, laptopToken)
	harness.dialLive(t, tvToken).awaitDevices(television)
	harness.dialLive(t, laptopToken).awaitDevices(television, laptop)
	first := startedCast(t, harness.startCast(t, phoneToken, television, 0))
	harness.seenFrom(t, laptopToken, awayAddress)
	wantError(t, harness.startCast(t, phoneToken, laptop, 0), http.StatusConflict, api.CodeOtherNetwork)
	if casts := harness.casts(t, phoneToken); len(casts) != 1 || casts[0].CastID != first.CastID {
		t.Errorf("after a refused cast the phone sends %+v; want its cast to the TV, %d, going on", casts, first.CastID)
	}
	harness.seenFrom(t, laptopToken, localAddress) // the laptop back on the phone's network
	startedCast(t, harness.startCast(t, phoneToken, laptop, 0))
}

// A cast to a guest receiver the asking device made by its own Cast picker is not refused for its
// network, which the core may judge another: the picker has shown it near (D875 §6).
func TestCast_ToAGuestReceiverOfTheAskersOwnPickerIsNotRefusedForItsNetwork(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	guest := harness.guestReceiverFor(t, phoneToken, "the TV").Body
	harness.dialLive(t, guest.Token).awaitConnected()
	harness.seenFrom(t, guest.Token, awayAddress)
	startedCast(t, harness.startCast(t, phoneToken, guest.DeviceID, 0))
}

// A device that receives a cast and is sent one ends its own outgoing cast first, as stopped, its
// receiver let go, and the new cast stands: else its page sees itself sending and receiving and lets
// the new cast go as one it casts onward, which bounces straight back (D875 §10, D809).
func TestCast_ToADeviceThatCastsEndsItsOwnCast(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	laptopToken := harness.signIn(t, "owner", "owner-password")
	phone, television := harness.thisDevice(t, phoneToken), harness.thisDevice(t, tvToken)
	harness.dialLive(t, phoneToken).awaitDevices(phone)
	harness.dialLive(t, tvToken).awaitDevices(phone, television)
	first := startedCast(t, harness.startCast(t, phoneToken, television, 0))
	phoneRemote := harness.dialCast(t, first.MembershipCredential, together.RolePanel)
	phoneRemote.awaitWelcome()
	second := startedCast(t, harness.startCast(t, laptopToken, phone, 0))
	if reason := phoneRemote.awaitEnded(); reason != together.CastStopped {
		t.Errorf("the phone's own cast ended %q; want %q", reason, together.CastStopped)
	}
	if casts := harness.casts(t, tvToken); len(casts) != 0 {
		t.Errorf("the TV still receives %+v; want nothing, the phone's own cast ended", casts)
	}
	if casts := harness.casts(t, phoneToken); len(casts) != 1 || casts[0].CastID != second.CastID ||
		casts[0].IsSender {
		t.Errorf("the phone's casts = %+v; want the laptop's, %d, received", casts, second.CastID)
	}
}

// A cast to another device while casting, naming no film, moves the cast there with its film,
// position and state: paused, it stays paused where it stood, and the old receiver stops (D875 §10).
func TestCast_ACastMovingWhileCastingCarriesItsFilmPausedWhereItStood(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	laptopToken := harness.signIn(t, "owner", "owner-password")
	television, laptop := harness.thisDevice(t, tvToken), harness.thisDevice(t, laptopToken)
	harness.dialLive(t, tvToken).awaitDevices(television)
	laptopSocket := harness.dialLive(t, laptopToken)
	laptopSocket.awaitDevices(television, laptop)
	startedCast(t, harness.do(t, http.MethodPost, "/me/casts", phoneToken,
		map[string]any{"toDeviceId": television, "fileId": 1, "positionMs": 61_000, "isPaused": true}))
	moved := startedCast(t, harness.do(t, http.MethodPost, "/me/casts", phoneToken,
		map[string]any{"toDeviceId": laptop}))
	received := laptopSocket.await(live.MessageReceive, func(each live.Outbound) bool {
		return each.Receive.CastID == moved.CastID
	}).Receive
	if received.FileID != 1 || received.PositionMs == nil || *received.PositionMs != 61_000 || !received.IsPaused {
		t.Errorf("the laptop was handed %+v; want file 1 paused at 61 s, as the TV had it", received)
	}
	if casts := harness.casts(t, tvToken); len(casts) != 0 {
		t.Errorf("the TV still receives %+v; want nothing, the cast moved", casts)
	}
}

// A cast moving while its film stands at its end, played out, carries the film where a Resume starts
// it, not its end: put there, TP Chrome stood past its picture's last frame and never showed a thing
// (staging, 2026-12-28).
func TestCast_ACastMovingFromItsFilmsEndCarriesItWhereAResumeStartsIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	laptopToken := harness.signIn(t, "owner", "owner-password")
	television, laptop := harness.thisDevice(t, tvToken), harness.thisDevice(t, laptopToken)
	harness.dialLive(t, tvToken).awaitDevices(television)
	laptopSocket := harness.dialLive(t, laptopToken)
	laptopSocket.awaitDevices(television, laptop)
	// Film 2 lasts 1,200 s.
	startedCast(t, harness.do(t, http.MethodPost, "/me/casts", phoneToken,
		map[string]any{"toDeviceId": television, "fileId": 2, "positionMs": 1_199_900, "isPaused": true}))
	moved := startedCast(t, harness.do(t, http.MethodPost, "/me/casts", phoneToken,
		map[string]any{"toDeviceId": laptop}))
	received := laptopSocket.await(live.MessageReceive, func(each live.Outbound) bool {
		return each.Receive.CastID == moved.CastID
	}).Receive
	if received.FileID != 2 || received.PositionMs == nil || *received.PositionMs != 0 {
		t.Errorf("the laptop was handed %+v; want file 2 at 0 s, where a Resume of it starts", received)
	}
}

// A cast moving while casting carries a film that plays on as playing, from where its receiver stood
// (D875 §10).
func TestCast_ACastMovingWhileCastingCarriesItsFilmPlaying(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	laptopToken := harness.signIn(t, "owner", "owner-password")
	laptop := harness.thisDevice(t, laptopToken)
	laptopSocket := harness.dialLive(t, laptopToken)
	laptopSocket.awaitConnected()
	harness.castOwnFilm(t, phoneToken, "the TV")
	moved := startedCast(t, harness.do(t, http.MethodPost, "/me/casts", phoneToken,
		map[string]any{"toDeviceId": laptop}))
	received := laptopSocket.await(live.MessageReceive, func(each live.Outbound) bool {
		return each.Receive.CastID == moved.CastID
	}).Receive
	if received.FileID != 1 || received.IsPaused || received.PositionMs == nil {
		t.Errorf("the laptop was handed %+v; want file 1 playing where the TV stood", received)
	}
	if listed := harness.do(t, http.MethodGet, "/me/casts", phoneToken, nil).body; strings.Count(listed,
		`"castId"`) != 1 || !strings.Contains(listed, fmt.Sprintf(`"castId":%d`, moved.CastID)) {
		t.Errorf("the phone's casts = %s; want the laptop's alone", listed)
	}
}

// A device taken over while its cast is starting loses that cast: the cast names the own session the
// page cast from, and is refused as stale once another device took that session over, the take over
// winning (D875 §17).
func TestCast_FromAnOwnSessionTakenOverMeanwhileIsRefusedAsStale(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	mac := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	phone := harness.signIn(t, "owner", "owner-password")
	television := harness.signIn(t, "owner", "owner-password")
	televisionDevice := harness.thisDevice(t, television)
	harness.dialLive(t, television).awaitConnected()
	own := harness.dialLive(t, mac).awaitOwnSession()
	player := harness.dialTogetherSignedIn(t, own.MembershipCredential, mac)
	player.awaitWelcome()
	putOn(player, player, 1)
	took := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/host-here", own.SessionID), phone,
		map[string]any{"move": "moveHere"})
	if took.status != http.StatusOK {
		t.Fatalf("the phone's take over = %d %s", took.status, took.body)
	}
	wantError(t, harness.do(t, http.MethodPost, "/me/casts", mac, map[string]any{
		"toDeviceId": televisionDevice, "fileId": 1, "fromSessionId": own.SessionID,
	}), http.StatusConflict, api.CodeStale)
	if casts := harness.casts(t, mac); len(casts) != 0 {
		t.Errorf("after the late cast was refused the Mac sends %+v; want none", casts)
	}
}

// A cast from a page with no film open hands its castee nothing, and the caster's own row says no
// film, though an earlier cast from the same device left its film in the device's own session as it
// ended: the castee shows the caster's current film, or none (the owner, 2026-12-28).
func TestCast_NamingNoFilmAfterAnEndedCastLeavesNoFilmOfThatOne(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	television := harness.thisDevice(t, tvToken)
	tvSocket := harness.dialLive(t, tvToken)
	tvSocket.awaitDevices(television)
	first := startedCast(t, harness.startCast(t, phoneToken, television, 0))
	handed := tvSocket.await(live.MessageReceive, func(each live.Outbound) bool {
		return each.Receive.CastID == first.CastID && each.Receive.FileID == 1
	}).Receive
	receiver := harness.dialCast(t, handed.MembershipCredential, together.RoleVideo)
	receiver.awaitWelcome()
	remote := harness.dialCast(t, first.MembershipCredential, together.RolePanel)
	remote.awaitWelcome()
	putOn(receiver, remote, 1)
	stopped := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/end", first.CastID), phoneToken,
		map[string]string{"reason": "stopped"})
	if stopped.status != http.StatusOK {
		t.Fatalf("the phone's Stop casting = %d %s", stopped.status, stopped.body)
	}
	second := startedCast(t, harness.do(t, http.MethodPost, "/me/casts", phoneToken,
		map[string]any{"toDeviceId": television}))
	if second.FileID != 0 {
		t.Errorf("the second cast started with file %d; want none", second.FileID)
	}
	for _, each := range harness.localDevices(t, phoneToken) {
		if each.IsThisDevice && each.Film != nil {
			t.Errorf("the phone lists itself with file %d; want no film, none is open on it", each.Film.FileID)
		}
	}
}
