// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"fmt"
	"net/http"
	"testing"
)

// A session moved to the phone, which then signs out, ends: the guest is told the host ended it, and
// the browser it moved from no longer lists it (D877). It stayed hosted on the phone, gone, and the
// browser offered only Take back (staging, 2026-12-28).
func TestTogether_TheHostingDeviceSigningOutEndsTheSession(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	browser := harness.createAdminAndSignIn(t)
	phone := harness.signIn(t, "owner", "owner-password")
	opened := harness.openTogether(t, browser)
	guest := harness.joinByLink(t, browser, opened.Body.SessionID, "a friend", "Kim")
	guestSocket := harness.dialTogether(t, guest.Body.MembershipCredential)
	guestSocket.awaitWelcome()
	took := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/host-here", opened.Body.SessionID), phone,
		map[string]any{"move": "moveHere"})
	if took.status != http.StatusOK {
		t.Fatalf("the phone's take over = %d %s", took.status, took.body)
	}
	if out := harness.do(t, http.MethodDelete, "/session", phone, nil); out.status/100 != 2 {
		t.Fatalf("the phone's sign-out = %d %s", out.status, out.body)
	}
	if reason := guestSocket.awaitEnded(); reason != "hostEnded" {
		t.Errorf("the guest was told the session ended %q; want hostEnded", reason)
	}
	for _, each := range harness.mine(t, browser).Body.Sessions {
		if each.SessionID == opened.Body.SessionID {
			t.Errorf("the browser still lists the session, %+v; want it ended", each)
		}
	}
}
