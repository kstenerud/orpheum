// SPDX-License-Identifier: AGPL-3.0-or-later

package live

import "testing"

// A cast's receiver handed it while its cast is its person's part in a Watch Together session they
// host takes that part by the cast's own credential, the one membership, to play it as their player
// (D364 §11, D555 §2); a cast alone is handed no part.
func TestRegistry_AReceiverIsHandedTheSessionItsPersonHosts(t *testing.T) {
	t.Parallel()
	sessions := map[int64]int64{owner: 1}
	registry := NewRegistry(handedNothing, partsIn(sessions, true).hands, newClock(), quietLogger())
	receiver, partnerReceiver := &inbox{}, &inbox{}
	registry.Connect(owner, phone, anySession, inFront, (&inbox{}).send)
	registry.Connect(owner, television, anySession, inFront, receiver.send)
	registry.Connect(partner, 20, anySession, inFront, (&inbox{}).send)
	registry.Connect(partner, 21, anySession, inFront, partnerReceiver.send)
	ownCast := Cast{ID: 5, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television}
	if _, _, err := registry.Cast(ownCast, Hand{Credential: "a", Session: Session{ID: 1}}); err != nil {
		t.Fatal(err)
	}
	partnerCast := Cast{ID: 6, UserID: partner, SenderDeviceID: 20, ReceiverDeviceID: 21}
	if _, _, err := registry.Cast(partnerCast, opened(partnerCast.ID, "b")); err != nil {
		t.Fatal(err)
	}
	if handed, _ := receiver.last(MessageReceive); handed.Receive.TogetherCredential !=
		handed.Receive.MembershipCredential || handed.Receive.IsTogetherFollower {
		t.Errorf("the host's TV was handed %+v for their session; want its credential, leading",
			handed.Receive)
	}
	if handed, _ := partnerReceiver.last(MessageReceive); handed.Receive.TogetherCredential != "" {
		t.Errorf("a person hosting nothing had their TV handed %q; want none", handed.Receive.TogetherCredential)
	}
}

// A cast's receiver whose cast is its person's part as a guest in a Watch Together session takes it
// by the cast's own credential, saying it follows: the cast-to device takes the guest's part, just
// another follower (D371 §4, D555 §2).
func TestRegistry_AGuestsReceiverIsHandedTheirPartToFollow(t *testing.T) {
	t.Parallel()
	registry := NewRegistry(handedNothing, partsIn(map[int64]int64{owner: 1}, false).hands, newClock(), quietLogger())
	receiver := &inbox{}
	registry.Connect(owner, phone, anySession, inFront, (&inbox{}).send)
	registry.Connect(owner, television, anySession, inFront, receiver.send)
	cast := Cast{ID: 5, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television}
	if _, _, err := registry.Cast(cast, Hand{Credential: "a", Session: Session{ID: 1}}); err != nil {
		t.Fatal(err)
	}
	if handed, _ := receiver.last(MessageReceive); handed.Receive.TogetherCredential !=
		handed.Receive.MembershipCredential || !handed.Receive.IsTogetherFollower {
		t.Errorf("the guest's TV was handed %+v; want their guest's credential, following", handed.Receive)
	}
}

