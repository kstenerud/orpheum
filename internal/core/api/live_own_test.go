// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/live"
)

// awaitOwnSession reads until the connection is handed its device's own session.
func (opened liveSocket) awaitOwnSession() live.OwnSession {
	opened.t.Helper()
	handed := opened.await(live.MessageOwnSession,
		func(message live.Outbound) bool { return message.OwnSession != nil })
	return *handed.OwnSession
}

// A signed-in device's live connection opens its own play session and hands it a credential for it
// (D771 §1, D829 §1), which attaches the device's page to it on the session socket, signed in as the
// device; the credential is never logged.
func TestLiveSocket_OpensTheDevicesOwnSessionAndSaysItsCredential(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	token := harness.createAdminAndSignIn(t)
	own := harness.dialLive(t, token).awaitOwnSession()
	if own.SessionID == 0 || own.MembershipCredential == "" {
		t.Fatalf("the device was handed %+v; want its own session and a credential for it", own)
	}
	welcome := harness.dialTogetherSignedIn(t, own.MembershipCredential, token).awaitWelcome()
	if welcome.SessionID != own.SessionID {
		t.Errorf("the own session's credential attached to session %d; want %d", welcome.SessionID, own.SessionID)
	}
	harness.logs.AwaitEvent(t, "ownSessionOpened")
	if strings.Contains(harness.logs.String(), own.MembershipCredential) {
		t.Error("the own session's credential was logged")
	}
}

// A device's own session is found again by its id (D771 §8): a second connection of the device, a tab
// beside it or the page loaded again, has the same session, by a credential of its own (D829 §3),
// and another device of the person's has another.
func TestLiveSocket_AgainFindsTheSameOwnSession(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	first := harness.dialLive(t, phoneToken).awaitOwnSession()
	again := harness.dialLive(t, phoneToken).awaitOwnSession()
	if again.SessionID != first.SessionID || again.MembershipCredential == first.MembershipCredential {
		t.Errorf("the device's second connection was handed session %d; want its first, %d, "+
			"by a credential of its own", again.SessionID, first.SessionID)
	}
	tvToken := harness.signIn(t, "owner", "owner-password")
	if tv := harness.dialLive(t, tvToken).awaitOwnSession(); tv.SessionID == first.SessionID {
		t.Errorf("another device of the person's was handed the phone's own session, %d", tv.SessionID)
	}
}
