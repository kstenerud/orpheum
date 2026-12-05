// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/coder/websocket/wsjson"

	"github.com/kstenerud/orpheum/internal/core/live"
)

// awaitSignedOut reads until the socket is told its sign-in ended, and then until the server closes
// it: no message, however long, is left to be read after it (D621).
func (opened liveSocket) awaitSignedOut() {
	opened.t.Helper()
	opened.await(live.MessageSignedOut, func(live.Outbound) bool { return true })
	ctx, cancel := context.WithTimeout(opened.t.Context(), 5*time.Second)
	defer cancel()
	for {
		var message live.Outbound
		err := wsjson.Read(ctx, opened.connection, &message)
		if err == nil {
			continue
		}
		if errors.Is(err, context.DeadlineExceeded) || ctx.Err() != nil {
			opened.t.Fatalf("the signed-out socket was left open: %v", err)
		}
		return
	}
}

// A password changed on one device ends the person's other sessions, and the live socket of each is
// told so and closed at once, as a removed device's is; the session that changed it keeps its own
// (D621; S40).
func TestLive_AChangedPasswordSignsTheOtherSessionsLiveSocketsOut(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	phone, tv := harness.thisDevice(t, phoneToken), harness.thisDevice(t, tvToken)
	phoneSocket, tvSocket := harness.dialLive(t, phoneToken), harness.dialLive(t, tvToken)
	tvSocket.awaitDevices(phone, tv)
	if changed := harness.do(t, http.MethodPut, "/me/password", phoneToken, map[string]string{
		"currentPassword": "owner-password", "newPassword": "owner-new-password",
	}); changed.status/100 != 2 {
		t.Fatalf("PUT /me/password = %d %s", changed.status, changed.body)
	}
	tvSocket.awaitSignedOut()
	phoneSocket.awaitConnected() // the session that changed it is not signed out
}

// Signing out elsewhere tells each other session's live socket its sign-in ended, and closes it.
func TestLive_SigningOutElsewhereSignsTheOtherSessionsLiveSocketsOut(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	phone, tv := harness.thisDevice(t, phoneToken), harness.thisDevice(t, tvToken)
	phoneSocket, tvSocket := harness.dialLive(t, phoneToken), harness.dialLive(t, tvToken)
	tvSocket.awaitDevices(phone, tv)
	if out := harness.do(t, http.MethodPost, "/me/devices/sign-out-elsewhere", phoneToken, nil); out.status/100 != 2 {
		t.Fatalf("POST /me/devices/sign-out-elsewhere = %d %s", out.status, out.body)
	}
	tvSocket.awaitSignedOut()
	phoneSocket.awaitConnected()
}

// A session signed out ends its own live socket too, on every tab it is open in.
func TestLive_ASignOutSignsItsOwnLiveSocketOut(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	harness.createAdminAndSignIn(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	tv := harness.thisDevice(t, tvToken)
	tvSocket := harness.dialLive(t, tvToken)
	tvSocket.awaitDevices(tv)
	if out := harness.do(t, http.MethodDelete, "/session", tvToken, nil); out.status != http.StatusNoContent {
		t.Fatalf("DELETE /session = %d %s", out.status, out.body)
	}
	tvSocket.awaitSignedOut()
}

// A person removed by an admin has each live socket told its sign-in ended, and closed.
func TestLive_ARemovedPersonsLiveSocketsAreSignedOut(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	partner := harness.signInPartner(t)
	partnerDevice := harness.thisDevice(t, partner)
	partnerSocket := harness.dialLive(t, partner)
	partnerSocket.awaitDevices(partnerDevice)
	if removed := harness.do(t, http.MethodDelete, "/users/2", admin, nil); removed.status != http.StatusNoContent {
		t.Fatalf("DELETE /users/2 = %d %s", removed.status, removed.body)
	}
	partnerSocket.awaitSignedOut()
}
