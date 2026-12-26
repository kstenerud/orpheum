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
	if following := registry.FollowingCastsOf(owner, laptop); !slices.Equal(following, []int64{1}) {
		t.Errorf("following to the laptop = %v; want cast 1", following)
	}
	if following := registry.FollowingCastsOf(owner, television); len(following) != 0 {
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
	if following := registry.FollowingCastsOf(owner, laptop); len(following) != 0 {
		t.Errorf("following to the laptop sending = %v; want none", following)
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
	registry.SentFrom(owner, laptop, registry.FollowingCastsOf(owner, laptop))
	back := registry.FollowingCastsOf(owner, phone)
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

// A cast to a Google Cast guest receiver never follows a part moved: it ends (D867 §7).
func TestRegistry_ACastToAGuestReceiverNeverFollowsAPartMoved(t *testing.T) {
	t.Parallel()
	registry, _ := guestOfThePhone()
	castToTheTV(t, registry)
	if following := registry.FollowingCastsOf(owner, laptop); len(following) != 0 {
		t.Errorf("following to the laptop = %v; want none, the TV a guest receiver", following)
	}
}
