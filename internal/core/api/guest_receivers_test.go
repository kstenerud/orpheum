// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/live"
)

// guestGranted is a guest receiver's grant the device token signed in on asked for, its answer read.
func (harness testHarness) guestGranted(t *testing.T, token string) string {
	t.Helper()
	answer := harness.do(t, http.MethodPost, "/me/casts/guest-grants", token,
		map[string]any{"receiverName": "Living room TV"})
	var granted api.GuestGrantOutput
	if err := json.Unmarshal([]byte(answer.body), &granted.Body); err != nil ||
		answer.status != http.StatusCreated || granted.Body.Grant == "" {
		t.Fatalf("POST /me/casts/guest-grants = %d %s", answer.status, answer.body)
	}
	return granted.Body.Grant
}

// tradeGuestGrant trades grant at POST /guest-receivers, as a Google Cast device does.
func (harness testHarness) tradeGuestGrant(t *testing.T, grant string) response {
	t.Helper()
	return harness.do(t, http.MethodPost, "/guest-receivers", "", map[string]any{"grant": grant})
}

// tradedGuest is the guest receiver's session a 201 trade answered.
func tradedGuest(t *testing.T, answer response) api.TradeGuestGrantOutput {
	t.Helper()
	var traded api.TradeGuestGrantOutput
	if err := json.Unmarshal([]byte(answer.body), &traded.Body); err != nil ||
		answer.status != http.StatusCreated || traded.Body.Token == "" || traded.Body.DeviceID == 0 {
		t.Fatalf("POST /guest-receivers = %d %s", answer.status, answer.body)
	}
	return traded
}

// A Google Cast device signs in with a grant its sender asked for, traded once; it is no device of its
// person's to list, and only its sender casts to it, once (D465 §1, §2). The grant is in no log.
func TestGuestReceiver_IsSignedInByAGrantTradedOnceAndCastToByItsSenderAlone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	laptopToken := harness.signIn(t, "owner", "owner-password")
	phone := harness.thisDevice(t, phoneToken)
	grant := harness.guestGranted(t, phoneToken)
	guest := tradedGuest(t, harness.tradeGuestGrant(t, grant)).Body
	wantError(t, harness.tradeGuestGrant(t, grant), http.StatusNotFound, api.CodeNotFound)
	harness.logs.AwaitEvent(t, "guestReceiverSignedIn", fmt.Sprintf(`"deviceId":%d`, guest.DeviceID))
	if logged := harness.logs.String(); strings.Contains(logged, grant) {
		t.Errorf("the grant was logged:\n%s", logged)
	}
	guestSocket := harness.dialLive(t, guest.Token)
	guestSocket.awaitConnected()
	phoneSocket := harness.dialLive(t, phoneToken)
	phoneSocket.awaitDevices(phone)
	var devices api.DevicesOutput
	listed := harness.do(t, http.MethodGet, "/me/devices", phoneToken, nil)
	if err := json.Unmarshal([]byte(listed.body), &devices.Body); err != nil {
		t.Fatal(err)
	}
	for _, device := range devices.Body.Devices {
		if device.ID == guest.DeviceID {
			t.Errorf("GET /me/devices lists the guest receiver: %s", listed.body)
		}
	}
	wantError(t, harness.startCast(t, laptopToken, guest.DeviceID, 0), http.StatusConflict, api.CodeConflict)
	started := startedCast(t, harness.startCast(t, phoneToken, guest.DeviceID, 0))
	received := guestSocket.await(live.MessageReceive, func(each live.Outbound) bool {
		return each.Receive.CastID == started.CastID
	}).Receive
	if received.FileID != 1 {
		t.Errorf("the guest receiver was handed %+v; want file 1", received)
	}
	ended := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/end", started.CastID), phoneToken,
		map[string]any{"reason": "stopped"})
	if ended.status != http.StatusOK && ended.status != http.StatusNoContent {
		t.Fatalf("the cast's end = %d %s", ended.status, ended.body)
	}
	wantError(t, harness.startCast(t, phoneToken, guest.DeviceID, 0), http.StatusConflict, api.CodeConflict)
}

