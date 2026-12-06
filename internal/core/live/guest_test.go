// SPDX-License-Identifier: AGPL-3.0-or-later

package live

import (
	"errors"
	"slices"
	"testing"
	"time"
)

// guestOfThePhone is a registry with the owner's phone and laptop connected, and a guest receiver of
// the phone's, the television, connected too; and the phone's inbox.
func guestOfThePhone() (*Registry, *inbox) {
	registry := NewRegistry(handedNothing, minted(), newClock(), quietLogger())
	phoneBox := &inbox{}
	registry.Connect(owner, phone, anySession, inFront, phoneBox.send)
	registry.Connect(owner, laptop, anySession, inFront, (&inbox{}).send)
	registry.ExpectGuest(owner, television, phone, "TV")
	registry.Connect(owner, television, anySession, inFront, (&inbox{}).send)
	return registry, phoneBox
}

// A guest receiver (D465 §1) is no device of the person's to show: it is in no devices message,
// connected, in front or receiving.
func TestRegistry_AGuestReceiverIsUnlisted(t *testing.T) {
	t.Parallel()
	registry, phoneBox := guestOfThePhone()
	if !registry.IsGuest(owner, television) || registry.IsGuest(owner, laptop) ||
		registry.IsGuest(partner, television) {
		t.Error("IsGuest names other than the guest receiver alone")
	}
	devices, _ := phoneBox.last(MessageDevices)
	if slices.Contains(devices.DeviceIDs, television) || slices.Contains(devices.InFrontDeviceIDs, television) {
		t.Errorf("the phone was told of the guest receiver: %+v", devices)
	}
	if connected := registry.Connected(owner); slices.Contains(connected, television) {
		t.Errorf("connected = %v, the guest receiver among them", connected)
	}
	if _, _, err := registry.Cast(Cast{ID: 2, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television},
		opened(2, "secret")); err != nil {
		t.Fatal(err)
	}
	devices, _ = phoneBox.last(MessageDevices)
	if slices.Contains(devices.ReceivingDeviceIDs, television) {
		t.Errorf("the phone was told the guest receiver receives: %+v", devices)
	}
	// Listed nowhere, the sender is told its receiver is a guest, to hear it by its session alone
	// (D550 §2): a phone's cast to a Chromecast was Reaching from its start (the owner, 2026-11-25).
	if sending, _ := phoneBox.last(MessageSending); sending.Sending == nil || !sending.Sending.IsGuestReceiver {
		t.Errorf("the phone was told it sends %+v; want its receiver a guest", sending.Sending)
	}
}

// Only the device that sent a guest receiver its grant casts to it, once, and it casts to no one;
// once that cast ends it is no one's target (D465 §1).
func TestRegistry_AGuestReceiverTakesOneCastFromItsSenderAlone(t *testing.T) {
	t.Parallel()
	registry, _ := guestOfThePhone()
	if name, may := registry.GuestCastableBy(owner, television, phone); name != "TV" || !may {
		t.Errorf("GuestCastableBy(its sender) = %q, %v; want its name, castable", name, may)
	}
	if _, may := registry.GuestCastableBy(owner, television, laptop); may {
		t.Error("GuestCastableBy(another device) is castable")
	}
	for name, cast := range map[string]Cast{
		"from another device": {ID: 1, UserID: owner, SenderDeviceID: laptop, ReceiverDeviceID: television},
		"from the guest":      {ID: 1, UserID: owner, SenderDeviceID: television, ReceiverDeviceID: laptop},
	} {
		if _, _, err := registry.Cast(cast, opened(cast.ID, "secret")); !errors.Is(err, ErrNotConnected) {
			t.Errorf("a cast %s: %v, want ErrNotConnected", name, err)
		}
	}
	if _, _, err := registry.Cast(Cast{ID: 2, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television},
		opened(2, "secret")); err != nil {
		t.Fatalf("its sender's cast to the guest receiver: %v", err)
	}
	if _, err := registry.End(owner, phone, 2); err != nil {
		t.Fatal(err)
	}
	if _, _, err := registry.Cast(Cast{ID: 3, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television},
		opened(3, "secret")); !errors.Is(err, ErrNotConnected) {
		t.Errorf("a second cast to the guest receiver: %v, want ErrNotConnected", err)
	}
	if _, may := registry.GuestCastableBy(owner, television, phone); may {
		t.Error("GuestCastableBy(its sender) after its one cast is castable")
	}
}

