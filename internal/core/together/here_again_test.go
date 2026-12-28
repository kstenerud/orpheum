// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"testing"

	discoverylink "github.com/kstenerud/orpheum/discovery/link"
)

// A host's device the session moved away from, moving it back by the credential it held, holds it by
// that credential again, nothing new made; a credential it was never taken from makes a new one
// (D871 §2).
func TestHostHere_BindsTheCredentialTheDeviceHeldAgain(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	held := stage.opened.MembershipCredential
	ask := HereAsk{Move: MoveHere, SessionID: stage.opened.SessionID, UserID: stage.owner.UserID}
	if _, err := stage.hub.HostHere(t.Context(), ask); err != nil {
		t.Fatal(err)
	}
	ask.HeldCredential = held
	back, err := stage.hub.HostHere(t.Context(), ask)
	if err != nil {
		t.Fatal(err)
	}
	if back.Credential != held || !stage.admits(held) {
		t.Errorf("moved back with the credential held before: %v, admitting: %v; want both",
			back.Credential == held, stage.admits(held))
	}
	ask.HeldCredential = "never a credential"
	other, err := stage.hub.HostHere(t.Context(), ask)
	if err != nil {
		t.Fatal(err)
	}
	if other.Credential == ask.HeldCredential || other.Credential == held {
		t.Error("a credential the session was never taken from was bound; want a new one made")
	}
}

// A signed-in guest's device their place moved away from, moving it back by the credential it held,
// holds it by that credential and its locator again, and is given no locator (D871 §2, §3).
func TestGuestHere_BindsTheCredentialTheDeviceHeldAgain(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	partner := Person{UserID: 2, Name: "partner"}
	phone := stage.joinSignedIn(t, &partner)
	ask := HereAsk{Move: MoveHere, SessionID: stage.opened.SessionID, UserID: partner.UserID, DeviceID: 7}
	if _, _, err := stage.hub.GuestHere(t.Context(), ask); err != nil {
		t.Fatal(err)
	}
	ask.DeviceID, ask.HeldCredential = castingFrom(partner), phone.MembershipCredential
	back, _, err := stage.hub.GuestHere(t.Context(), ask)
	if err != nil {
		t.Fatal(err)
	}
	if back.MembershipCredential != phone.MembershipCredential || back.Locator != "" {
		t.Errorf("moved back with the credential held before: %v, locator %q; want the same, no locator",
			back.MembershipCredential == phone.MembershipCredential, back.Locator)
	}
	if _, memberID, isFound := stage.hub.MemberOfLocator(discoverylink.LocatorHash(phone.Locator)); !isFound ||
		memberID != phone.MemberID {
		t.Errorf("the phone's locator after moving back finds member %d (%v); want %d",
			memberID, isFound, phone.MemberID)
	}
}