// A guest receiver's session plays its cast's film alone, and reaches no route of a person's; it
// sends no grant of its own (D465 §2).
func TestGuestReceiver_ReachesItsCastAlone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	guest := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, phoneToken))).Body
	wantError(t, harness.do(t, http.MethodGet, "/me/devices", guest.Token, nil), http.StatusForbidden,
		api.CodeForbidden)
	wantError(t, harness.do(t, http.MethodPost, "/me/casts/guest-grants", guest.Token,
		map[string]any{"receiverName": "Another TV"}), http.StatusForbidden, api.CodeForbidden)
	wantError(t, harness.do(t, http.MethodPost, "/playback", guest.Token, chrome(1)),
		http.StatusForbidden, api.CodeForbidden)
	guestSocket := harness.dialLive(t, guest.Token)
	guestSocket.awaitConnected()
	phoneSocket := harness.dialLive(t, phoneToken)
	phoneSocket.awaitDevices(harness.thisDevice(t, phoneToken))
	started := startedCast(t, harness.startCast(t, phoneToken, guest.DeviceID, 0))
	guestSocket.await(live.MessageReceive, func(each live.Outbound) bool {
		return each.Receive.CastID == started.CastID
	})
	harness.play(t, guest.Token, chrome(1))
	wantError(t, harness.do(t, http.MethodPost, "/playback", guest.Token, chrome(2)),
		http.StatusForbidden, api.CodeForbidden)
}

// A guest receiver ends its own cast, Stop casting here on its page (D469 §3), and saying where it
// stood, but not another of its person's casts, which goes on (D465 §2).
func TestGuestReceiver_EndsItsOwnCastAloneAsAReceiverDoes(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	laptopToken := harness.signIn(t, "owner", "owner-password")
	ours := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, phoneToken))).Body
	theirs := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, laptopToken))).Body
	ourSocket := harness.dialLive(t, ours.Token)
	ourSocket.awaitConnected()
	theirSocket := harness.dialLive(t, theirs.Token)
	theirSocket.awaitConnected()
	phoneSocket := harness.dialLive(t, phoneToken)
	phoneSocket.awaitDevices(harness.thisDevice(t, phoneToken))
	ourCast := startedCast(t, harness.startCast(t, phoneToken, ours.DeviceID, 0))
	theirCast := startedCast(t, harness.startCast(t, laptopToken, theirs.DeviceID, 0))
	takenBack := map[string]string{"reason": "takenBack"}
	wantError(t, harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/end", theirCast.CastID), ours.Token,
		takenBack), http.StatusNotFound, api.CodeNotFound)
	ended := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/end", ourCast.CastID), ours.Token, takenBack)
	if ended.status != http.StatusOK || !strings.Contains(ended.body, `"positionMs":`) {
		t.Errorf("the guest receiver's Stop casting here = %d %s; want where it stood", ended.status, ended.body)
	}
	if again := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/end", theirCast.CastID), theirs.Token,
		takenBack); again.status != http.StatusOK {
		t.Errorf("the other guest receiver's own end = %d %s; want its cast still on, ended by it", again.status,
			again.body)
	}
}

// A guest receiver plays its cast's film by its own session: it fetches the film's bytes, and
// reports where it plays, as a paired TV does (D465 §2).
func TestGuestReceiver_FetchesAndReportsOnItsCastsFilm(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	guest := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, phoneToken))).Body
	guestSocket := harness.dialLive(t, guest.Token)
	guestSocket.awaitConnected()
	phoneSocket := harness.dialLive(t, phoneToken)
	phoneSocket.awaitDevices(harness.thisDevice(t, phoneToken))
	started := startedCast(t, harness.startCast(t, phoneToken, guest.DeviceID, 0))
	guestSocket.await(live.MessageReceive, func(each live.Outbound) bool {
		return each.Receive.CastID == started.CastID
	})
	decided := harness.play(t, guest.Token, chrome(1))
	read := harness.getBytePath(t, decided.URL, guest.Token, false, "bytes=0-3")
	if read.status != http.StatusPartialContent {
		t.Errorf("the guest receiver's read of its film = %d %s; want 206", read.status, read.body)
	}
	reported := harness.report(t, guest.Token, decided, reportBody(1, 60_000, 0))
	if reported.status != http.StatusNoContent && reported.status != http.StatusOK {
		t.Errorf("the guest receiver's report = %d %s; want it taken", reported.status, reported.body)
	}
}