// A guest receiver keeps nothing after its cast (D465 §1): EndGuests ends it once its one cast has
// ended, however it ended, GuestLeavesWithin after while its page stays connected for its goodbye, or
// once it was never cast to within UnansweredAfter of its trade, and never while its cast goes on;
// its connections are told their sign-in ended and let go.
func TestRegistry_AGuestReceiverEndsWithItsCastOrUnusedAfterUnansweredAfter(t *testing.T) {
	t.Parallel()
	fake := newClock()
	registry := NewRegistry(handedNothing, minted(), fake, quietLogger())
	registry.Connect(owner, phone, anySession, inFront, (&inbox{}).send)
	registry.ExpectGuest(owner, television, phone, "TV")
	guestBox := &inbox{}
	registry.Connect(owner, television, anySession, inFront, guestBox.send)
	registry.ExpectGuest(owner, laptop, phone, "Laptop")
	if _, _, err := registry.Cast(Cast{ID: 2, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television},
		opened(2, "secret")); err != nil {
		t.Fatal(err)
	}
	if _, err := registry.Accept(owner, television, 2); err != nil {
		t.Fatal(err)
	}
	fake.Advance(UnansweredAfter - time.Second)
	if ended := registry.EndGuests(); len(ended) != 0 {
		t.Fatalf("guests ended before UnansweredAfter, one casting: %+v", ended)
	}
	fake.Advance(time.Second)
	if ended := registry.EndGuests(); !slices.Equal(ended, []Guest{{UserID: owner, DeviceID: laptop}}) {
		t.Fatalf("after UnansweredAfter the guests ended were %+v; want the one never cast to alone", ended)
	}
	fake.Advance(time.Hour)
	if ended := registry.EndGuests(); len(ended) != 0 {
		t.Fatalf("a guest receiving its cast was ended: %+v", ended)
	}
	if _, err := registry.End(owner, phone, 2); err != nil {
		t.Fatal(err)
	}
	fake.Advance(GuestLeavesWithin - time.Millisecond)
	if ended := registry.EndGuests(); len(ended) != 0 {
		t.Fatalf("a guest still connected was ended before GuestLeavesWithin, its goodbye refused: %+v", ended)
	}
	fake.Advance(time.Millisecond)
	if ended := registry.EndGuests(); !slices.Equal(ended, []Guest{{UserID: owner, DeviceID: television}}) {
		t.Fatalf("GuestLeavesWithin after its cast ended the guests ended were %+v; want the TV", ended)
	}
	if guestBox.count(MessageSignedOut) != 1 {
		t.Error("the guest receiver's connection was not told its sign-in ended")
	}
	if registry.IsGuest(owner, television) || slices.Contains(registry.Connected(owner), television) {
		t.Error("the ended guest receiver is still kept")
	}
}

// A guest receiver whose cast ended and whose page has gone, its connections closed, has left: EndGuests
// ends it at once, not GuestLeavesWithin later; one whose cast a new cast of its sender's replaced is
// let say its goodbye as one whose cast was ended is (the plan's "a receiver's last reports are
// refused at Stop casting", 2026-12-03).
func TestRegistry_AGuestReceiverThatLeftEndsAtOnceAndAReplacedOneSaysGoodbye(t *testing.T) {
	t.Parallel()
	fake := newClock()
	registry := NewRegistry(handedNothing, minted(), fake, quietLogger())
	registry.Connect(owner, phone, anySession, inFront, (&inbox{}).send)
	registry.ExpectGuest(owner, television, phone, "TV")
	page := registry.Connect(owner, television, anySession, inFront, (&inbox{}).send)
	if _, _, err := registry.Cast(Cast{ID: 2, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television},
		opened(2, "secret")); err != nil {
		t.Fatal(err)
	}
	if _, err := registry.End(owner, television, 2); err != nil {
		t.Fatal(err)
	}
	registry.Disconnect(page)
	if ended := registry.EndGuests(); !slices.Equal(ended, []Guest{{UserID: owner, DeviceID: television}}) {
		t.Fatalf("a guest that left after its cast ended: the guests ended were %+v; want the TV at once", ended)
	}
	registry.ExpectGuest(owner, laptop, phone, "Laptop")
	registry.Connect(owner, laptop, anySession, inFront, (&inbox{}).send)
	if _, _, err := registry.Cast(Cast{ID: 3, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: laptop},
		opened(3, "secret")); err != nil {
		t.Fatal(err)
	}
	const chromecast = int64(13)
	registry.ExpectGuest(owner, chromecast, phone, "Chromecast")
	registry.Connect(owner, chromecast, anySession, inFront, (&inbox{}).send)
	if _, _, err := registry.Cast(Cast{ID: 4, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: chromecast},
		opened(4, "secret")); err != nil {
		t.Fatal(err)
	}
	if ended := registry.EndGuests(); len(ended) != 0 {
		t.Fatalf("a guest whose cast was replaced was ended at once, still connected: %+v", ended)
	}
	fake.Advance(GuestLeavesWithin)
	if ended := registry.EndGuests(); !slices.Equal(ended, []Guest{{UserID: owner, DeviceID: laptop}}) {
		t.Fatalf("GuestLeavesWithin after its cast was replaced the guests ended were %+v; want the laptop", ended)
	}
}

