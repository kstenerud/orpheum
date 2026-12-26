// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"testing"
)

// startOn is Start pressed on deviceID, failing the test on an error.
func startOn(t *testing.T, hub *Hub, host Person, deviceID int64) Opened {
	t.Helper()
	opened, err := hub.Open(t.Context(), host, deviceID)
	if err != nil {
		t.Fatal(err)
	}
	return opened
}

// Start on a device opens that device's own session to others, what it plays playing on (D841 §1):
// its session, not a new one, and a party now, which Mine finds and a link admits into.
func TestOwnOpen_StartOpensTheDevicesOwnSessionAndItPlaysOn(t *testing.T) {
	t.Parallel()
	stage := ownPlaying(t, 7)
	started := startOn(t, stage.hub, stage.owner, 7)
	if started.SessionID != stage.own.SessionID {
		t.Fatalf("Start on device 7 opened session %d; want its own, %d", started.SessionID, stage.own.SessionID)
	}
	if film := stage.filmOn(started.SessionID); film != 7 {
		t.Errorf("the session opened has film %d on; want the one it played, 7", film)
	}
	mine, err := stage.hub.Mine(t.Context(), stage.owner.UserID, 0)
	if err != nil || len(mine) != 1 || mine[0].SessionID != started.SessionID {
		t.Errorf("Mine after Start = %+v, %v; want the opened session, %d", mine, err, started.SessionID)
	}
	if _, err = stage.hub.AddLink(t.Context(), started.SessionID, stage.owner.UserID, "a friend",
		testOrigin); err != nil {
		t.Errorf("a link into the opened session = %v; want one made", err)
	}
}

// A person has one session open to others (D842 §1): Start on their computer closes the one open
// on their television, which plays on alone, its own session still its device's.
func TestOwnOpen_StartOnAnotherDeviceClosesTheFirstsAndItPlaysOn(t *testing.T) {
	t.Parallel()
	stage := ownPlaying(t, 7)
	television := startOn(t, stage.hub, stage.owner, 7)
	computer := startOn(t, stage.hub, stage.owner, 8)
	if computer.SessionID == television.SessionID {
		t.Fatalf("Start on device 8 opened device 7's session %d; want device 8's own", computer.SessionID)
	}
	if err := stage.hub.End(t.Context(), television.SessionID, stage.owner.UserID); !errors.Is(err, ErrNoSession) {
		t.Errorf("End of the television's session after Start on the computer = %v; want ErrNoSession, "+
			"closed", err)
	}
	if again := ownOf(t, stage.hub, stage.owner, 7); again.SessionID != television.SessionID {
		t.Errorf("the television's own session is %d; want it kept, %d", again.SessionID, television.SessionID)
	}
	if film := stage.filmOn(television.SessionID); film != 7 {
		t.Errorf("the television's own session has film %d on; want it playing on, 7", film)
	}
	if kind := stage.box.last(MessageEnded).Type; kind == MessageEnded {
		t.Error("the television's player was told its session ended; want it playing on alone")
	}
}

// End closes an own session opened to others rather than ending it (D841 §1): its guest is taken
// out, told the host ended it, their credential admitting nothing more; its links admit no one;
// Start's page is told the host ended it, its credential taken back; and the device's own player
// plays on in it, told nothing of an end.
func TestOwnClose_EndClosesItAndItsDevicePlaysOn(t *testing.T) {
	t.Parallel()
	stage := ownPlaying(t, 7)
	started := startOn(t, stage.hub, stage.owner, 7)
	startBox := &inbox{}
	if _, err := stage.hub.Attach(t.Context(), Inbound{Credential: started.MembershipCredential, Role: RolePanel},
		&SignedIn{Person: stage.owner, DeviceID: 7}, testTuning, startBox.send); err != nil {
		t.Fatal(err)
	}
	link, err := stage.hub.AddLink(t.Context(), started.SessionID, stage.owner.UserID, "a friend", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	guest, err := stage.hub.Join(t.Context(), link.Secret, "Kim", nil, Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	guestBox := &inbox{}
	if _, err = stage.hub.Attach(t.Context(), Inbound{Credential: guest.MembershipCredential, Role: RoleVideo},
		nil, testTuning, guestBox.send); err != nil {
		t.Fatal(err)
	}
	unused, err := stage.hub.AddLink(t.Context(), started.SessionID, stage.owner.UserID, "another", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	if err = stage.hub.End(t.Context(), started.SessionID, stage.owner.UserID); err != nil {
		t.Fatal(err)
	}
	for name, box := range map[string]*inbox{"the guest": guestBox, "Start's page": startBox} {
		if ended := box.last(MessageEnded); ended.Reason != "hostEnded" {
			t.Errorf("%s was told %+v; want the host ended it", name, ended)
		}
	}
	for name, credential := range map[string]string{
		"the guest's": guest.MembershipCredential, "Start's": started.MembershipCredential,
	} {
		if _, _, isMember := stage.hub.MemberOf(credential); isMember {
			t.Errorf("%s credential still names a member after End", name)
		}
	}
	if _, err = stage.hub.Join(t.Context(), unused.Secret, "Sam", nil, Leaving{}); err == nil {
		t.Error("a link of the closed session admitted someone")
	}
	if stage.box.count(MessageEnded) != 0 {
		t.Error("the device's own player was told its session ended; want it playing on")
	}
	if film := stage.filmOn(started.SessionID); film != 7 {
		t.Errorf("the closed session has film %d on; want it playing on, 7", film)
	}
	if again := ownOf(t, stage.hub, stage.owner, 7); again.SessionID != started.SessionID {
		t.Errorf("the device's own session after End is %d; want it kept, %d", again.SessionID, started.SessionID)
	}
}

// Its devices are told whether the session is open to others (D841 §3): a device's own is not, by
// its welcome and its rosters, until Start opens it, and not again once End closes it.
func TestOwnOpen_ItsDevicesAreToldWhetherItIsOpen(t *testing.T) {
	t.Parallel()
	stage := ownPlaying(t, 7)
	if welcome := stage.box.last(MessageWelcome); welcome.IsOpen {
		t.Error("the own player's welcome says its session is open before any Start")
	}
	started := startOn(t, stage.hub, stage.owner, 7)
	if _, err := stage.hub.Join(t.Context(), mustLinkSecret(t, stage, started.SessionID), "Kim", nil,
		Leaving{}); err != nil {
		t.Fatal(err)
	}
	if roster := stage.box.last(MessageRoster); !roster.IsOpen {
		t.Error("the own player's roster after Start and a guest's join says the session is not open")
	}
	if err := stage.hub.End(t.Context(), started.SessionID, stage.owner.UserID); err != nil {
		t.Fatal(err)
	}
	if roster := stage.box.last(MessageRoster); roster.IsOpen {
		t.Error("the own player's roster after End says the session is still open")
	}
}

// mustLinkSecret is a new link's secret into sessionID, the stage's owner's.
func mustLinkSecret(t *testing.T, stage ownStage, sessionID int64) string {
	t.Helper()
	made, err := stage.hub.AddLink(t.Context(), sessionID, stage.owner.UserID, "another", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	return made.Secret
}
