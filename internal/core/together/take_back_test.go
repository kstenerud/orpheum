// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"testing"
)

// A device a guest's place moved away from takes it back by the credential the move cut off, whether
// it is signed in or not and whoever holds the place now; the device it leaves may take it back in
// turn, and a credential takes it back once (D870).
func TestTakeBack_TheDeviceAPlaceMovedAwayFromTakesItBackSignedInOrNot(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	partner := Person{UserID: 2, Name: "partner"}
	link, err := stage.hub.AddLink(t.Context(), stage.opened.SessionID, stage.owner.UserID, "my partner", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	phone, err := stage.hub.Join(t.Context(), link.Secret, partner.Name, joiningFrom(partner), Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	browser, err := stage.hub.Join(t.Context(), link.Secret, "", nil, Leaving{ShouldMoveHere: true})
	if err != nil {
		t.Fatalf("a browser not signed in moving the place by its link = %v; want it moved", err)
	}
	if places := stage.placesOf(partner); places != 0 {
		t.Fatalf("the partner's places after the move to a browser not signed in = %d; want 0", places)
	}
	back, err := stage.hub.TakeBack(t.Context(), phone.MembershipCredential, joiningFrom(partner), nil)
	if err != nil {
		t.Fatalf("the signed-in phone taking the place back = %v; want it back", err)
	}
	if back.MemberID != phone.MemberID || stage.placesOf(partner) != 1 {
		t.Errorf("taken back as member %d with %d places of the partner's; want member %d, theirs again",
			back.MemberID, stage.placesOf(partner), phone.MemberID)
	}
	if !stage.admits(back.MembershipCredential) || stage.admits(browser.MembershipCredential) {
		t.Errorf("the phone's new credential admits: %v, the browser's: %v; want the phone's alone",
			stage.admits(back.MembershipCredential), stage.admits(browser.MembershipCredential))
	}
	if _, err = stage.hub.TakeBack(t.Context(), phone.MembershipCredential, joiningFrom(partner), nil); !errors.Is(
		err, ErrNoMember) {
		t.Errorf("the phone's old credential taking it back again = %v; want ErrNoMember: once", err)
	}
	if _, err = stage.hub.TakeBack(t.Context(), browser.MembershipCredential, nil, nil); err != nil {
		t.Errorf("the browser taking it back in turn = %v; want it back", err)
	}
	if _, err = stage.hub.TakeBack(t.Context(), "never a credential", nil, nil); !errors.Is(err, ErrNoMember) {
		t.Errorf("a credential no place was taken from = %v; want ErrNoMember", err)
	}
}

// placesOf is how many places in a session person holds.
func (stage sessionStage) placesOf(person Person) int {
	stage.hub.mutex.Lock()
	defer stage.hub.mutex.Unlock()
	return len(stage.hub.placesOf(&person, "", 0))
}

// admits is whether credential admits its device to a session's place.
func (stage sessionStage) admits(credential string) bool {
	stage.hub.mutex.Lock()
	defer stage.hub.mutex.Unlock()
	_, held := stage.hub.memberByCredential(credential)
	return held != nil
}
