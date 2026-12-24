// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"testing"
)

// ownOf opens deviceID's own session for person, failing the test on an error.
func ownOf(t *testing.T, hub *Hub, person Person, deviceID int64) Opened {
	t.Helper()
	opened, err := hub.OpenOwn(t.Context(), person, deviceID)
	if err != nil {
		t.Fatal(err)
	}
	return opened
}

// A device's own session is found again by its registered id (D771 §8): a page loaded again, or a
// tab beside it (D829 §3), has the same session, each by a credential of its own that attaches.
func TestOwn_ADeviceFindsItsSessionAgainByItsRegisteredId(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	first := ownOf(t, stage.hub, stage.owner, 7)
	again := ownOf(t, stage.hub, stage.owner, 7)
	if again.SessionID != first.SessionID {
		t.Errorf("the device's second open = session %d; want its first, %d", again.SessionID, first.SessionID)
	}
	if again.MembershipCredential == first.MembershipCredential {
		t.Error("the device's second open had the first's credential; want one of its own")
	}
	signedIn := &SignedIn{Person: stage.owner, DeviceID: 7}
	credentials := map[string]string{"first": first.MembershipCredential, "again": again.MembershipCredential}
	for name, credential := range credentials {
		attached, err := stage.hub.Attach(t.Context(),
			Inbound{Credential: credential, Role: RoleBoth, CanSetRate: true}, signedIn, testTuning, (&inbox{}).send)
		if err != nil || attached.SessionID != first.SessionID {
			t.Errorf("the %s credential attached to %d, %v; want session %d",
				name, attached.SessionID, err, first.SessionID)
		}
	}
	if _, err := stage.hub.OpenOwn(t.Context(), stage.owner, 0); !errors.Is(err, ErrNoOwnDevice) {
		t.Errorf("a device with no registered id: OpenOwn = %v; want ErrNoOwnDevice (D829 §2)", err)
	}
}

// Each device a person controls runs its own session (D771 §1): their TV's and their computer's are
// two, and a device later signed in as someone else has a new one, not the other person's.
func TestOwn_EachDeviceOfAPersonHasItsOwn(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	television := ownOf(t, stage.hub, stage.owner, 7)
	computer := ownOf(t, stage.hub, stage.owner, 8)
	if television.SessionID == computer.SessionID {
		t.Errorf("two devices of one person share session %d; want one each", television.SessionID)
	}
	partner := Person{UserID: 2, Name: "partner"}
	theirs := ownOf(t, stage.hub, partner, 7)
	if theirs.SessionID == television.SessionID {
		t.Error("the device signed in as another person kept the first person's own session")
	}
	if _, isViewer := stage.hub.ViewerOf(television.MembershipCredential); isViewer {
		t.Error("the first person's credential still names a viewer of the device's session")
	}
	if _, _, isMember := stage.hub.MemberOf(television.MembershipCredential); isMember {
		t.Error("the first person's credential still names a member after the device became another's")
	}
}

// A device's own session is no party (isParty): no membership of its person's, no place of theirs,
// and no host's management finds it, so their Watch Together session is had back as before and
// starting one leaves the device's own alone (D829 §11).
func TestOwn_IsNoPlaceOfThePerson(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	own := ownOf(t, stage.hub, stage.owner, 7)
	mine, err := stage.hub.Mine(t.Context(), stage.owner.UserID)
	if err != nil {
		t.Fatal(err)
	}
	for _, each := range mine {
		if each.SessionID == own.SessionID {
			t.Errorf("Mine lists the device's own session %d as a membership", own.SessionID)
		}
	}
	if err = stage.hub.End(t.Context(), own.SessionID, stage.owner.UserID); !errors.Is(err, ErrNoSession) {
		t.Errorf("End of the device's own session = %v; want ErrNoSession, it is no hosted party", err)
	}
	_, err = stage.hub.AddLink(t.Context(), own.SessionID, stage.owner.UserID, "a friend", testOrigin)
	if !errors.Is(err, ErrNoSession) {
		t.Errorf("a link to the device's own session = %v; want ErrNoSession", err)
	}
	if _, err = stage.hub.Open(t.Context(), stage.owner); err != nil {
		t.Fatal(err)
	}
	if again := ownOf(t, stage.hub, stage.owner, 7); again.SessionID != own.SessionID {
		t.Errorf("after a Watch Together start the device's own session is %d; want it kept, %d",
			again.SessionID, own.SessionID)
	}
}

// Opening a device's own session, attaching to it and its ending as another person's change no
// person's part: their pages' Watch Together part stays as it was.
func TestOwn_ChangesNoPartTold(t *testing.T) {
	t.Parallel()
	heard := newPartsHeard()
	owner := Person{UserID: 1, Name: "owner"}
	own := ownOf(t, heard.hub, owner, 7)
	if _, err := heard.hub.Attach(t.Context(),
		Inbound{Credential: own.MembershipCredential, Role: RoleBoth, CanSetRate: true},
		&SignedIn{Person: owner, DeviceID: 7}, testTuning, (&inbox{}).send); err != nil {
		t.Fatal(err)
	}
	ownOf(t, heard.hub, Person{UserID: 2, Name: "partner"}, 7)
	heard.expect(t, "a device's own session opened, attached to and ended")
}
