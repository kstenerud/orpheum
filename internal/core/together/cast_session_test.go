// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"testing"
)

// A cast alone is at home, in its sender device's own session, as it opens and as it moves out of its
// person's part to play on alone (D555 §7, D841 §1): the live registry hands its receiver that id as
// the session the cast is in (live.Receive.SessionID), so a receiver tells a cast moved by it.
func TestCast_ACastAloneIsAtHome(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	opened, err := stage.hub.OpenCast(t.Context(), alone, "", castingFrom(alone), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	if sessionID, _, isMember := stage.hub.MemberOf(opened.ReceiverCredential); !isMember ||
		sessionID != stage.homeOf(alone) || sessionID == 0 {
		t.Errorf("a cast alone is in session %d (%v); want its home, %d", sessionID, isMember, stage.homeOf(alone))
	}
	friend := Person{UserID: 2, Name: "friend"}
	made, err := stage.hub.AddLink(t.Context(),
		stage.opened.SessionID, stage.owner.UserID, "a friend", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	joined, err := stage.hub.Join(t.Context(), made.Secret, "friend", joiningFrom(friend), Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	cast, err := stage.hub.OpenCast(t.Context(), friend, joined.MembershipCredential, castingFrom(friend), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	if err = stage.hub.Leave(t.Context(), joined.MembershipCredential); err != nil {
		t.Fatal(err)
	}
	again, err := stage.hub.CastCredential(cast.CastID, friend.UserID)
	if err != nil {
		t.Fatal(err)
	}
	if sessionID, _, isMember := stage.hub.MemberOf(again); !isMember || sessionID != stage.homeOf(friend) ||
		sessionID == 0 {
		t.Errorf("a cast moved out to play alone is in session %d (%v); want its home, %d",
			sessionID, isMember, stage.homeOf(friend))
	}
}

// CastIn names the session a cast is in now as that session itself has it: alone, the session its
// credentials are members of; its person's part, the Watch Together session, hosted or not; alone
// again once it moved out to play alone (D555 §7); and nothing for a cast the hub does not hold or
// another person's. The live registry hands a receiver that id, reading no cast's id for its session.
func TestCast_CastInNamesTheSessionTheCastIsIn(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	opened, err := stage.hub.OpenCast(t.Context(), alone, "", castingFrom(alone), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	ownSession, _, _ := stage.hub.MemberOf(opened.ReceiverCredential)
	if in := stage.hub.CastIn(opened.CastID, alone.UserID); in != (CastSession{SessionID: ownSession}) {
		t.Errorf("a cast alone is in %+v; want its own session %d, no part", in, ownSession)
	}
	if in := stage.hub.CastIn(opened.CastID, stage.owner.UserID); in != (CastSession{}) {
		t.Errorf("another person's cast is in %+v for them; want nothing", in)
	}
	hosts, err := stage.hub.OpenCast(t.Context(), stage.owner, "", castingFrom(stage.owner), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	if in := stage.hub.CastIn(hosts.CastID, stage.owner.UserID); in !=
		(CastSession{SessionID: stage.opened.SessionID, IsPart: true, IsHost: true}) {
		t.Errorf("the host's cast is in %+v; want their session %d, leading it", in, stage.opened.SessionID)
	}
	friend := Person{UserID: 2, Name: "friend"}
	made, err := stage.hub.AddLink(t.Context(),
		stage.opened.SessionID, stage.owner.UserID, "a friend", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	joined, err := stage.hub.Join(t.Context(), made.Secret, "friend", joiningFrom(friend), Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	cast, err := stage.hub.OpenCast(t.Context(), friend, joined.MembershipCredential, castingFrom(friend), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	if in := stage.hub.CastIn(cast.CastID, friend.UserID); in !=
		(CastSession{SessionID: stage.opened.SessionID, IsPart: true}) {
		t.Errorf("a guest's cast is in %+v; want the session %d, following it", in, stage.opened.SessionID)
	}
	if err = stage.hub.Leave(t.Context(), joined.MembershipCredential); err != nil {
		t.Fatal(err)
	}
	again, err := stage.hub.CastCredential(cast.CastID, friend.UserID)
	if err != nil {
		t.Fatal(err)
	}
	movedTo, _, _ := stage.hub.MemberOf(again)
	if in := stage.hub.CastIn(cast.CastID, friend.UserID); in != (CastSession{SessionID: movedTo}) ||
		movedTo == stage.opened.SessionID {
		t.Errorf("a cast moved out to play alone is in %+v; want its own session %d", in, movedTo)
	}
	if in := stage.hub.CastIn(999, alone.UserID); in != (CastSession{}) {
		t.Errorf("a cast the hub does not hold is in %+v; want nothing", in)
	}
}
