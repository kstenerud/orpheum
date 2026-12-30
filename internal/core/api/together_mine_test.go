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
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// mine is GET /me/together as token.
func (harness testHarness) mine(t *testing.T, token string) api.MyTogetherOutput {
	t.Helper()
	answer := harness.do(t, http.MethodGet, "/me/together", token, nil)
	var mine api.MyTogetherOutput
	if err := json.Unmarshal([]byte(answer.body), &mine.Body); err != nil || answer.status != http.StatusOK {
		t.Fatalf("GET /me/together = %d %s", answer.status, answer.body)
	}
	return mine
}

// Someone who joins by a link signed in has the session listed on any device they sign in on, and so
// does the host, each with no credential while their part is on a device (D267 §2; D555, the owner's
// point 3); a guest who joined signed out is nobody's.
func TestTogether_ASessionFollowsWhoeverJoinedSignedIn(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	partner := harness.signIn(t, "partner", "partner-password")
	opened := harness.openTogether(t, admin)
	made := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/links", opened.Body.SessionID), admin,
		map[string]string{"hostNote": "my partner"})
	var link api.TogetherLinkOutput
	if err := json.Unmarshal([]byte(made.body), &link.Body); err != nil {
		t.Fatal(err)
	}
	joined := harness.do(t, http.MethodPost, "/together/join", partner,
		map[string]any{"secret": link.Body.Secret, "name": "Pat"})
	if joined.status != http.StatusOK {
		t.Fatalf("POST /together/join, signed in = %d %s", joined.status, joined.body)
	}
	harness.joinByLink(t, admin, opened.Body.SessionID, "a neighbour", "Sam") // signed out
	theirs := harness.mine(t, partner).Body.Sessions
	if len(theirs) != 1 || theirs[0].SessionID != opened.Body.SessionID || theirs[0].IsHost ||
		theirs[0].MembershipCredential != "" || theirs[0].Locator != "" {
		t.Errorf("the partner's sessions are %+v; want the one they joined, with no credential: their part "+
			"is on the device that joined", theirs)
	}
	hosted := harness.mine(t, admin).Body.Sessions
	if len(hosted) != 1 || !hosted[0].IsHost || hosted[0].Locator != "" {
		t.Errorf("the host's sessions are %+v; want theirs, as host, with no locator: they have their own", hosted)
	}
	signedOut := harness.do(t, http.MethodGet, "/me/together", "", nil)
	if signedOut.status != http.StatusUnauthorized {
		t.Errorf("GET /me/together signed out = %d, want 401", signedOut.status)
	}
}

// The host's view of the session carries each link's secret, to pass on again after a reload, used
// or not (D267 §5).
func TestTogether_TheHostSeesEachLinkToPassOnAgain(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	path := fmt.Sprintf("/together/%d", opened.Body.SessionID)
	made := harness.do(t, http.MethodPost, path+"/links", admin, map[string]string{"hostNote": "Grandma"})
	var link api.TogetherLinkOutput
	if err := json.Unmarshal([]byte(made.body), &link.Body); err != nil {
		t.Fatal(err)
	}
	read := harness.do(t, http.MethodGet, path, admin, nil)
	var details api.TogetherDetailsOutput
	if err := json.Unmarshal([]byte(read.body), &details.Body); err != nil || read.status != http.StatusOK {
		t.Fatalf("GET %s = %d %s", path, read.status, read.body)
	}
	if len(details.Body.Links) != 1 || details.Body.Links[0].Secret != link.Body.Secret {
		t.Errorf("the host sees links %+v; want the one made, with its secret", details.Body.Links)
	}
}