// A guest receiver whose film ended with nothing after it plays nothing in its own cast, which waits
// ready, handed to it again so (D364 §5, the question D515 answers); it puts no film on, and plays
// nothing in no other cast of its person's, which goes on.
func TestGuestReceiver_PlaysNothingInItsOwnCastAlone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	laptopToken := harness.signIn(t, "owner", "owner-password")
	ours := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, phoneToken))).Body
	theirs := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, laptopToken))).Body
	ourSocket := harness.dialLive(t, ours.Token)
	ourSocket.awaitConnected()
	theirSocket := harness.dialLive(t, theirs.Token)
	theirSocket.awaitConnected()
	phoneSocket := harness.dialLive(t, phoneToken)
	phoneSocket.awaitDevices(harness.thisDevice(t, phoneToken))
	ourCast := startedCast(t, harness.startCast(t, phoneToken, ours.DeviceID, 0))
	theirCast := startedCast(t, harness.startCast(t, laptopToken, theirs.DeviceID, 0))
	ourSocket.await(live.MessageReceive, func(each live.Outbound) bool { return each.Receive.FileID == 1 })
	wantError(t, harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/play", theirCast.CastID), ours.Token,
		map[string]any{}), http.StatusNotFound, api.CodeNotFound)
	wantError(t, harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/play", ourCast.CastID), ours.Token,
		map[string]any{"fileId": 2}), http.StatusForbidden, api.CodeForbidden)
	ready := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/play", ourCast.CastID), ours.Token,
		map[string]any{})
	if ready.status != http.StatusOK || !strings.Contains(ready.body, `"fileId":0`) {
		t.Fatalf("the guest receiver's play of nothing = %d %s; want its cast ready", ready.status, ready.body)
	}
	ourSocket.await(live.MessageReceive, func(each live.Outbound) bool {
		return each.Receive.CastID == ourCast.CastID && each.Receive.FileID == 0
	})
	if still := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/play", theirCast.CastID), theirs.Token,
		map[string]any{}); still.status != http.StatusOK {
		t.Errorf("the other guest receiver's own play of nothing = %d %s; want its cast still on", still.status,
			still.body)
	}
}

// A guest receiver the core ended, its cast never come in time, is refused a live connection,
// though its session has not yet been removed with its device (D465 §1).
func TestGuestReceiver_EndedIsRefusedItsLiveConnection(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	guest := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, phoneToken))).Body
	harness.clock.Advance(live.UnansweredAfter)
	if ended := harness.live.EndGuests(); len(ended) != 1 || ended[0].DeviceID != guest.DeviceID {
		t.Fatalf("EndGuests = %+v; want the guest receiver %d", ended, guest.DeviceID)
	}
	refused := harness.dialLive(t, guest.Token)
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	var message live.Outbound
	err := wsjson.Read(ctx, refused.connection, &message)
	if websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
		t.Errorf("an ended guest receiver's live hello read %+v, %v; want closed for policy", message, err)
	}
}

