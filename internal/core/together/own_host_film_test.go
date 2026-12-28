// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"testing"
)

// hostingStage is device 7's own session playing film 7, and the phone, device 8, hosting a Watch
// Together session of its own, film 3 on, with a guest in it.
type hostingStage struct {
	ownStage
	hosting  Opened
	phoneBox *inbox
	guest    Joined
	guestBox *inbox
}

// stageHosting opens the phone's session, film 3 on, to a guest, beside device 7 playing film 7.
func stageHosting(t *testing.T) hostingStage {
	t.Helper()
	stage := hostingStage{ownStage: ownPlaying(t, 7), phoneBox: &inbox{}, guestBox: &inbox{}}
	phoneOwn := ownOf(t, stage.hub, stage.owner, 8)
	phone, err := stage.hub.Attach(t.Context(), Inbound{Credential: phoneOwn.MembershipCredential, Role: RoleVideo},
		&SignedIn{Person: stage.owner, DeviceID: 8}, testTuning, stage.phoneBox.send)
	if err != nil {
		t.Fatal(err)
	}
	stage.command(t, phone, CommandChangeItem, 3)
	stage.hosting = startOn(t, stage.hub, stage.owner, 8)
	link, err := stage.hub.AddLink(t.Context(), stage.hosting.SessionID, stage.owner.UserID, "a friend", testOrigin)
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
	return stage
}

// takeOver has the phone take over device 7's film by move, the casts in following allowed to follow.
func (stage hostingStage) takeOver(t *testing.T, move string, following ...int64) HostedHere {
	t.Helper()
	hosted, err := stage.hub.HostHere(t.Context(), HereAsk{
		Move: move, SessionID: stage.own.SessionID, UserID: stage.owner.UserID, DeviceID: 8, ToDevice: "Phone",
		Following: following,
	})
	if err != nil {
		t.Fatal(err)
	}
	return hosted
}

// takeBack has device 7 take back the session the phone hosts, as shown.
func (stage hostingStage) takeBack(t *testing.T, shown *Shown) (HostedHere, error) {
	t.Helper()
	return stage.hub.HostHere(t.Context(), HereAsk{
		Move: MoveHere, Shown: shown, SessionID: stage.hosting.SessionID, UserID: stage.owner.UserID, DeviceID: 7,
		ToDevice: "Television",
	})
}

// isSession is whether the session sessionID is held.
func (stage hostingStage) isSession(sessionID int64) bool {
	stage.hub.mutex.Lock()
	defer stage.hub.mutex.Unlock()
	_, found := stage.hub.sessions[sessionID]
	return found
}

// A host's device that takes over another device's film puts it on in the session it hosts, as a change
// of film (D875 §6): the guest stays, told of no move and no end, and sees the film; no session is left
// behind.
func TestHostFilm_ATakeOverWhileHostingKeepsTheGuestsAndLeavesNoSession(t *testing.T) {
	t.Parallel()
	stage := stageHosting(t)
	hosted := stage.takeOver(t, MoveHere)
	if hosted.SessionID != stage.hosting.SessionID {
		t.Errorf("the take over is in session %d; want the one the phone hosts, %d", hosted.SessionID,
			stage.hosting.SessionID)
	}
	if film := stage.filmOn(stage.hosting.SessionID); film != 7 {
		t.Errorf("the hosted session has film %d on; want the film taken over, 7", film)
	}
	if sessionID, _, isMember := stage.hub.MemberOf(stage.guest.MembershipCredential); !isMember ||
		sessionID != stage.hosting.SessionID {
		t.Errorf("the guest is in session %d (member %v); want still the hosted one", sessionID, isMember)
	}
	if stage.guestBox.count(MessageHostMoved) != 0 || stage.guestBox.count(MessageEnded) != 0 {
		t.Errorf("the guest was told %v; want no move and no end", stage.guestBox.kinds())
	}
	if stage.isSession(stage.own.SessionID) {
		t.Error("device 7's own session is held after its film was taken; want it ended")
	}
	if told := stage.box.last(MessageEnded); told.Reason != "movedAway" || told.SessionID != stage.hosting.SessionID {
		t.Errorf("device 7 was told %q into session %d; want movedAway into the hosted one, %d, for Take back",
			told.Reason, told.SessionID, stage.hosting.SessionID)
	}
}