// A link's making answers with the place in the join order its person takes, the host 0, so the
// host's page shows the person invited at once in their colour, as the details say it (D742 §2).
func TestTogether_ALinkMadeSaysTheJoinOrderItsPersonTakes(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	path := fmt.Sprintf("/together/%d", opened.Body.SessionID)
	var orders []int
	madeOrder := map[int64]int{}
	for _, note := range []string{"Grandma", "a neighbour"} {
		made := harness.do(t, http.MethodPost, path+"/links", admin, map[string]string{"hostNote": note})
		var link api.TogetherLinkOutput
		if err := json.Unmarshal([]byte(made.body), &link.Body); err != nil || made.status != http.StatusCreated {
			t.Fatalf("POST %s/links = %d %s", path, made.status, made.body)
		}
		orders = append(orders, link.Body.JoinOrder)
		madeOrder[link.Body.LinkID] = link.Body.JoinOrder
	}
	if orders[0] != 1 || orders[1] != 2 {
		t.Errorf("the links made say join orders %v; want [1 2], after the host's 0", orders)
	}
	read := harness.do(t, http.MethodGet, path, admin, nil)
	var details api.TogetherDetailsOutput
	if err := json.Unmarshal([]byte(read.body), &details.Body); err != nil || read.status != http.StatusOK {
		t.Fatalf("GET %s = %d %s", path, read.status, read.body)
	}
	if len(details.Body.Links) != len(madeOrder) {
		t.Fatalf("the details list %d links; want the %d made", len(details.Body.Links), len(madeOrder))
	}
	for _, each := range details.Body.Links {
		if want, isMade := madeOrder[each.ID]; !isMade || each.JoinOrder != want {
			t.Errorf("link %d's details say join order %d; its making said %d", each.ID, each.JoinOrder, want)
		}
	}
}

// failTheDatabase closes the database and has a write fail on it, which leaves memory holding no one
// (D891 §2): who is asking then cannot be checked, as when the server cannot read it at all.
func (harness testHarness) failTheDatabase(t *testing.T) {
	t.Helper()
	if err := harness.database.Close(); err != nil {
		t.Fatal(err)
	}
	if err := harness.authService.SignOut(t.Context(), "a-token"); err == nil {
		t.Fatal("a sign-out on a closed database succeeded; want it failed")
	}
}

// A join whose sign-in cannot be checked, the database failing, is the server's failure, not a join
// as nobody, after which the session would not follow its person; a lapsed sign-in joins as nobody
// (D267 §2; the M4 closing audit, 2026-10-08).
func TestTogether_AJoinWhoseSignInCannotBeCheckedFails(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	made := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/links", opened.Body.SessionID), admin,
		map[string]string{"hostNote": "my partner"})
	var link api.TogetherLinkOutput
	if err := json.Unmarshal([]byte(made.body), &link.Body); err != nil {
		t.Fatal(err)
	}
	lapsed := harness.do(t, http.MethodPost, "/together/join", "not-a-live-session",
		map[string]any{"secret": link.Body.Secret, "name": "Pat"})
	if lapsed.status != http.StatusOK {
		t.Fatalf("a join with a lapsed sign-in = %d %s; want it joined as nobody", lapsed.status, lapsed.body)
	}
	second := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/links", opened.Body.SessionID), admin,
		map[string]string{"hostNote": "a neighbour"})
	if err := json.Unmarshal([]byte(second.body), &link.Body); err != nil {
		t.Fatal(err)
	}
	harness.failTheDatabase(t)
	failed := harness.do(t, http.MethodPost, "/together/join", admin,
		map[string]any{"secret": link.Body.Secret, "name": "Sam"})
	if failed.status != http.StatusInternalServerError {
		t.Errorf("a join whose sign-in could not be checked = %d %s; want 500", failed.status, failed.body)
	}
}

// A device whose sign-in cannot be checked, the database failing, is closed as the server's failure,
// to come again, not attached as nobody (D267 §2; the M4 closing audit, 2026-10-08).
func TestTogether_ADeviceWhoseSignInCannotBeCheckedIsClosed(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	harness.failTheDatabase(t)
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	address := "ws" + strings.TrimPrefix(harness.httpServer.URL, "http") + api.SocketPath
	connection, _, err := websocket.Dial(ctx, address, nil) //nolint:bodyclose // coder/websocket closes it
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = connection.CloseNow() }) //nolint:errcheck // closing what may be closed
	if err = wsjson.Write(ctx, connection, together.Inbound{
		ProtocolVersion: api.ProtocolVersion, Type: together.MessageHello, Channel: "together",
		Credential: opened.Body.MembershipCredential,
		Role:       together.RoleVideo, SessionToken: admin,
	}); err != nil {
		t.Fatal(err)
	}
	// Closed as the server's failure, said first by an ending error, internal (D675 §8).
	wantEnded(t, connection, websocket.StatusInternalError, api.CodeInternal)
	harness.logs.AwaitEvent(t, "signInUncheckable")
}