// A person who scanned a device's code casts to it instead of activating it (D469 §1, §2): the device
// takes its session as an activated one does, through the paid service's hand-off (D321), is told it
// is a guest receiver and nothing of the person, is listed nowhere, and takes one cast from the asking
// device alone.
func TestGuestReceiver_ByCodeIsCastToByTheDeviceThatAnsweredTheCodeAlone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	laptopToken := harness.signIn(t, "owner", "owner-password")
	phone := harness.thisDevice(t, phoneToken)
	codes, keyHash := newScannedServiceCodes(t, harness, "Tizen")
	code := map[string]any{"code": "abcd-efgh"}
	wantError(t, harness.do(t, http.MethodPost, "/pairings/cast", phoneToken, code), http.StatusNotFound,
		api.CodeNotFound)
	if entered := harness.do(t, http.MethodPost, "/pairings/code", phoneToken,
		map[string]any{"code": "abcd-efgh", "keyHash": keyHash, "deviceName": "Upstairs TV"}); entered.status !=
		http.StatusOK {
		t.Fatalf("POST /pairings/code = %d %s", entered.status, entered.body)
	}
	answer := harness.do(t, http.MethodPost, "/pairings/cast", phoneToken, code)
	var made api.CastToPairingOutput
	if err := json.Unmarshal([]byte(answer.body), &made.Body); err != nil || answer.status != http.StatusCreated ||
		made.Body.DeviceName != "Upstairs TV" {
		t.Fatalf("POST /pairings/cast = %d %s", answer.status, answer.body)
	}
	wantError(t, harness.do(t, http.MethodPost, "/pairings/cast", phoneToken, code), http.StatusNotFound,
		api.CodeNotFound)
	harness.logs.AwaitEvent(t, "guestReceiverByCode", fmt.Sprintf(`"deviceId":%d`, made.Body.DeviceID))
	if len(codes.handOffs) != 1 {
		t.Fatalf("the service was handed %v; want the guest receiver's one hand-off, sealed to the TV", codes.handOffs)
	}
	session := harness.do(t, http.MethodPost, "/session/redeem", "",
		map[string]string{"code": codes.handOffs[0]})
	guestToken, name := readSignIn(t, session)
	if name != "" || !strings.Contains(session.body, `"isGuestReceiver":true`) {
		t.Errorf("the device's session = %s; want a guest receiver's, nothing of the person", session.body)
	}
	if me := harness.do(t, http.MethodGet, "/me", guestToken, nil); me.status != http.StatusOK ||
		!strings.Contains(me.body, `"isGuestReceiver":true`) || strings.Contains(me.body, "owner") {
		t.Errorf("GET /me for the guest = %d %s; want a guest receiver's, nothing of the person", me.status, me.body)
	}
	listed := harness.do(t, http.MethodGet, "/me/devices", phoneToken, nil)
	if strings.Contains(listed.body, "Upstairs TV") {
		t.Errorf("GET /me/devices lists the guest receiver: %s", listed.body)
	}
	// A route of the person's is refused it in words that fit any device, this one no Google Cast's.
	refused := harness.do(t, http.MethodGet, "/me/devices", guestToken, nil)
	wantError(t, refused, http.StatusForbidden, api.CodeForbidden)
	if strings.Contains(refused.body, "Google Cast") {
		t.Errorf("GET /me/devices for a guest by code = %s; want words that name no kind of device", refused.body)
	}
	guestSocket := harness.dialLive(t, guestToken)
	guestSocket.awaitConnected()
	phoneSocket := harness.dialLive(t, phoneToken)
	phoneSocket.awaitDevices(phone)
	wantError(t, harness.startCast(t, laptopToken, made.Body.DeviceID, 0), http.StatusConflict, api.CodeConflict)
	started := startedCast(t, harness.startCast(t, phoneToken, made.Body.DeviceID, 0))
	guestSocket.await(live.MessageReceive, func(each live.Outbound) bool {
		return each.Receive.CastID == started.CastID
	})
}

// A guest receiver reads what plays after its cast's film and before it, and moves its own cast on
// and back, as its caster does (D471 §1): any other film's, and another cast, stay refused it.
func TestGuestReceiver_ReadsAndMovesItsOwnCastAlongItsFilmsSequenceAlone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveDVDOrder(t) // aired: 21 (file 2), 22 "Cat" (3), 23 (4), 24 (5)
	laptopToken := harness.signIn(t, "owner", "owner-password")
	ours := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, phoneToken))).Body
	theirs := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, laptopToken))).Body
	ourSocket := harness.dialLive(t, ours.Token)
	ourSocket.awaitConnected()
	theirSocket := harness.dialLive(t, theirs.Token)
	theirSocket.awaitConnected()
	phoneSocket := harness.dialLive(t, phoneToken)
	phoneSocket.awaitDevices(harness.thisDevice(t, phoneToken))
	ourCast := startedCast(t, harness.do(t, http.MethodPost, "/me/casts", phoneToken,
		map[string]any{"toDeviceId": ours.DeviceID, "fileId": 3, "positionMs": 0}))
	theirCast := startedCast(t, harness.do(t, http.MethodPost, "/me/casts", laptopToken,
		map[string]any{"toDeviceId": theirs.DeviceID, "fileId": 3, "positionMs": 0}))
	ourSocket.await(live.MessageReceive, func(each live.Outbound) bool { return each.Receive.FileID == 3 })
	if seen := harness.upNextSeen(t, ours.Token, 3); !strings.Contains(seen, "file 4") {
		t.Errorf("the guest receiver's Up next of its cast's film = %s; want file 4", seen)
	}
	if seen := harness.previousSeen(t, ours.Token, 3); !strings.Contains(seen, "file 2") {
		t.Errorf("the guest receiver's previous of its cast's film = %s; want file 2", seen)
	}
	wantError(t, harness.do(t, http.MethodGet, "/files/4/up-next", ours.Token, nil), http.StatusForbidden,
		api.CodeForbidden)
	for _, way := range []string{"next", "previous"} {
		wantError(t, harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/%s", theirCast.CastID, way),
			ours.Token, nil), http.StatusNotFound, api.CodeNotFound)
	}
	moved := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/next", ourCast.CastID), ours.Token, nil)
	if moved.status != http.StatusOK || !strings.Contains(moved.body, `"fileId":4`) {
		t.Fatalf("the guest receiver's next = %d %s; want its cast on file 4", moved.status, moved.body)
	}
	ourSocket.await(live.MessageReceive, func(each live.Outbound) bool { return each.Receive.FileID == 4 })
	back := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/previous", ourCast.CastID), ours.Token, nil)
	if back.status != http.StatusOK || !strings.Contains(back.body, `"fileId":3`) {
		t.Fatalf("the guest receiver's previous = %d %s; want its cast back on file 3", back.status, back.body)
	}
	ourSocket.await(live.MessageReceive, func(each live.Outbound) bool { return each.Receive.FileID == 3 })
}

