// SPDX-License-Identifier: AGPL-3.0-or-later

package live

import (
	"slices"
	"testing"
)

// A cast to an Orpheum receiver may follow a part moved to another device, and once it has, that
// device sends it, the one it was sent from told it sends nothing (D867 §7); one to the device moved
// to may not, nor any while that device sends one of its own (D337 §6).
func TestRegistry_ACastToAnOrpheumReceiverFollowsAPartMovedAndIsSentFromWhereItMoved(t *testing.T) {
	t.Parallel()
	registry := NewRegistry(handedNothing, minted(), newClock(), quietLogger())
	phoneBox, laptopBox := &inbox{}, &inbox{}
	registry.Connect(owner, phone, anySession, inFront, phoneBox.send)
	registry.Connect(owner, laptop, anySession, inFront, laptopBox.send)
	registry.Connect(owner, television, anySession, inFront, (&inbox{}).send)
	castToTheTV(t, registry)
	if following := registry.FollowingCastsOf(owner, laptop, anywhere); !slices.Equal(following, []int64{1}) {
		t.Errorf("following to the laptop = %v; want cast 1", following)
	}
	if following := registry.FollowingCastsOf(owner, television, anywhere); len(following) != 0 {
		t.Errorf("following to the TV = %v; want none: it receives the cast", following)
	}
	registry.SentFrom(owner, laptop, []int64{1})
	if casts := registry.CastsOf(owner, laptop); len(casts) != 1 || casts[0].SenderDeviceID != laptop {
		t.Errorf("the laptop's casts are %+v; want cast 1, sent from it", casts)
	}
	if told, _ := phoneBox.last(MessageSending); told.Sending != nil {
		t.Errorf("the phone was told it sends %+v; want nothing", told.Sending)
	}
	if told, _ := laptopBox.last(MessageSending); told.Sending == nil || told.Sending.CastID != 1 {
		t.Errorf("the laptop was told it sends %+v; want cast 1", told.Sending)
	}
	if following := registry.FollowingCastsOf(owner, laptop, anywhere); len(following) != 0 {
		t.Errorf("following to the laptop sending = %v; want none", following)
	}
}

// What a device may take over is asked as if its own cast had ended (D875 §7 item 2): while the
// laptop casts, a part moved to it takes no cast along, but the phone's cast to the television is
// still one it may take over, its own cast never, nor one whose receiver is off its network.
func TestRegistry_ACastIsFollowableToADeviceThatItselfCasts(t *testing.T) {
	t.Parallel()
	const projector, laptopCast = int64(13), int64(2)
	registry := NewRegistry(handedNothing, minted(), newClock(), quietLogger())
	for _, device := range []int64{phone, laptop, television, projector} {
		registry.Connect(owner, device, anySession, inFront, (&inbox{}).send)
	}
	castToTheTV(t, registry)
	if _, _, err := registry.Cast(
		Cast{ID: laptopCast, UserID: owner, SenderDeviceID: laptop, ReceiverDeviceID: projector},
		opened(laptopCast, "laptop credential")); err != nil {
		t.Fatal(err)
	}
	if following := registry.FollowingCastsOf(owner, laptop, anywhere); len(following) != 0 {
		t.Errorf("following to the laptop casting = %v; want none", following)
	}
	if followable := registry.FollowableCastsOf(owner, laptop, anywhere); !slices.Equal(followable, []int64{1}) {
		t.Errorf("followable to the laptop casting = %v; want the phone's cast, 1, alone", followable)
	}
	elsewhere := func(int64) bool { return false }
	if followable := registry.FollowableCastsOf(owner, laptop, elsewhere); len(followable) != 0 {
		t.Errorf("followable to the laptop, the television elsewhere = %v; want none", followable)
	}
}

// anywhere is a receiver's locality where every receiver is on the network a part moved to.
func anywhere(int64) bool { return true }

// A cast whose receiver is not on the network of the device a part moved to stays behind: it does not
// follow a seat moved away from home (D871 §5).
func TestRegistry_ACastWhoseReceiverIsElsewhereDoesNotFollowAPartMoved(t *testing.T) {
	t.Parallel()
	registry := NewRegistry(handedNothing, minted(), newClock(), quietLogger())
	registry.Connect(owner, phone, anySession, inFront, (&inbox{}).send)
	registry.Connect(owner, laptop, anySession, inFront, (&inbox{}).send)
	registry.Connect(owner, television, anySession, inFront, (&inbox{}).send)
	castToTheTV(t, registry)
	asked := []int64{}
	elsewhere := func(receiver int64) bool {
		asked = append(asked, receiver)
		return false
	}
	if following := registry.FollowingCastsOf(owner, laptop, elsewhere); len(following) != 0 {
		t.Errorf("following to the laptop = %v; want none, the TV not on its network", following)
	}
	if !slices.Equal(asked, []int64{television}) {
		t.Errorf("asked the locality of %v; want the TV's", asked)
	}
}

// A cast to an Orpheum receiver that followed a part away follows it back as it is taken back, so the
// device it was sent from sends it again by itself (D867 §14).
func TestRegistry_ACastThatFollowedAPartAwayFollowsItBack(t *testing.T) {
	t.Parallel()
	registry := NewRegistry(handedNothing, minted(), newClock(), quietLogger())
	phoneBox := &inbox{}
	registry.Connect(owner, phone, anySession, inFront, phoneBox.send)
	registry.Connect(owner, laptop, anySession, inFront, (&inbox{}).send)
	registry.Connect(owner, television, anySession, inFront, (&inbox{}).send)
	castToTheTV(t, registry)
	registry.SentFrom(owner, laptop, registry.FollowingCastsOf(owner, laptop, anywhere))
	back := registry.FollowingCastsOf(owner, phone, anywhere)
	if !slices.Equal(back, []int64{1}) {
		t.Fatalf("following back to the phone = %v; want cast 1", back)
	}
	registry.SentFrom(owner, phone, back)
	if casts := registry.CastsOf(owner, phone); len(casts) != 1 || casts[0].SenderDeviceID != phone {
		t.Errorf("the phone's casts are %+v; want cast 1, sent from it again", casts)
	}
	if told, _ := phoneBox.last(MessageSending); told.Sending == nil || told.Sending.CastID != 1 {
		t.Errorf("the phone was told it sends %+v; want cast 1", told.Sending)
	}
}

// A cast to a Google Cast guest receiver follows a part moved, as an Orpheum receiver's does, its
// receiver playing on with its sender gone; the device it was sent from is told it went on from
// another, so its page leaves the Cast session without stopping the receiver (D871 §6, D873 §4).
func TestRegistry_ACastToAGuestReceiverFollowsAPartMovedItsSenderToldItMovedOn(t *testing.T) {
	t.Parallel()
	registry, phoneBox := guestOfThePhone()
	castToTheTV(t, registry)
	following := registry.FollowingCastsOf(owner, laptop, anywhere)
	if !slices.Equal(following, []int64{1}) {
		t.Fatalf("following to the laptop = %v; want cast 1, to the TV's guest receiver", following)
	}
	registry.SentFrom(owner, laptop, following)
	told, _ := phoneBox.last(MessageSending)
	if told.Sending != nil || told.MovedOn == nil || told.MovedOn.CastID != 1 {
		t.Errorf("the phone was told it sends %+v, moved on %+v; want nothing, cast 1 moved on",
			told.Sending, told.MovedOn)
	}
}