// The session a person hosts stays on the device that started it: their other device asking is told
// it is on, on that device by name, with no credential, and Host here moves it there, the device it
// was on told it moved away (D442 §1, D867 §7). Only its host does (D442 §2).
func TestTogether_TheHostsOtherDeviceIsToldWhereTheSessionIsAndHostsItHere(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	partner := harness.signIn(t, "partner", "partner-password")
	opened := harness.openTogether(t, admin)
	laptop := harness.dialTogetherSignedIn(t, opened.Body.MembershipCredential, admin)
	laptop.awaitWelcome()
	hosted := harness.mine(t, admin).Body.Sessions
	if len(hosted) != 1 || !hosted[0].IsHost || hosted[0].MembershipCredential != "" ||
		hosted[0].DeviceName != testDevice.Name {
		t.Errorf("the host's sessions are %+v; want theirs, on %q, with no credential", hosted, testDevice.Name)
	}
	path := fmt.Sprintf("/together/%d/host-here", opened.Body.SessionID)
	refused := harness.do(t, http.MethodPost, path, partner, map[string]any{"move": "moveHere"})
	if refused.status != http.StatusForbidden {
		t.Errorf("someone else moving the session = %d %s; want 403", refused.status, refused.body)
	}
	phone := harness.signIn(t, "owner", "owner-password") // the host's other device
	moved := harness.do(t, http.MethodPost, path, phone, map[string]any{"move": "moveHere"})
	var here api.OpenTogetherOutput
	if err := json.Unmarshal([]byte(moved.body), &here.Body); err != nil || moved.status != http.StatusOK ||
		here.Body.SessionID != opened.Body.SessionID || here.Body.MembershipCredential == "" {
		t.Fatalf("POST %s = %d %s; want the session and a credential for this device", path, moved.status, moved.body)
	}
	harness.dialTogetherSignedIn(t, here.Body.MembershipCredential, phone).awaitWelcome()
	if reason := laptop.awaitEnded(); reason != "movedAway" {
		t.Errorf("the device it was on was told %q; want movedAway, one device hosting at a time", reason)
	}
}

// A signed-in guest's other device asking is told their part is on, on that device by name, with no
// credential, and takes it over here, offered the cast the device it was on said its browser made
// (D871 §8); the device it was on is told it moved away. Only a guest of the session takes a part
// over (D555, the owner's point 3).
func TestTogether_AGuestsOtherDeviceIsToldWhereTheirPartIsAndTakesItHere(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	partner := harness.signIn(t, "partner", "partner-password")
	opened := harness.openTogether(t, admin)
	joined := harness.joinByLinkAs(t, admin, partner, opened.Body.SessionID)
	laptop := harness.dialTogetherSignedIn(t, joined.Body.MembershipCredential, partner)
	laptop.awaitWelcome()
	theirs := harness.mine(t, partner).Body.Sessions
	if len(theirs) != 1 || theirs[0].MembershipCredential != "" || theirs[0].DeviceName != testDevice.Name {
		t.Errorf("the guest's sessions are %+v; want theirs, on %q, with no credential", theirs, testDevice.Name)
	}
	path := fmt.Sprintf("/together/%d/part-here", opened.Body.SessionID)
	refused := harness.do(t, http.MethodPost, path, admin, map[string]any{"move": "moveHere"})
	if refused.status != http.StatusNotFound {
		t.Errorf("the host taking a guest's part = %d %s; want 404", refused.status, refused.body)
	}
	saysItCasts(laptop, &together.Casting{Kind: together.CastingGoogleCast, ReceiverName: "the TV"})
	moved := harness.do(t, http.MethodPost, path, partner, map[string]any{"move": "moveHere"})
	var here api.JoinTogetherOutput
	if err := json.Unmarshal([]byte(moved.body), &here.Body); err != nil || moved.status != http.StatusOK ||
		here.Body.SessionID != opened.Body.SessionID || here.Body.MemberID != joined.Body.MemberID ||
		here.Body.MembershipCredential == "" || here.Body.Locator == "" {
		t.Fatalf("POST %s = %d %s; want their part and a credential for this device", path, moved.status, moved.body)
	}
	want := api.CastAgainBody{Kind: "googleCast", ReceiverName: "the TV"}
	if again := here.Body.CastAgain; again == nil || *again != want {
		t.Errorf("the move offers %+v again; want the Google Cast to the TV the laptop said it made", again)
	}
	if reason := laptop.awaitEnded(); reason != "movedAway" {
		t.Errorf("the device the part was on was told %q; want movedAway", reason)
	}
}