// togetherGuestGranted is a grant for a Google Cast device to take the part of the Watch Together
// guest whose membership credential is credential, as the guest's page asks (D518 §1).
func (harness testHarness) togetherGuestGranted(t *testing.T, credential string) response {
	t.Helper()
	return harness.do(t, http.MethodPost, "/together/cast-grants", credential,
		map[string]any{"receiverName": "Living room TV"})
}

// grantOf is the grant a 201 answered.
func grantOf(t *testing.T, answer response) string {
	t.Helper()
	var granted api.GuestGrantOutput
	if err := json.Unmarshal([]byte(answer.body), &granted.Body); err != nil ||
		answer.status != http.StatusCreated || granted.Body.Grant == "" {
		t.Fatalf("POST /together/cast-grants = %d %s", answer.status, answer.body)
	}
	return granted.Body.Grant
}

// A Watch Together guest who joined by their link, signed in to nothing, casts to a Google Cast
// device (D518 §1): the grant is asked for by their membership credential, the host's refused;
// traded once, it signs nothing in but gives the device a credential of the guest's own membership,
// with which it follows the group and plays what is on, as the guest may. Once the guest is removed,
// the device is told so and plays nothing, and a grant traded after gives no part.
func TestGuestReceiver_AWatchTogetherGuestByLinkCastsAsTheirMembershipWhileTheyAreIn(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	opened := harness.openTogether(t, admin)
	membership := harness.joinByLink(t, admin, opened.Body.SessionID, "a friend", "Sam")
	forHost := harness.togetherGuestGranted(t, opened.Body.MembershipCredential)
	wantError(t, forHost, http.StatusNotFound, api.CodeNotFound)
	wantError(t, harness.togetherGuestGranted(t, "no one's"), http.StatusNotFound, api.CodeNotFound)
	grant := grantOf(t, harness.togetherGuestGranted(t, membership.Body.MembershipCredential))
	traded := harness.tradeGuestGrant(t, grant)
	var part api.TradeGuestGrantOutput
	if err := json.Unmarshal([]byte(traded.body), &part.Body); err != nil || traded.status != http.StatusCreated {
		t.Fatalf("POST /guest-receivers = %d %s", traded.status, traded.body)
	}
	if part.Body.Token != "" || part.Body.DeviceID != 0 || part.Body.MembershipCredential == "" ||
		part.Body.MembershipCredential == membership.Body.MembershipCredential || part.Body.Locator == "" ||
		part.Body.TogetherSessionID != opened.Body.SessionID {
		t.Fatalf("the guest's grant traded for %s; want their membership's credential, nothing signed in", traded.body)
	}
	wantError(t, harness.tradeGuestGrant(t, grant), http.StatusNotFound, api.CodeNotFound)
	harness.logs.AwaitEvent(t, "guestPartTaken", fmt.Sprintf(`"memberId":%d`, membership.Body.MemberID))
	if logged := harness.logs.String(); strings.Contains(logged, grant) ||
		strings.Contains(logged, part.Body.MembershipCredential) {
		t.Errorf("the grant or the credential was logged:\n%s", logged)
	}
	host := harness.dialTogether(t, opened.Body.MembershipCredential)
	host.awaitWelcome()
	device := harness.dialTogether(t, part.Body.MembershipCredential)
	device.awaitWelcome()
	putOn(host, device, 1)
	if played := harness.viewerPlayback(t, part.Body.MembershipCredential); played.status != http.StatusOK {
		t.Errorf("the guest's Cast device's playback of the film on = %d %s", played.status, played.body)
	}
	waiting := grantOf(t, harness.togetherGuestGranted(t, membership.Body.MembershipCredential))
	ejected := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/members/%d/eject",
		opened.Body.SessionID, membership.Body.MemberID), admin, nil)
	if ejected.status != http.StatusOK && ejected.status != http.StatusNoContent {
		t.Fatalf("the guest's removal = %d %s", ejected.status, ejected.body)
	}
	if reason := device.awaitEnded(); reason != "ejected" {
		t.Errorf("the removed guest's Cast device was told %q; want ejected", reason)
	}
	playedAfter := harness.viewerPlayback(t, part.Body.MembershipCredential)
	wantError(t, playedAfter, http.StatusNotFound, api.CodeNotFound)
	wantError(t, harness.tradeGuestGrant(t, waiting), http.StatusNotFound, api.CodeNotFound)
	removed := harness.togetherGuestGranted(t, membership.Body.MembershipCredential)
	wantError(t, removed, http.StatusNotFound, api.CodeNotFound)
}

