// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"testing"
)

// A cast by a person in no Watch Together session plays at home, in the own session of the device it
// was sent from, beside that device's own player (D841 §1): its receiver standing ready takes no film
// off that player, and its end lets its devices go, the session and its player playing on.
func TestCast_PlaysAtHomeAndItsEndLeavesTheSessionOn(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	own := ownOf(t, stage.hub, alone, castingFrom(alone))
	tabBox := &inbox{}
	tab, err := stage.hub.Attach(t.Context(), Inbound{Credential: own.MembershipCredential, Role: RoleVideo},
		&SignedIn{Person: alone, DeviceID: castingFrom(alone)}, testTuning, tabBox.send)
	if err != nil {
		t.Fatal(err)
	}
	stage.command(t, tab, CommandChangeItem, 7)
	stage.ready(t, tab, false)
	cast, err := stage.hub.OpenCast(t.Context(), alone, "", castingFrom(alone), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	if sessionID, _, isMember := stage.hub.MemberOf(cast.ReceiverCredential); !isMember ||
		sessionID != own.SessionID || cast.TogetherSessionID != 0 {
		t.Fatalf("the cast is in session %d (%v), Watch Together's %d; want its sender device's own, %d, alone",
			sessionID, isMember, cast.TogetherSessionID, own.SessionID)
	}
	_, receiverBox := stage.attach(t, cast.ReceiverCredential, RoleVideo)
	if err = stage.hub.CastReady(cast.CastID, alone.UserID); err != nil {
		t.Fatal(err)
	}
	if film := stage.filmOn(own.SessionID); film != 7 {
		t.Errorf("the cast standing ready left film %d on; want the device's player's, 7", film)
	}
	if err = stage.hub.EndCast(t.Context(), cast.CastID, alone.UserID, CastStopped); err != nil {
		t.Fatal(err)
	}
	if count := receiverBox.count(MessageEnded); count != 1 {
		t.Errorf("the receiver was told %d ends; want one, the cast's", count)
	}
	if count := tabBox.count(MessageEnded); count != 0 {
		t.Errorf("the device's own player was told %d ends; want none, its session on", count)
	}
	if again := ownOf(t, stage.hub, alone, castingFrom(alone)); again.SessionID != own.SessionID ||
		stage.groupStateOf(own.SessionID) != GroupPlaying {
		t.Errorf("after the cast's end the device's own session is %d, %q; want %d, playing on",
			again.SessionID, stage.groupStateOf(own.SessionID), own.SessionID)
	}
}

// A cast from a page with no registered device, and no Watch Together part to play in, has no home
// and is refused (D841 §1).
func TestCast_FromNoDeviceAndNoPartIsRefused(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	if _, err := stage.hub.OpenCast(t.Context(), alone, "", 0, 0, 0); !errors.Is(err, ErrNoOwnDevice) {
		t.Errorf("a cast from no device = %v; want ErrNoOwnDevice", err)
	}
}

// A home cast's receiver is a contender like any player of the session's film: the device's own
// player going hands it the lead and the cast plays on, where with no contender left the session is
// held paused (D841 §2).
func TestCast_AtHomePlaysOnAsTheDevicesOwnPlayerGoes(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	own := ownOf(t, stage.hub, alone, castingFrom(alone))
	tab, err := stage.hub.Attach(t.Context(), Inbound{Credential: own.MembershipCredential, Role: RoleVideo},
		&SignedIn{Person: alone, DeviceID: castingFrom(alone)}, testTuning, (&inbox{}).send)
	if err != nil {
		t.Fatal(err)
	}
	stage.command(t, tab, CommandChangeItem, 7)
	stage.ready(t, tab, false)
	cast, err := stage.hub.OpenCast(t.Context(), alone, "", castingFrom(alone), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	receiver, _ := stage.attach(t, cast.ReceiverCredential, RoleVideo)
	if err = stage.hub.CastReady(cast.CastID, alone.UserID); err != nil {
		t.Fatal(err)
	}
	stage.ready(t, receiver, false)
	stage.hub.Detach(t.Context(), tab, GoneClosed)
	if state := stage.groupStateOf(own.SessionID); state != GroupPlaying {
		t.Errorf("the device's own player gone, the home is %q; want the cast playing on", state)
	}
	stage.hub.Detach(t.Context(), receiver, GoneClosed)
	if state := stage.groupStateOf(own.SessionID); state != GroupPaused {
		t.Errorf("every player gone, the home is %q; want it held paused", state)
	}
}

// A device taken over while its cast is starting loses that cast: the cast names the own session it
// was asked from, and one its device no longer has, moved to the device that took it over, is
// refused as changed, the take over winning (D875 §17). One its device still has opens.
func TestCast_FromAnOwnSessionTakenOverWhileItStartedIsRefused(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	own := ownOf(t, stage.hub, alone, castingFrom(alone))
	if _, err := stage.hub.OpenCast(t.Context(), alone, "", castingFrom(alone), 0, own.SessionID); err != nil {
		t.Fatalf("a cast from the device's own session was refused: %v", err)
	}
	if _, err := stage.hub.HostHere(t.Context(), HereAsk{
		Move: MoveHere, SessionID: own.SessionID, UserID: alone.UserID, DeviceID: 8, ToDevice: "Phone",
	}); err != nil {
		t.Fatal(err)
	}
	_, err := stage.hub.OpenCast(t.Context(), alone, "", castingFrom(alone), 0, own.SessionID)
	if !errors.Is(err, ErrChanged) {
		t.Errorf("a cast from an own session taken over meanwhile was answered %v; want %v", err, ErrChanged)
	}
}
