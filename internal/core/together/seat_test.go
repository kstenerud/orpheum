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

// A signed-in guest's device off their seat joins nothing by a link (D867 §14): not another session,
// which would take their place from the seat, and not their own place's link, which would move it there
// by link; a seat is taken by account (GuestHere). Once it has taken the seat, the device it was on is
// the one refused.
func TestJoin_RefusesASignedInGuestsDeviceOffTheirSeat(t *testing.T) {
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
	if _, err = stage.hub.Join(t.Context(), own.Secret, "", offSeat,
		Leaving{ShouldMoveHere: true}); !errors.Is(err, ErrSeatElsewhere) {
		t.Errorf("the other device moving the place by its link = %v; want ErrSeatElsewhere", err)
	}
	other := stage.anotherSessionsLink(t)
	if _, err = stage.hub.Join(t.Context(), other, partner.Name, offSeat,
		Leaving{ShouldLeave: true}); !errors.Is(err, ErrSeatElsewhere) {
		t.Errorf("the other device joining another session = %v; want ErrSeatElsewhere", err)
	}
	if _, _, err = stage.hub.GuestHere(t.Context(), HereAsk{
		SessionID: stage.opened.SessionID, UserID: partner.UserID, DeviceID: otherDeviceOf(partner),
	}); err != nil {
		t.Fatal(err)
	}
	if _, err = stage.hub.Join(t.Context(), other, partner.Name, joiningFrom(partner),
		Leaving{ShouldLeave: true}); !errors.Is(err, ErrSeatElsewhere) {
		t.Errorf("the device the seat was taken from joining = %v; want ErrSeatElsewhere", err)
	}
	if _, err = stage.hub.Join(t.Context(), other, partner.Name, offSeat, Leaving{ShouldLeave: true}); err != nil {
		t.Errorf("the seat's device joining another session = %v; want it joined", err)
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