// A device being cast to casts nothing itself (D520 §1): a Google Cast device taking a Watch Together
// guest's part is refused a cast grant and an AirPlay grant of its own, by its own credential, for the
// playback it holds, while the guest's browser that cast to it may ask again.
func TestGuestReceiver_AWatchTogetherGuestsCastDeviceIsRefusedACastOfItsOwn(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.keepFilmOnesTimeline(t)
	opened := harness.openTogether(t, admin)
	membership := harness.joinByLink(t, admin, opened.Body.SessionID, "a friend", "Sam")
	grant := grantOf(t, harness.togetherGuestGranted(t, membership.Body.MembershipCredential))
	traded := harness.tradeGuestGrant(t, grant)
	var part api.TradeGuestGrantOutput
	if err := json.Unmarshal([]byte(traded.body), &part.Body); err != nil || traded.status != http.StatusCreated {
		t.Fatalf("POST /guest-receivers = %d %s", traded.status, traded.body)
	}
	receiver := part.Body.MembershipCredential
	host := harness.dialTogether(t, opened.Body.MembershipCredential)
	host.awaitWelcome()
	device := harness.dialTogether(t, receiver)
	device.awaitWelcome()
	putOn(host, device, 1)
	started := harness.viewerPlayback(t, receiver)
	var playing decision
	if err := json.Unmarshal([]byte(started.body), &playing); err != nil || started.status != http.StatusOK {
		t.Fatalf("the Cast device's POST /together/playback = %d %s", started.status, started.body)
	}
	wantError(t, harness.togetherGuestGranted(t, receiver), http.StatusForbidden, api.CodeForbidden)
	wantError(t, harness.makeTogetherAirPlayGrant(t, receiver, playing.MediaToken),
		http.StatusForbidden, api.CodeForbidden)
	grantOf(t, harness.togetherGuestGranted(t, membership.Body.MembershipCredential))
}

