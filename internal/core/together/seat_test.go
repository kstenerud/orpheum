// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"testing"
)

// otherDeviceOf is a registered device of person's other than the one they join from (joiningFrom).
func otherDeviceOf(person Person) int64 {
	return castingFrom(person) + 50
}

// A signed-in guest's device off their seat starts no session (D867 §14): it would take their place
// from the device it is on. The seat's own device may, and leaves the place as before.
func TestOpen_RefusesASignedInGuestsDeviceOffTheirSeat(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	partner := Person{UserID: 2, Name: "partner"}
	joined := stage.joinSignedIn(t, &partner)
	if _, err := stage.hub.Open(t.Context(), partner, otherDeviceOf(partner)); !errors.Is(err, ErrSeatElsewhere) {
		t.Fatalf("the guest's other device opening a session = %v; want ErrSeatElsewhere", err)
	}
	if _, _, isMember := stage.hub.MemberOf(joined.MembershipCredential); !isMember {
		t.Fatal("the refused open took the guest's place from their seat")
	}
	if _, err := stage.hub.Open(t.Context(), partner, castingFrom(partner)); err != nil {
		t.Errorf("the guest's seat opening a session = %v; want it opened", err)
	}
	if _, err := stage.hub.Open(t.Context(), stage.owner, otherDeviceOf(stage.owner)); err != nil {
		t.Errorf("a host opening a session on another device = %v; want it opened: a host has no seat", err)
	}
}

// A signed-in guest's device off their seat is asked one question by a link, and its answer takes the
// seat (D869, amending D867 §14): their own place's link asks to move the place here, and another
// session's asks to leave the session they are in; each refused until answered, and then joined, the
// device the seat was on refused from then on.
func TestJoin_ASignedInGuestsDeviceOffTheirSeatTakesItByTheLinksOneQuestion(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	partner := Person{UserID: 2, Name: "partner"}
	own, err := stage.hub.AddLink(t.Context(), stage.opened.SessionID, stage.owner.UserID, "my partner", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = stage.hub.Join(t.Context(), own.Secret, partner.Name, joiningFrom(partner), Leaving{}); err != nil {
		t.Fatal(err)
	}
	offSeat := &SignedIn{Person: partner, DeviceID: otherDeviceOf(partner)}
	if _, err = stage.hub.Join(t.Context(), own.Secret, "", offSeat, Leaving{}); !errors.Is(err, ErrPlaceElsewhere) {
		t.Fatalf("the other device opening its own place's link = %v; want ErrPlaceElsewhere, its one question", err)
	}
	if _, err = stage.hub.Join(t.Context(), own.Secret, "", offSeat, Leaving{ShouldMoveHere: true}); err != nil {
		t.Fatalf("the other device moving the place here by its link = %v; want it moved", err)
	}
	if _, err = stage.hub.Open(t.Context(), partner, castingFrom(partner)); !errors.Is(err, ErrSeatElsewhere) {
		t.Errorf("the device the place moved from opening a session = %v; want ErrSeatElsewhere: the seat moved", err)
	}
	other := stage.anotherSessionsLink(t)
	_, err = stage.hub.Join(t.Context(), other, partner.Name, joiningFrom(partner), Leaving{})
	if refused, isAsked := errors.AsType[*InAnotherSessionError](err); !isAsked || refused.IsHost {
		t.Fatalf("the device the seat was taken from joining another session = %v; want it asked to leave", err)
	}
	if _, err = stage.hub.Join(t.Context(), other, partner.Name, joiningFrom(partner),
		Leaving{ShouldLeave: true}); err != nil {
		t.Errorf("the device the seat was taken from, told to leave, joining = %v; want it joined", err)
	}
	if _, err = stage.hub.Open(t.Context(), partner, offSeat.DeviceID); !errors.Is(err, ErrSeatElsewhere) {
		t.Errorf("the device whose session was left opening a session = %v; want ErrSeatElsewhere", err)
	}
}

// anotherSessionsLink is the secret of a link to a session someone else hosts.
func (stage sessionStage) anotherSessionsLink(t *testing.T) string {
	t.Helper()
	someone := Person{UserID: 3, Name: "someone"}
	opened, err := stage.hub.Open(t.Context(), someone, 0)
	if err != nil {
		t.Fatal(err)
	}
	made, err := stage.hub.AddLink(t.Context(), opened.SessionID, someone.UserID, "a friend", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	return made.Secret
}

// A guest's part on no device of theirs is had back by the device that asks (Mine), which is its seat
// from now (D867 §14): the device it was on before is the one off it.
func TestMine_TheDeviceThatHasBackAPartOnNoDeviceIsItsSeat(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	partner := Person{UserID: 2, Name: "partner"}
	joined := stage.joinSignedIn(t, &partner)
	stage.hub.mutex.Lock()
	stage.hub.sessions[stage.opened.SessionID].members[joined.MemberID].credentials = nil
	stage.hub.mutex.Unlock()
	if _, err := stage.hub.Mine(t.Context(), partner.UserID, otherDeviceOf(partner)); err != nil {
		t.Fatal(err)
	}
	if _, err := stage.hub.Open(t.Context(), partner, castingFrom(partner)); !errors.Is(err, ErrSeatElsewhere) {
		t.Errorf("the device the part was on opening a session = %v; want ErrSeatElsewhere", err)
	}
}
