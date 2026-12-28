// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"testing"
)

// A device that joins another's Watch Together session suspends its own (D842 §2): asked for, it is
// refused as suspended, and its idle end does not end it, with nothing attached; the part's leave
// ends the suspension, and the device has the same session back.
func TestOwn_AJoinSuspendsTheDevicesOwnSessionUntilItsLeave(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	own := ownOf(t, stage.hub, alone, castingFrom(alone))
	made, err := stage.hub.AddLink(t.Context(), stage.opened.SessionID, stage.owner.UserID, "a friend", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	joined, err := stage.hub.Join(t.Context(), made.Secret, "Friend", joiningFrom(alone), Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = stage.hub.OpenOwn(t.Context(), alone, castingFrom(alone)); !errors.Is(err, ErrOwnSuspended) {
		t.Errorf("the joined device's own session asked for = %v; want ErrOwnSuspended", err)
	}
	// The joined session plays on, so its idle end weighs the own session alone.
	host, _ := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	stage.ready(t, host, false)
	stage.clock.Advance(StartingIdleEnd)
	for _, ended := range stage.hub.EndStale(t.Context(), Lifetimes{Idle: StartingIdleEnd}) {
		if ended == own.SessionID {
			t.Errorf("the idle end ended the suspended own session %d", own.SessionID)
		}
	}
	if err = stage.hub.Leave(t.Context(), joined.MembershipCredential); err != nil {
		t.Fatal(err)
	}
	if again := ownOf(t, stage.hub, alone, castingFrom(alone)); again.SessionID != own.SessionID {
		t.Errorf("after the leave the device's own session is %d; want the suspended one, %d",
			again.SessionID, own.SessionID)
	}
}

// A join takes along the casts at home sent from the device it is from, and only those (D842 §2): a
// cast from another device of the person's stays in that device's own session, as a new one from it
// does; a new one from the joined device plays in the part.
func TestCast_AJoinTakesAlongTheCastsOfItsDeviceAlone(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	joining, other := castingFrom(alone), castingFrom(alone)+50
	fromJoining, err := stage.hub.OpenCast(t.Context(), alone, "", joining, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	fromOther, err := stage.hub.OpenCast(t.Context(), alone, "", other, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	otherHome := ownOf(t, stage.hub, alone, other).SessionID
	made, err := stage.hub.AddLink(t.Context(), stage.opened.SessionID, stage.owner.UserID, "a friend", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = stage.hub.Join(t.Context(), made.Secret, "Friend", joiningFrom(alone), Leaving{}); err != nil {
		t.Fatal(err)
	}
	if sessionID, _ := stage.hub.CastPart(fromJoining.CastID, alone.UserID); sessionID != stage.opened.SessionID {
		t.Errorf("the joined device's cast is in session %d; want the joined one, %d",
			sessionID, stage.opened.SessionID)
	}
	if sessionID, _ := stage.hub.CastPart(fromOther.CastID, alone.UserID); sessionID != 0 {
		t.Errorf("the other device's cast is a part in session %d; want none, at home", sessionID)
	}
	later, err := stage.hub.OpenCast(t.Context(), alone, "", other, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	if sessionID, _, _ := stage.hub.MemberOf(later.ReceiverCredential); sessionID != otherHome {
		t.Errorf("a new cast from the other device is in session %d; want its own, %d", sessionID, otherHome)
	}
	joinedCast, err := stage.hub.OpenCast(t.Context(), alone, "", joining, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	if joinedCast.TogetherSessionID != stage.opened.SessionID {
		t.Errorf("a new cast from the joined device is in Watch Together session %d; want %d",
			joinedCast.TogetherSessionID, stage.opened.SessionID)
	}
}

// A device whose own session is open to others closes it before joining another (D771 §9): the join
// is refused, asking, until the person says to leave it; then the session closes, never ending, its
// guest removed, told the host ended it, and it stays the device's own, suspended while the device
// is in the other.
func TestOwn_AJoinFromAnOpenOwnSessionClosesItFirst(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	device := castingFrom(alone)
	started := startOn(t, stage.hub, alone, device)
	theirs, err := stage.hub.AddLink(t.Context(), started.SessionID, alone.UserID, "a friend", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	guest, err := stage.hub.Join(t.Context(), theirs.Secret, "Kim", nil, Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	_, guestBox := stage.attach(t, guest.MembershipCredential, RoleVideo)
	made, err := stage.hub.AddLink(t.Context(), stage.opened.SessionID, stage.owner.UserID, "a friend", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	var asked *InAnotherSessionError
	if _, err = stage.hub.Join(t.Context(), made.Secret, "Friend", joiningFrom(alone), Leaving{}); !errors.As(err,
		&asked) || !asked.IsHost {
		t.Fatalf("a join from the device with its session open = %v; want asked to leave their own", err)
	}
	joined, err := stage.hub.Join(t.Context(), made.Secret, "Friend", joiningFrom(alone), Leaving{ShouldLeave: true})
	if err != nil {
		t.Fatal(err)
	}
	if ended := guestBox.last(MessageEnded); ended.Reason != "hostEnded" {
		t.Errorf("the closed session's guest was told %+v; want the host ended it", ended)
	}
	if _, err = stage.hub.OpenOwn(t.Context(), alone, device); !errors.Is(err, ErrOwnSuspended) {
		t.Errorf("the joined device's own session asked for = %v; want ErrOwnSuspended, closed and kept", err)
	}
	mine, err := stage.hub.Mine(t.Context(), alone.UserID, 0)
	if err != nil || len(mine) != 1 || mine[0].SessionID != stage.opened.SessionID {
		t.Errorf("Mine after the join = %+v, %v; want the joined session alone, %d", mine, err, stage.opened.SessionID)
	}
	if err = stage.hub.Leave(t.Context(), joined.MembershipCredential); err != nil {
		t.Fatal(err)
	}
	if again := ownOf(t, stage.hub, alone, device); again.SessionID != started.SessionID {
		t.Errorf("after the leave the device's own session is %d; want the closed one kept, %d",
			again.SessionID, started.SessionID)
	}
}