// A person who starts Watch Together while they cast has their receiver handed the cast again, on the
// connection that holds it, with their part in the new session and the film from where the cast
// stands, so the receiver leads that one session with the film it plays (D364 §11, D372 §8); another
// person's casts are left alone.
func TestRegistry_StartingWatchTogetherWhileCastingHandsTheReceiverItsPart(t *testing.T) {
	t.Parallel()
	sessions := map[int64]int64{}
	registry := NewRegistry(handedNothing, partsIn(sessions, true).hands, newClock(), quietLogger())
	receiver, partnerReceiver := &inbox{}, &inbox{}
	registry.Connect(owner, phone, anySession, inFront, (&inbox{}).send)
	registry.Connect(owner, television, anySession, inFront, receiver.send)
	registry.Connect(partner, 20, anySession, inFront, (&inbox{}).send)
	registry.Connect(partner, 21, anySession, inFront, partnerReceiver.send)
	facts := handsFrom(registry)
	sevenSeconds, fiftySeconds := int64(7_000), int64(50_000)
	facts[5] = Handed{FileID: 3, ItemName: "synthetic film", PositionMs: &sevenSeconds}
	ownCast := Cast{ID: 5, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television}
	if _, _, err := registry.Cast(ownCast, opened(ownCast.ID, "a")); err != nil {
		t.Fatal(err)
	}
	partnerCast := Cast{ID: 6, UserID: partner, SenderDeviceID: 20, ReceiverDeviceID: 21}
	if _, _, err := registry.Cast(partnerCast, opened(partnerCast.ID, "b")); err != nil {
		t.Fatal(err)
	}
	if handed, _ := receiver.last(MessageReceive); handed.Receive.TogetherCredential != "" {
		t.Fatalf("before any session the TV was handed %q", handed.Receive.TogetherCredential)
	}
	sessions[owner], sessions[partner] = 1, 2
	facts[5] = Handed{FileID: 3, ItemName: "synthetic film", PositionMs: &fiftySeconds} // where it stands
	handed := registry.PartChanged(owner)
	if len(handed) != 1 || handed[0].ID != 5 {
		t.Fatalf("PartChanged handed %+v again; want cast 5 alone", handed)
	}
	told, _ := receiver.last(MessageReceive)
	if told.Receive.CastID != 5 || told.Receive.FileID != 3 ||
		told.Receive.TogetherCredential != told.Receive.MembershipCredential || told.Receive.IsTogetherFollower ||
		told.Receive.PositionMs == nil || *told.Receive.PositionMs != 50_000 {
		t.Errorf("the TV was handed %+v; want cast 5 again, film 3 from 50 s, leading the host's session",
			told.Receive)
	}
	if count := partnerReceiver.count(MessageReceive); count != 1 {
		t.Errorf("the partner's TV was handed %d casts; want its one, left alone", count)
	}
}

// A cast's receiver is handed the session its cast is in, as the hub names it: its own of one, the same
// across a connection come back and a film moved on to, whatever credential each hand carries; their
// Watch Together session once the cast moved into their part there; its own again once it moved out
// to play alone (D555 §7). The receiver tells a cast moved to another session by it (the Chromecast on
// production, v0.8.26: taking each new credential for a move, it went black and loaded its film again
// at every hand).
func TestRegistry_AReceiverIsHandedTheSessionItsCastIsIn(t *testing.T) {
	t.Parallel()
	sessions := map[int64]int64{}
	registry := NewRegistry(handedNothing, partsIn(sessions, true).hands, newClock(), quietLogger())
	facts := handsFrom(registry)
	facts[5] = Handed{FileID: 3}
	registry.Connect(owner, phone, anySession, inFront, (&inbox{}).send)
	first := &inbox{}
	held := registry.Connect(owner, television, anySession, inFront, first.send)
	cast := Cast{ID: 5, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television}
	if _, _, err := registry.Cast(cast, opened(cast.ID, "a")); err != nil {
		t.Fatal(err)
	}
	sessionOf := func(box *inbox, when string, want int64) {
		t.Helper()
		if handed, isTold := box.last(MessageReceive); !isTold || handed.Receive.SessionID != want {
			t.Errorf("%s the TV was handed %+v (%v); want session %d", when, handed.Receive, isTold, want)
		}
	}
	sessionOf(first, "cast alone,", 905)
	registry.Disconnect(held)
	again := &inbox{}
	registry.Connect(owner, television, anySession, inFront, again.send)
	sessionOf(again, "its connection come back,", 905)
	facts[5] = Handed{FileID: 4}
	if _, err := registry.Play(owner, phone, 5); err != nil {
		t.Fatal(err)
	}
	sessionOf(again, "moved on to the next film,", 905)
	sessions[owner] = 40
	registry.PartChanged(owner)
	sessionOf(again, "taken into its person's Watch Together session,", 40)
	sessions[owner] = 0
	if !registry.HandAgain(owner, 5) {
		t.Fatal("the cast moved out to play alone was not handed again")
	}
	sessionOf(again, "moved out to play alone,", 905)
}
