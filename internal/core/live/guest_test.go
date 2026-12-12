// SPDX-License-Identifier: AGPL-3.0-or-later

package live

import (
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/together"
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
	if _, err := registry.End(owner, phone, 2, together.CastStopped); err != nil {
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
	if _, err := registry.End(owner, phone, 2, together.CastStopped); err != nil {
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
	if _, err := registry.End(owner, television, 2, together.CastStopped); err != nil {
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

// A guest receiver's connection opening tells each page of the device that sent its grant that it is
// ready, with the device the core made of it and its name (D684 §1); no other device of the person's
// and no other person is told, and a sender with no page connected makes nothing fail.
func TestRegistry_AGuestReceiverConnectingTellsItsSenderItIsReady(t *testing.T) {
	t.Parallel()
	registry := NewRegistry(handedNothing, minted(), newClock(), quietLogger())
	phoneBox, secondPhoneTab, laptopBox, partnerBox, tvBox := &inbox{}, &inbox{}, &inbox{}, &inbox{}, &inbox{}
	registry.Connect(owner, phone, anySession, inFront, phoneBox.send)
	registry.Connect(owner, phone, anySession, behind, secondPhoneTab.send)
	registry.Connect(owner, laptop, anySession, inFront, laptopBox.send)
	registry.Connect(partner, 20, anySession, inFront, partnerBox.send)
	registry.ExpectGuest(owner, television, phone, "TV")
	if _, isTold := phoneBox.last(MessageGuestReady); isTold {
		t.Fatal("the phone was told its guest receiver is ready before its connection opened")
	}
	registry.Connect(owner, television, anySession, inFront, tvBox.send)
	for _, box := range []*inbox{phoneBox, secondPhoneTab} {
		ready, isTold := box.last(MessageGuestReady)
		if !isTold || ready.GuestReady == nil ||
			*ready.GuestReady != (GuestReady{ReceiverDeviceID: television, ReceiverName: "TV"}) {
			t.Errorf("a page of the sender was told %+v; want the television ready, named TV", ready.GuestReady)
		}
	}
	for name, box := range map[string]*inbox{"laptop": laptopBox, "partner": partnerBox, "receiver": tvBox} {
		if box.count(MessageGuestReady) != 0 {
			t.Errorf("the %s was told a guest receiver is ready", name)
		}
	}

	// A sender with no page connected is told nothing, and its receiver is cast to all the same once
	// the sender connects.
	const chromecast, tablet = int64(13), int64(14)
	registry.ExpectGuest(owner, chromecast, tablet, "Chromecast")
	registry.Connect(owner, chromecast, anySession, inFront, (&inbox{}).send)
	if told := phoneBox.count(MessageGuestReady); told != 1 {
		t.Errorf("the phone was told of %d guest receivers ready; want its own alone", told)
	}
	registry.Connect(owner, tablet, anySession, inFront, (&inbox{}).send)
	if _, _, err := registry.Cast(Cast{ID: 3, UserID: owner, SenderDeviceID: tablet, ReceiverDeviceID: chromecast},
		opened(3, "secret")); err != nil {
		t.Errorf("the cast to the guest receiver of a sender connected after it failed: %v", err)
	}
}

// A guest receiver a device code made, and one already cast to, tells its sender nothing as it
// connects (D684 §1): the word is for the page waiting on a grant's receiver alone.
func TestRegistry_OnlyAGrantsGuestReceiverNotYetCastToIsToldReady(t *testing.T) {
	t.Parallel()
	registry, phoneBox := guestOfThePhone()
	if _, _, err := registry.Cast(Cast{ID: 2, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television},
		opened(2, "secret")); err != nil {
		t.Fatal(err)
	}
	registry.Connect(owner, television, anySession, inFront, (&inbox{}).send) // loaded again, cast to
	registry.ExpectGuestByCode(owner, laptop, phone, "Laptop")
	registry.Connect(owner, laptop, anySession, inFront, (&inbox{}).send)
	if told := phoneBox.count(MessageGuestReady); told != 1 {
		t.Errorf("the phone was told %d times a guest receiver is ready; want once, its grant's first connecting", told)
	}
}

// A cast to a Google Cast device that a person stops while its guest receiver's live connection is
// open is said, in the sending message that ends it, to every page of its sender alone, to have been
// stopped with its receiver still its own (D686 §1): the page stops the Cast session on that word.
func TestRegistry_ACastStoppedWithItsGuestReceiverConnectedIsSaidSoToItsSender(t *testing.T) {
	t.Parallel()
	registry, phoneBox := guestOfThePhone()
	secondPhoneTab := &inbox{}
	registry.Connect(owner, phone, anySession, behind, secondPhoneTab.send)
	if _, _, err := registry.Cast(Cast{ID: 2, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television},
		opened(2, "secret")); err != nil {
		t.Fatal(err)
	}
	if _, err := registry.End(owner, phone, 2, together.CastStopped); err != nil {
		t.Fatal(err)
	}
	for _, box := range []*inbox{phoneBox, secondPhoneTab} {
		ended, isTold := box.last(MessageSending)
		if !isTold || ended.Sending != nil || ended.StoppedWithItsReceiver == nil ||
			*ended.StoppedWithItsReceiver != (StoppedCast{CastID: 2}) {
			t.Errorf("a page of the sender was told %+v as its cast stopped; want no cast sent, cast 2 stopped "+
				"with its receiver", ended)
		}
	}
}

// A cast is not said to have been stopped with its receiver where it ended any other way, its
// receiver gone (D555 §3) among them, nor where a person stopped it while its guest receiver's live
// connection was closed, as a receiver another sender took has closed it, nor where its receiver is
// no Google Cast device's (D686 §1).
func TestRegistry_ACastIsNotSaidStoppedWithItsReceiverWhereItEndedOtherwise(t *testing.T) {
	t.Parallel()
	ends := map[string]func(registry *Registry) error{
		"ended as its receiver was gone": func(registry *Registry) error {
			_, err := registry.EndHubEnded(owner, 2)
			return err
		},
		"ended for its receiver gone by a device": func(registry *Registry) error {
			_, err := registry.End(owner, phone, 2, together.CastReceiverGone)
			return err
		},
		"stopped with its receiver's connection closed": func(registry *Registry) error {
			for _, each := range registry.people[owner].connections {
				if each.deviceID == television {
					registry.Disconnect(Connection{ID: each.id, UserID: owner, DeviceID: television})
				}
			}
			_, err := registry.End(owner, phone, 2, together.CastStopped)
			return err
		},
	}
	for name, end := range ends {
		registry, phoneBox := guestOfThePhone()
		if _, _, err := registry.Cast(Cast{ID: 2, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television},
			opened(2, "secret")); err != nil {
			t.Fatal(err)
		}
		if err := end(registry); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if ended, _ := phoneBox.last(MessageSending); ended.Sending != nil || ended.StoppedWithItsReceiver != nil {
			t.Errorf("%s: the sender was told %+v; want no cast sent, and no word of its receiver", name, ended)
		}
	}

	// A receiver that is a device of the person's own, or a guest a device code made, is no Google
	// Cast device's.
	for name, expect := range map[string]func(registry *Registry){
		"a device of the person's own": func(*Registry) {},
		"a guest a device code made": func(registry *Registry) {
			registry.ExpectGuestByCode(owner, television, phone, "TV")
		},
	} {
		registry := NewRegistry(handedNothing, minted(), newClock(), quietLogger())
		phoneBox := &inbox{}
		registry.Connect(owner, phone, anySession, inFront, phoneBox.send)
		expect(registry)
		registry.Connect(owner, television, anySession, inFront, (&inbox{}).send)
		if _, _, err := registry.Cast(Cast{ID: 2, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television},
			opened(2, "secret")); err != nil {
			t.Fatal(err)
		}
		if _, err := registry.End(owner, phone, 2, together.CastStopped); err != nil {
			t.Fatal(err)
		}
		if ended, _ := phoneBox.last(MessageSending); ended.StoppedWithItsReceiver != nil {
			t.Errorf("a cast to %s, stopped: the sender was told %+v; want no word of its receiver", name, ended)
		}
	}
}