// saysItCasts has device say the cast its browser makes, and waits until the hub has taken the word.
func saysItCasts(device socket, said *together.Casting) {
	device.send(together.Inbound{Type: together.MessageCasting, Casting: said})
	device.send(together.Inbound{Type: together.MessagePing})
	device.awaitPong()
}

// Someone who joins by a link signed in is named on the join's line and their device's by their
// userId, the name they chose said only at debug (go.md §10), and the hub's device is memberDeviceId,
// as deviceId is an account's device everywhere (proposals-2026-12-02 E5).
func TestTogether_ASignedInJoinAndItsDeviceAreLoggedByUserID(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	partnerID, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser})
	if err != nil {
		t.Fatal(err)
	}
	partner := harness.signIn(t, "partner", "partner-password")
	opened := harness.openTogether(t, admin)
	made := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/links", opened.Body.SessionID), admin,
		map[string]string{"hostNote": "my partner"})
	var link api.TogetherLinkOutput
	if err := json.Unmarshal([]byte(made.body), &link.Body); err != nil {
		t.Fatal(err)
	}
	joined := harness.do(t, http.MethodPost, "/together/join", partner,
		map[string]any{"secret": link.Body.Secret, "name": "Pat"})
	var membership api.JoinTogetherOutput
	if err := json.Unmarshal([]byte(joined.body), &membership.Body); err != nil || joined.status != http.StatusOK {
		t.Fatalf("POST /together/join, signed in = %d %s", joined.status, joined.body)
	}
	user := fmt.Sprintf(`"userId":%d`, partnerID)
	line := testutil.LineWith(t, harness.logs.String(), "togetherJoined")
	if !strings.Contains(line, user) || strings.Contains(line, "Pat") {
		t.Errorf("togetherJoined = %s; want %s and not the chosen name", line, user)
	}
	named := testutil.LineWith(t, harness.logs.String(), "togetherJoinedName")
	if !strings.Contains(named, `"level":"DEBUG"`) {
		t.Errorf("the joined member's name is said at %s; want DEBUG", named)
	}
	harness.dialTogetherSignedIn(t, membership.Body.MembershipCredential, partner).awaitWelcome()
	connected := harness.logs.AwaitEvent(t, "deviceConnected", user, `"isGuestReceiver":false`, `"memberDeviceId":`)
	if strings.Contains(connected, `"deviceId":`) {
		t.Errorf("deviceConnected = %s; want the hub's device as memberDeviceId alone", connected)
	}
}

// The host's other device is told which casts moving the session there would end: one to that very
// device cannot follow, and is named; none is named where nothing would end (D867 §7).
func TestTogether_TheHostsOtherDeviceIsToldTheCastsAMoveHereEnds(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	opened := harness.openTogether(t, admin)
	harness.dialTogetherSignedIn(t, opened.Body.MembershipCredential, admin).awaitWelcome()
	phoneToken := harness.signIn(t, "owner", "owner-password") // the host's other device
	phone := harness.thisDevice(t, phoneToken)
	harness.dialLive(t, phoneToken).awaitDevices(phone)
	if before := harness.mine(t, phoneToken).Body.Sessions; len(before) != 1 || len(before[0].CastsEnding) != 0 {
		t.Errorf("with no cast, the phone's sessions are %+v; want one, ending no cast", before)
	}
	startedCast(t, harness.startCast(t, admin, phone, 0))
	after := harness.mine(t, phoneToken).Body.Sessions
	if len(after) != 1 || len(after[0].CastsEnding) != 1 || after[0].CastsEnding[0] == "" {
		t.Errorf("with the host's cast to the phone, its sessions are %+v; want one, ending that cast", after)
	}
	if hosts := harness.mine(t, admin).Body.Sessions; len(hosts) != 1 || len(hosts[0].CastsEnding) != 0 {
		t.Errorf("the hosting device's sessions are %+v; want none ended, the session there", hosts)
	}
}

