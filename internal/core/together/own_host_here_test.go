// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"slices"
	"testing"
)

// movedHere is an own session Start opened on device 7, with a guest, a cast from device 7 and one
// from device 8 at home, and Host here asked on device 8.
type movedHere struct {
	ownStage
	started   Opened
	opening   CastOpened
	phoneCast CastOpened
	guestBox  *inbox
	// casteeBox is the opening device's cast's receiver's, which said hello by its credential.
	casteeBox *inbox
	// remoteBox is the opening device's remote's, on its cast by the sender's credential.
	remoteBox *inbox
	hosted    HostedHere
}

// hostHereOnThePhone opens device 7's own session, casts from device 7 and from device 8, admits a
// guest, and asks Host here on device 8, the casts in following allowed to follow (D867 §7): Take over
// cast where any may, and Move here where none may (D875 §4).
func hostHereOnThePhone(t *testing.T, following func(movedHere) []int64) movedHere {
	t.Helper()
	stage := movedHere{
		ownStage: ownPlaying(t, 7), guestBox: &inbox{}, casteeBox: &inbox{},
		remoteBox: &inbox{},
	}
	stage.started = startOn(t, stage.hub, stage.owner, 7)
	var err error
	if stage.opening, err = stage.hub.OpenCast(t.Context(), stage.owner, "", 7, 9, 0); err != nil {
		t.Fatal(err)
	}
	if _, err = stage.hub.Attach(t.Context(), Inbound{Credential: stage.opening.ReceiverCredential, Role: RoleVideo},
		nil, testTuning, stage.casteeBox.send); err != nil {
		t.Fatal(err)
	}
	if _, err = stage.hub.Attach(t.Context(), Inbound{Credential: stage.opening.SenderCredential, Role: RolePanel},
		nil, testTuning, stage.remoteBox.send); err != nil {
		t.Fatal(err)
	}
	if stage.phoneCast, err = stage.hub.OpenCast(t.Context(), stage.owner, "", 8, 0, 0); err != nil {
		t.Fatal(err)
	}
	link, err := stage.hub.AddLink(t.Context(), stage.started.SessionID, stage.owner.UserID, "a friend", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	guest, err := stage.hub.Join(t.Context(), link.Secret, "Kim", nil, Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = stage.hub.Attach(t.Context(), Inbound{Credential: guest.MembershipCredential, Role: RoleVideo},
		nil, testTuning, stage.guestBox.send); err != nil {
		t.Fatal(err)
	}
	follows, move := following(stage), MoveHere
	if len(follows) != 0 {
		move = MoveTakeOverCast
	}
	if stage.hosted, err = stage.hub.HostHere(t.Context(), HereAsk{
		Move: move, SessionID: stage.started.SessionID, UserID: stage.owner.UserID, DeviceID: 8, ToDevice: "Phone",
		Following: follows,
	}); err != nil {
		t.Fatal(err)
	}
	return stage
}

// Host here on another device of the host's, into their device's own session opened, moves the
// session to it (D867 §7, reversing D842 §1's admission): the opening device is told it moved to the
// phone and let go, Start's credential admitting nothing more; the guest hears the host moved; the
// session is the phone's own from now, the opening device holding none until one is opened anew; the
// opening device's cast to an Orpheum receiver follows, taken over, and the phone's own cast ends, as
// at every Take over cast (D875 §4, amending D867 §7's cast that came along).
func TestOwnHostHere_MovesTheSessionToTheAskingDeviceItsOrpheumCastFollowing(t *testing.T) {
	t.Parallel()
	stage := hostHereOnThePhone(t, func(stage movedHere) []int64 { return []int64{stage.opening.CastID} })
	opened := stage.started.SessionID
	if len(stage.hosted.Ended) != 0 || !slices.Equal(stage.hosted.CastsFollowed, []int64{stage.opening.CastID}) ||
		len(stage.hosted.CastsMoved) != 0 {
		t.Errorf("Host here ended %+v, followed %v and moved %v; want none ended, cast %d followed, none moved",
			stage.hosted.Ended, stage.hosted.CastsFollowed, stage.hosted.CastsMoved, stage.opening.CastID)
	}
	if told := stage.box.last(MessageEnded); told.Reason != "movedAway" || told.Device != "Phone" {
		t.Errorf("the opening device's player was told %q to %q; want movedAway to the phone", told.Reason, told.Device)
	}
	checkTheSessionIsThePhones(t, stage)
	if stage.guestBox.count(MessageHostMoved) != 1 {
		t.Error("the guest was not told the host moved")
	}
	sessionID, isHost := stage.hub.CastPart(stage.opening.CastID, stage.owner.UserID)
	if sessionID != opened || !isHost {
		t.Errorf("the followed cast is in session %d (host %v); want the moved one, %d, as the host's", sessionID,
			isHost, opened)
	}
	if sessionID, _ := stage.hub.CastPart(stage.phoneCast.CastID, stage.owner.UserID); sessionID != 0 {
		t.Errorf("the phone's own cast is in session %d; want it ended by the take over", sessionID)
	}
}

// A cast that follows Host here is lent from the seat, not from the device it was sent from (D871
// §3, §5): its receiver is told nothing and keeps its credential, which the cast hands it again
// rather than a new one. Let go and handed a new credential, a television kept playing the part it
// had and never took the one handed (the torture walk on staging, 2026-12-27, Finding C).
func TestOwnHostHere_LeavesTheFollowingCastsReceiverAsItWas(t *testing.T) {
	t.Parallel()
	stage := hostHereOnThePhone(t, func(stage movedHere) []int64 { return []int64{stage.opening.CastID} })
	if count := stage.casteeBox.count(MessageEnded); count != 0 {
		t.Errorf("the following cast's receiver was told %d ends, the last %q; want none", count,
			stage.casteeBox.last(MessageEnded).Reason)
	}
	hand, err := stage.hub.HandCast(stage.opening.CastID, stage.owner.UserID, 9, CastHand{
		Credential: stage.opening.ReceiverCredential, CastSession: stage.opening.Receiver.CastSession,
	})
	if err != nil || hand.Credential != stage.opening.ReceiverCredential {
		t.Errorf("the following cast handed its receiver a new credential (%v, %v); want the one it holds",
			hand.Credential != stage.opening.ReceiverCredential, err)
	}
}

// The device a seat leaves stops controlling the cast that follows it (D871 §10): its remote on the
// cast is told the cast moved away to the device that took it, and let go, and the sender's credential
// it held admits nothing more.
func TestOwnHostHere_LetsGoOfTheLeftDevicesHoldOnTheFollowingCast(t *testing.T) {
	t.Parallel()
	stage := hostHereOnThePhone(t, func(stage movedHere) []int64 { return []int64{stage.opening.CastID} })
	if told := stage.remoteBox.last(MessageEnded); told.Reason != "movedAway" || told.Device != "Phone" {
		t.Errorf("the opening device's remote on the following cast was told %q to %q; want movedAway to the phone",
			told.Reason, told.Device)
	}
	_, err := stage.hub.Attach(t.Context(), Inbound{Credential: stage.opening.SenderCredential, Role: RolePanel},
		nil, testTuning, (&inbox{}).send)
	if err == nil {
		t.Error("the opening device's sender credential still attaches to the following cast; want it let go")
	}
}

// A cast that cannot follow tells the remote of the device that sent it which device took its film
// over, as the device's own player is told, for the page casting to go home and say so (D872 §5;
// VQ590, walked on staging: a phone casting to a Chromecast stayed, paused, and said nothing).
func TestOwnHostHere_TellsTheEndedCastsRemoteWhichDeviceTookItOver(t *testing.T) {
	t.Parallel()
	stage := hostHereOnThePhone(t, func(movedHere) []int64 { return nil })
	if told := stage.remoteBox.last(MessageEnded); told.Reason != "movedAway" || told.Device != "Phone" {
		t.Errorf("the opening device's remote on the ended cast was told %q to %q; want movedAway to the phone",
			told.Reason, told.Device)
	}
}

// checkTheSessionIsThePhones checks the session Host here moved is the phone's, by its credential and
// as its own, and no longer the opening device's (D867 §7).
func checkTheSessionIsThePhones(t *testing.T, stage movedHere) {
	t.Helper()
	opened := stage.started.SessionID
	if _, _, isMember := stage.hub.MemberOf(stage.started.MembershipCredential); isMember {
		t.Error("Start's credential still admits; want it let go with its device")
	}
	if sessionID, _, isMember := stage.hub.MemberOf(stage.hosted.Credential); !isMember || sessionID != opened {
		t.Errorf("the phone's credential names session %d (%v); want the moved one, %d", sessionID, isMember, opened)
	}
	if own, err := stage.hub.OpenOwn(t.Context(), stage.owner, 8); err != nil || own.SessionID != opened {
		t.Errorf("the phone's own session = %d, %v; want the moved one, %d", own.SessionID, err, opened)
	}
	if own, err := stage.hub.OpenOwn(t.Context(), stage.owner, 7); err != nil || own.SessionID == opened {
		t.Errorf("the opening device's own session = %d, %v; want one opened anew", own.SessionID, err)
	}
}

// A cast the caller does not name as following, one to a Google Cast receiver, ends as Host here
// moves the session, movedAway, as at any move (D867 §7).
func TestOwnHostHere_EndsACastThatCannotFollow(t *testing.T) {
	t.Parallel()
	stage := hostHereOnThePhone(t, func(movedHere) []int64 { return nil })
	if !slices.Equal(stage.hosted.Ended, []EndedCast{{CastID: stage.opening.CastID, UserID: stage.owner.UserID}}) ||
		len(stage.hosted.CastsFollowed) != 0 {
		t.Errorf("Host here ended %+v and followed %v; want cast %d ended alone", stage.hosted.Ended,
			stage.hosted.CastsFollowed, stage.opening.CastID)
	}
	if sessionID, _ := stage.hub.CastPart(stage.opening.CastID, stage.owner.UserID); sessionID != 0 {
		t.Errorf("the ended cast is in session %d; want none", sessionID)
	}
}
