// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"slices"
	"testing"
)

// hostedOnThePhone is device 7's own session opened to others, a guest attached, moved by Host here
// to the phone, device 8, whose player attached by the credential it was given.
type hostedOnThePhone struct {
	ownStage
	started  Opened
	guest    Joined
	guestBox *inbox
	phoneBox *inbox
}

// hostOnThePhone opens device 7's own session, admits a guest and moves the session to device 8 by
// Host here, as a phone that opened the session's link and took hosting over.
func hostOnThePhone(t *testing.T) hostedOnThePhone {
	t.Helper()
	stage := hostedOnThePhone{ownStage: ownPlaying(t, 7), guestBox: &inbox{}, phoneBox: &inbox{}}
	stage.started = startOn(t, stage.hub, stage.owner, 7)
	link, err := stage.hub.AddLink(t.Context(), stage.started.SessionID, stage.owner.UserID, "a friend", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	if stage.guest, err = stage.hub.Join(t.Context(), link.Secret, "Kim", nil, Leaving{}); err != nil {
		t.Fatal(err)
	}
	if _, err = stage.hub.Attach(t.Context(), Inbound{Credential: stage.guest.MembershipCredential, Role: RoleVideo},
		nil, testTuning, stage.guestBox.send); err != nil {
		t.Fatal(err)
	}
	hosted, err := stage.hub.HostHere(t.Context(), HereAsk{
		Move: MoveHere, SessionID: stage.started.SessionID, UserID: stage.owner.UserID, DeviceID: 8, ToDevice: "Phone",
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = stage.hub.Attach(t.Context(), Inbound{Credential: hosted.Credential, Role: RoleVideo},
		&SignedIn{Person: stage.owner, DeviceID: 8}, testTuning, stage.phoneBox.send); err != nil {
		t.Fatal(err)
	}
	return stage
}

// isMine is whether the host's sessions, as Mine lists them, hold sessionID.
func (stage hostedOnThePhone) isMine(t *testing.T, sessionID int64) bool {
	t.Helper()
	mine, err := stage.hub.Mine(t.Context(), stage.owner.UserID, 0)
	if err != nil {
		t.Fatal(err)
	}
	for _, each := range mine {
		if each.SessionID == sessionID {
			return true
		}
	}
	return false
}

// The device hosting a Watch Together session removed, signed out on itself, ends the session, every
// device in it told the host ended it, as when the host ends it (D877). It stayed hosted on the phone
// that no longer was, and the host's browser offered only Take back (staging, 2026-12-28).
func TestDevicesSignedOut_EndsTheSessionTheSignedOutDeviceHosts(t *testing.T) {
	t.Parallel()
	stage := hostOnThePhone(t)
	var toldChanged []int64
	stage.hub.OnPartChanged(func(userID int64) { toldChanged = append(toldChanged, userID) })
	stage.hub.DevicesSignedOut(t.Context(), stage.owner.UserID, []int64{8})
	if !slices.Contains(toldChanged, stage.owner.UserID) {
		t.Errorf("parts told changed for %v; want the host's, so their browser reads the session gone", toldChanged)
	}
	if told := stage.guestBox.last(MessageEnded); told.Reason != "hostEnded" {
		t.Errorf("the guest was told %q; want hostEnded", told.Reason)
	}
	if told := stage.phoneBox.last(MessageEnded); told.Reason != "hostEnded" {
		t.Errorf("the phone was told %q; want hostEnded", told.Reason)
	}
	if _, _, isMember := stage.hub.MemberOf(stage.guest.MembershipCredential); isMember {
		t.Error("the guest's credential still admits; want the session ended")
	}
	if stage.isMine(t, stage.started.SessionID) {
		t.Error("the host's sessions still list the session; want it ended")
	}
}

// Another of the host's devices removed, the one the session moved from among them, or the hosting
// device of someone else's, leaves the session on: it is the hosting device's alone that ends it.
func TestDevicesSignedOut_LeavesASessionHostedOnAnotherDevice(t *testing.T) {
	t.Parallel()
	stage := hostOnThePhone(t)
	stage.hub.DevicesSignedOut(t.Context(), stage.owner.UserID, []int64{7, 9})
	stage.hub.DevicesSignedOut(t.Context(), stage.owner.UserID+1000, []int64{8})
	if count := stage.guestBox.count(MessageEnded); count != 0 {
		t.Errorf("the guest was told %d ends, the last %q; want none", count, stage.guestBox.last(MessageEnded).Reason)
	}
	if count := stage.phoneBox.count(MessageEnded); count != 0 {
		t.Errorf("the phone was told %d ends; want none", count)
	}
	if _, _, isMember := stage.hub.MemberOf(stage.guest.MembershipCredential); !isMember {
		t.Error("the guest's credential admits nothing; want the session on")
	}
	if !stage.isMine(t, stage.started.SessionID) {
		t.Error("the host's sessions no longer list the session; want it on")
	}
}