// Take over cast while hosting brings the cast along into the hosted session as the host's (D875 §7
// item 9): it plays on, handed the film it played.
func TestHostFilm_TakeOverCastWhileHostingBringsTheCastAlong(t *testing.T) {
	t.Parallel()
	stage := stageHosting(t)
	cast, err := stage.hub.OpenCast(t.Context(), stage.owner, "", 7, 9, 0)
	if err != nil {
		t.Fatal(err)
	}
	stage.takeOver(t, MoveTakeOverCast, cast.CastID)
	moved := moveStage{ownStage: stage.ownStage}
	if !moved.isOn(cast.CastID) {
		t.Fatal("the cast taken over ended; want it on")
	}
	if sessionID, isHost := stage.hub.CastPart(cast.CastID, stage.owner.UserID); sessionID !=
		stage.hosting.SessionID || !isHost {
		t.Errorf("the cast is in session %d (host %v); want the hosted one, %d, as the host's", sessionID, isHost,
			stage.hosting.SessionID)
	}
	if handed := moved.filmHanded(cast.CastID); handed != 7 {
		t.Errorf("the cast is handed film %d; want the film taken over, 7", handed)
	}
}

// Take back from the device the film was taken from moves the film alone back to it (D875 §6): the
// guest stays with the host, whose session plays nothing, and whose devices are told who took it.
func TestHostFilm_TakeBackReturnsTheFilmAndTheGuestStays(t *testing.T) {
	t.Parallel()
	stage := stageHosting(t)
	stage.takeOver(t, MoveHere)
	back, err := stage.takeBack(t, &Shown{FileID: 7})
	if err != nil {
		t.Fatal(err)
	}
	if back.SessionID == stage.hosting.SessionID {
		t.Fatal("Take back moved the hosted session; want the film alone moved")
	}
	if film := stage.filmOn(back.SessionID); film != 7 {
		t.Errorf("device 7's session has film %d on; want 7 back", film)
	}
	if film := stage.filmOn(stage.hosting.SessionID); film != 0 {
		t.Errorf("the hosted session has film %d on after Take back; want none", film)
	}
	if sessionID, _, isMember := stage.hub.MemberOf(stage.guest.MembershipCredential); !isMember ||
		sessionID != stage.hosting.SessionID {
		t.Errorf("the guest is in session %d (member %v); want still the hosted one", sessionID, isMember)
	}
	if told := stage.phoneBox.last(MessageFilmTaken); told.Device != "Television" || told.SessionID != back.SessionID {
		t.Errorf("the phone was told the film was taken by %q into session %d; want Television's, %d",
			told.Device, told.SessionID, back.SessionID)
	}
}

// Take back once the host put another film on is refused, and changes nothing (D875 §6).
func TestHostFilm_TakeBackAfterAnotherFilmIsRefused(t *testing.T) {
	t.Parallel()
	stage := stageHosting(t)
	stage.takeOver(t, MoveHere)
	stage.command(t, stage.attachSignedIn(t, stage.hosting.MembershipCredential, RolePanel, 8), CommandChangeItem, 4)
	if _, err := stage.takeBack(t, &Shown{FileID: 7}); !errors.Is(err, ErrChanged) {
		t.Errorf("Take back after film 4 went on = %v; want ErrChanged", err)
	}
	if film := stage.filmOn(stage.hosting.SessionID); film != 4 {
		t.Errorf("the hosted session has film %d on after a refused Take back; want 4", film)
	}
}
