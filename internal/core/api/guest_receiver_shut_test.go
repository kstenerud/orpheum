// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"fmt"
	"testing"

	"github.com/coder/websocket"

	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// castOnReceiver is a cast castToReceiver started: its id, its castee's credential, and the sockets
// of its castee and its remote, each welcomed.
type castOnReceiver struct {
	castID         int64
	credential     string
	castee, remote socket
}

// castToReceiver starts a cast from the phone to the receiver signed in by receiverToken as
// receiverDeviceID, whose live socket receiverLive is connected, its castee attached to the cast's
// session as the device playing it and the phone's remote as its panel.
func (harness testHarness) castToReceiver(
	t *testing.T, phoneToken, receiverToken string, receiverDeviceID int64, receiverLive liveSocket,
) castOnReceiver {
	t.Helper()
	started := startedCast(t, harness.startCast(t, phoneToken, receiverDeviceID, 0))
	received := receiverLive.await(live.MessageReceive, func(each live.Outbound) bool {
		return each.Receive.CastID == started.CastID
	}).Receive
	castee := harness.dialTogetherSignedIn(t, received.MembershipCredential, receiverToken)
	castee.awaitWelcome()
	remote := harness.dialCast(t, started.MembershipCredential, together.RolePanel)
	remote.awaitWelcome()
	return castOnReceiver{
		castID: started.CastID, credential: received.MembershipCredential, castee: castee, remote: remote,
	}
}

// dialGuestLive connects the guest receiver's live socket, and that of the phone that casts to it.
func (harness testHarness) dialGuestLive(t *testing.T, phoneToken, guestToken string) liveSocket {
	t.Helper()
	guestLive := harness.dialLive(t, guestToken)
	guestLive.awaitConnected()
	harness.dialLive(t, phoneToken).awaitDevices(harness.thisDevice(t, phoneToken))
	return guestLive
}

// A guest receiver whose cast's connection closes with a close frame, as a Chromecast's receiver page
// does when Chrome's own Stop shuts it down, ends its cast at once, stopped: its remote is told so, with
// no silence waited out (D826 §1).
func TestGuestReceiver_ItsConnectionShutCleanlyEndsItsCastAtOnceStopped(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	guest := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, phoneToken))).Body
	cast := harness.castToReceiver(t, phoneToken, guest.Token, guest.DeviceID,
		harness.dialGuestLive(t, phoneToken, guest.Token))
	if err := cast.castee.connection.Close(websocket.StatusGoingAway, ""); err != nil {
		t.Fatalf("the receiver page's close: %v", err)
	}
	if ended := cast.remote.awaitEndedMessage(); ended.Reason != together.CastStopped {
		t.Errorf("the remote's end, its guest receiver's page shut = %q; want %q", ended.Reason,
			together.CastStopped)
	}
	harness.logs.AwaitEvent(t, "castShut", fmt.Sprintf(`"castId":%d`, cast.castID))
}

// A guest receiver whose connection is lost with no close frame keeps its cast for the silence the hub
// waits out (CastSilentAfter), and its page connecting again within it plays on (D555 §3, D826 §1).
func TestGuestReceiver_ItsConnectionLostKeepsItsCast(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	guest := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, phoneToken))).Body
	cast := harness.castToReceiver(t, phoneToken, guest.Token, guest.DeviceID,
		harness.dialGuestLive(t, phoneToken, guest.Token))
	if err := cast.castee.connection.CloseNow(); err != nil {
		t.Fatalf("the receiver's connection lost: %v", err)
	}
	harness.logs.AwaitEvent(t, "deviceDisconnected", `"isGuestReceiver":true`)
	harness.dialTogetherSignedIn(t, cast.credential, guest.Token).awaitWelcome()
}

// A guest receiver whose page's script closes its connection, as the SDK gives up on a socket it heard
// nothing on and connects again, keeps its cast: only a page shut down, going away, ends it at once
// (D826 §1).
func TestGuestReceiver_ItsConnectionClosedByItsScriptKeepsItsCast(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	guest := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, phoneToken))).Body
	cast := harness.castToReceiver(t, phoneToken, guest.Token, guest.DeviceID,
		harness.dialGuestLive(t, phoneToken, guest.Token))
	if err := cast.castee.connection.Close(websocket.StatusNormalClosure, ""); err != nil {
		t.Fatalf("the receiver script's close: %v", err)
	}
	harness.logs.AwaitEvent(t, "deviceDisconnected", `"isGuestReceiver":true`)
	harness.dialTogetherSignedIn(t, cast.credential, guest.Token).awaitWelcome()
}

// A signed-in television's page that closes its connection cleanly, as a page loaded again does, keeps
// its cast, and is welcomed back to it: only a guest receiver's shut ends a cast (D826 §1).
func TestCast_ASignedInReceiversConnectionShutCleanlyKeepsItsCast(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	tv := harness.thisDevice(t, tvToken)
	tvLive := harness.dialLive(t, tvToken)
	tvLive.awaitDevices(tv)
	cast := harness.castToReceiver(t, phoneToken, tvToken, tv, tvLive)
	if err := cast.castee.connection.Close(websocket.StatusGoingAway, ""); err != nil {
		t.Fatalf("the television page's close: %v", err)
	}
	harness.logs.AwaitEvent(t, "deviceDisconnected", `"isGuestReceiver":false`)
	harness.dialTogetherSignedIn(t, cast.credential, tvToken).awaitWelcome()
}