// The host's other device is told their session is on the device that hosts it, not the television
// it casts to, whose castee says hello in the same part signed in (D867 §7). The torture walk of
// 2026-12-27 was told it was on the television, the device used last.
func TestTogether_TheHostsOtherDeviceIsToldTheDeviceThatCastsNotTheOneCastTo(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	laptopToken := harness.createAdminAndSignIn(t)
	tvToken := harness.signInOn(t, "Silk on Fire TV")
	tv := harness.thisDevice(t, tvToken)
	tvSocket := harness.dialLive(t, tvToken)
	tvSocket.awaitDevices(tv)
	opened := harness.openTogether(t, laptopToken)
	harness.dialTogetherSignedIn(t, opened.Body.MembershipCredential, laptopToken).awaitWelcome()
	startedCast(t, harness.do(t, http.MethodPost, "/me/casts", laptopToken, map[string]any{
		"toDeviceId": tv, "togetherCredential": opened.Body.MembershipCredential,
	}))
	handed := tvSocket.await(live.MessageReceive, func(live.Outbound) bool { return true }).Receive
	harness.dialTogetherSignedIn(t, handed.MembershipCredential, tvToken).awaitWelcome()
	phoneToken := harness.signInOn(t, "Safari on iPad")
	if sessions := harness.mine(t, phoneToken).Body.Sessions; len(sessions) != 1 ||
		sessions[0].DeviceName != testDevice.Name {
		t.Errorf("the phone's sessions are %+v; want the one on %q, the laptop casting", sessions, testDevice.Name)
	}
}

// signInOn signs the owner in on a device of its own name, and returns the session's token.
func (harness testHarness) signInOn(t *testing.T, deviceName string) string {
	t.Helper()
	signedIn := harness.do(t, http.MethodPost, "/session", "", map[string]any{
		"name": "owner", "password": "owner-password", "device": map[string]any{"name": deviceName, "platform": "web"},
	})
	token, _ := readSignIn(t, signedIn)
	return token
}

// The host's other device is told it may take over the cast the session sends, a move then asking for
// takeOverCast, and the cast is not named as one the move ends; with no cast, there is none to take
// over (D875 §20, §7 item 2).
func TestTogether_TheHostsOtherDeviceIsToldItMayTakeOverTheSessionsCast(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	opened := harness.openTogether(t, admin)
	harness.dialTogetherSignedIn(t, opened.Body.MembershipCredential, admin).awaitWelcome()
	phone := harness.signIn(t, "owner", "owner-password")
	if before := harness.mine(t, phone).Body.Sessions; len(before) != 1 || before[0].CanTakeOverCast {
		t.Errorf("with no cast, the phone's sessions are %+v; want one, with no cast to take over", before)
	}
	guest := harness.guestReceiverFor(t, admin, "the TV").Body
	harness.dialLive(t, guest.Token).awaitConnected()
	startedCast(t, harness.do(t, http.MethodPost, "/me/casts", admin, map[string]any{
		"toDeviceId": guest.DeviceID, "togetherCredential": opened.Body.MembershipCredential,
	}))
	after := harness.mine(t, phone).Body.Sessions
	if len(after) != 1 || !after[0].CanTakeOverCast || len(after[0].CastsEnding) != 0 {
		t.Errorf("with the host's cast to the TV, the phone's sessions are %+v; want one whose cast it may "+
			"take over, ending none", after)
	}
}