// A guest receiver reads its cast's film's segments, by which it shows Up next from the credits as
// its caster's remote does (D546), as it reads what plays after it (D471 §1): any other film's stay
// refused it.
func TestGuestReceiver_ReadsItsCastsFilmsSegmentsAlone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.shelveSegments(t)
	guest := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, phoneToken))).Body
	wantError(t, harness.do(t, http.MethodGet, "/files/1/segments", guest.Token, nil), http.StatusForbidden,
		api.CodeForbidden)
	guestSocket := harness.dialLive(t, guest.Token)
	guestSocket.awaitConnected()
	phoneSocket := harness.dialLive(t, phoneToken)
	phoneSocket.awaitDevices(harness.thisDevice(t, phoneToken))
	started := startedCast(t, harness.startCast(t, phoneToken, guest.DeviceID, 0))
	guestSocket.await(live.MessageReceive, func(each live.Outbound) bool {
		return each.Receive.CastID == started.CastID
	})
	if seen := harness.segmentsSeen(t, guest.Token, 1); len(seen) != 2 || seen[1].Type != "credits" {
		t.Errorf("the guest receiver's segments of its cast's film = %+v; want its intro and credits", seen)
	}
	wantError(t, harness.do(t, http.MethodGet, "/files/2/segments", guest.Token, nil), http.StatusForbidden,
		api.CodeForbidden)
}

// endGuestsGone is the core's look for guest receivers whose cast is over (cmd/orpheum's endGoneCasts):
// each EndGuests ends is removed, its session with it.
func (harness testHarness) endGuestsGone(t *testing.T) []live.Guest {
	t.Helper()
	ended := harness.live.EndGuests()
	for _, each := range ended {
		if err := harness.authService.RemoveGuestReceiver(t.Context(), each.UserID, each.DeviceID); err != nil {
			t.Fatal(err)
		}
	}
	return ended
}

// A guest receiver whose sender chose Stop casting says its goodbye by its own session: told the cast
// ended, it lets go of its film's playback and sends its last report, both taken while its page is
// connected, within live.GuestLeavesWithin, though the core looks for ended guests meanwhile; it starts
// nothing then, nor reads its film's segments. After that wait its session is removed and refused
// (the plan's "a receiver's last reports are refused at Stop casting", 2026-12-03).
func TestGuestReceiver_ItsLeavingAndLastReportAreTakenAfterStopCasting(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	guest := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, phoneToken))).Body
	guestSocket := harness.dialLive(t, guest.Token)
	guestSocket.awaitConnected()
	phoneSocket := harness.dialLive(t, phoneToken)
	phoneSocket.awaitDevices(harness.thisDevice(t, phoneToken))
	started := startedCast(t, harness.startCast(t, phoneToken, guest.DeviceID, 0))
	guestSocket.await(live.MessageReceive, func(each live.Outbound) bool {
		return each.Receive.CastID == started.CastID
	})
	decided := harness.play(t, guest.Token, chrome(1))
	if ended := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/end", started.CastID), phoneToken,
		map[string]string{"reason": "stopped"}); ended.status != http.StatusOK {
		t.Fatalf("the sender's Stop casting = %d %s", ended.status, ended.body)
	}
	if ended := harness.endGuestsGone(t); len(ended) != 0 {
		t.Fatalf("the guest receiver was ended as its cast ended, its page still connected: %+v", ended)
	}
	wantError(t, harness.do(t, http.MethodPost, "/playback", guest.Token, chrome(1)),
		http.StatusForbidden, api.CodeForbidden)
	wantError(t, harness.do(t, http.MethodGet, "/files/1/segments", guest.Token, nil), http.StatusForbidden,
		api.CodeForbidden)
	if left := harness.do(t, http.MethodDelete, "/playback/"+decided.MediaToken+"?reason=left", guest.Token,
		nil); left.status != http.StatusNoContent {
		t.Errorf("the guest receiver's leaving after Stop casting = %d %s; want it taken", left.status, left.body)
	}
	reported := harness.report(t, guest.Token, decided, reportBody(1, 60_000, 0))
	if reported.status != http.StatusNoContent && reported.status != http.StatusOK {
		t.Errorf("the guest receiver's last report after Stop casting = %d %s; want it taken", reported.status,
			reported.body)
	}
	harness.clock.Advance(live.GuestLeavesWithin)
	if ended := harness.endGuestsGone(t); len(ended) != 1 || ended[0].DeviceID != guest.DeviceID {
		t.Fatalf("GuestLeavesWithin after its cast ended, EndGuests = %+v; want the guest receiver", ended)
	}
	refused := harness.report(t, guest.Token, decided, reportBody(2, 61_000, 0))
	if refused.status != http.StatusUnauthorized {
		t.Errorf("a removed guest receiver's report = %d %s; want 401", refused.status, refused.body)
	}
}