// A guest receiver a device code made (D469 §2) waits GuestByCodeWaitsAfter for its cast, not
// UnansweredAfter, its device having to take its session and load its client first; its cast, and no
// cast to a guest a grant made, is among those that end idle (D469 §3).
func TestRegistry_AGuestReceiverByCodeWaitsLongerAndItsCastEndsIdle(t *testing.T) {
	t.Parallel()
	fake := newClock()
	registry := NewRegistry(handedNothing, minted(), fake, quietLogger())
	registry.Connect(owner, phone, anySession, inFront, (&inbox{}).send)
	registry.ExpectGuestByCode(owner, television, phone, "TV")
	registry.ExpectGuestByCode(owner, laptop, phone, "Laptop")
	fake.Advance(GuestByCodeWaitsAfter - time.Second)
	if ended := registry.EndGuests(); len(ended) != 0 {
		t.Fatalf("guests by code ended before GuestByCodeWaitsAfter: %+v", ended)
	}
	registry.Connect(owner, television, anySession, inFront, (&inbox{}).send)
	if _, _, err := registry.Cast(Cast{ID: 2, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television},
		opened(2, "secret")); err != nil {
		t.Fatal(err)
	}
	fake.Advance(time.Second)
	if ended := registry.EndGuests(); !slices.Equal(ended, []Guest{{UserID: owner, DeviceID: laptop}}) {
		t.Fatalf("after GuestByCodeWaitsAfter the guests ended were %+v; want the one never cast to", ended)
	}
	const chromecast, tablet = int64(13), int64(14)
	registry.Connect(owner, tablet, anySession, inFront, (&inbox{}).send)
	registry.ExpectGuest(owner, chromecast, tablet, "Chromecast")
	registry.Connect(owner, chromecast, anySession, inFront, (&inbox{}).send)
	if _, _, err := registry.Cast(Cast{ID: 3, UserID: owner, SenderDeviceID: tablet, ReceiverDeviceID: chromecast},
		opened(3, "secret")); err != nil {
		t.Fatal(err)
	}
	idle := registry.GuestCastsEndingIdle()
	if len(idle) != 1 || idle[0].ID != 2 {
		t.Errorf("the casts ending idle are %+v; want the cast to the guest by code alone", idle)
	}
}

// A guest receiver a traded grant made is named as its sender's Cast menu showed it, so its range is
// kept by that name (D602 §1); a guest receiver a device code made, and a device of the person's,
// are not, nor one EndGuests has ended.
func TestRegistry_GrantedGuestNameNamesAGuestReceiverAGrantMadeAlone(t *testing.T) {
	t.Parallel()
	registry, _ := guestOfThePhone()
	registry.ExpectGuestByCode(owner, laptop, phone, "Laptop")
	if name, isGranted := registry.GrantedGuestName(owner, television); name != "TV" || !isGranted {
		t.Errorf("GrantedGuestName(the guest a grant made) = %q, %v; want TV", name, isGranted)
	}
	if _, isGranted := registry.GrantedGuestName(owner, laptop); isGranted {
		t.Error("GrantedGuestName names the guest a device code made")
	}
	if _, isGranted := registry.GrantedGuestName(owner, phone); isGranted {
		t.Error("GrantedGuestName names a device of the person's")
	}
	if _, isGranted := registry.GrantedGuestName(partner, television); isGranted {
		t.Error("GrantedGuestName names another person's device")
	}
}
