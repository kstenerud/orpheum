// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/live"
)

// listedIn is the device id lists, and whether it lists it.
func listedIn(listed []api.LocalDeviceBody, id int64) (api.LocalDeviceBody, bool) {
	for _, each := range listed {
		if each.DeviceID == id {
			return each, true
		}
	}
	return api.LocalDeviceBody{}, false
}

// One read lists the asking device, and each other device of the person's on its network with a tab in
// front, film or none, as one a cast may go to now; a device on another network is not listed (D875 §7
// item 1, same-network.md §2).
func TestLocalDevices_ListsTheDevicesOnTheAskersNetworkWithWhetherACastGoesToThem(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	laptopToken := harness.signIn(t, "owner", "owner-password")
	phone, television := harness.thisDevice(t, phoneToken), harness.thisDevice(t, tvToken)
	laptop := harness.thisDevice(t, laptopToken)
	harness.dialLive(t, phoneToken).awaitConnected()
	harness.dialLive(t, tvToken).awaitConnected()
	harness.dialLive(t, laptopToken).awaitConnected()
	harness.seenFrom(t, laptopToken, awayAddress)
	listed := harness.localDevices(t, phoneToken)
	if here, isListed := listedIn(listed, phone); !isListed || !here.IsThisDevice || here.CanCastTo ||
		here.Kind != "orpheum" {
		t.Errorf("the phone lists itself as %+v (listed %t); want this device, no cast to it", here, isListed)
	}
	if tv, isListed := listedIn(listed, television); !isListed || !tv.CanCastTo || tv.Film != nil {
		t.Errorf("the phone lists the TV as %+v (listed %t); want it, a cast going to it, no film", tv, isListed)
	}
	if away, isListed := listedIn(listed, laptop); isListed {
		t.Errorf("the phone lists the laptop, on another network, as %+v; want it not listed", away)
	}
}

// A device receiving a cast from another of the person's is listed with its sender and the cast's id,
// which a move names as shown (D875 §5); to the receiver, the device casting to it is no device to
// cast to, which would close a loop (D875 §7 item 1).
func TestLocalDevices_AReceiverIsListedWithItsSenderAndTheCast(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	phone, television := harness.thisDevice(t, phoneToken), harness.thisDevice(t, tvToken)
	harness.dialLive(t, phoneToken).awaitConnected()
	harness.dialLive(t, tvToken).awaitConnected()
	started := startedCast(t, harness.startCast(t, phoneToken, television, 0))
	tv, _ := listedIn(harness.localDevices(t, phoneToken), television)
	want := api.CastSenderBody{DeviceID: phone, Name: testDevice.Name, CastID: started.CastID}
	if tv.Sender == nil || *tv.Sender != want {
		t.Errorf("the phone lists the TV with sender %+v; want %+v", tv.Sender, want)
	}
	if sender, isListed := listedIn(harness.localDevices(t, tvToken), phone); !isListed || sender.CanCastTo {
		t.Errorf("the TV lists the phone casting to it as %+v (listed %t); want it listed, no cast to it",
			sender, isListed)
	}
}

// A device casting with no film is listed with its receiver, which its row names as Ready on it, as
// its own row does, not as idle (the torture walk on staging, 2026-12-28: a Chromecast's film ended).
func TestLocalDevices_ASenderWithNoFilmIsListedWithItsReceiver(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	laptopToken := harness.signIn(t, "owner", "owner-password")
	phone, television := harness.thisDevice(t, phoneToken), harness.thisDevice(t, tvToken)
	harness.dialLive(t, phoneToken).awaitConnected()
	harness.dialLive(t, tvToken).awaitConnected()
	harness.dialLive(t, laptopToken).awaitConnected()
	started := startedCast(t, harness.startCast(t, phoneToken, television, 0))
	sender, isListed := listedIn(harness.localDevices(t, laptopToken), phone)
	if !isListed || sender.Film != nil || sender.Receiver == nil || sender.Receiver.CastID != started.CastID {
		t.Errorf("the laptop lists the phone casting with no film as %+v (listed %t); want it with its receiver",
			sender, isListed)
	}
}

// A receiver plays no session of its own, so it is listed with the film its sender plays, which sorts
// it among the devices playing (the owner, 2026-12-28; D875 §1).
func TestLocalDevices_AReceiverIsListedWithItsSendersFilm(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	mac := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	phoneToken := harness.signIn(t, "owner", "owner-password")
	tvToken := harness.signIn(t, "owner", "owner-password")
	television := harness.thisDevice(t, tvToken)
	phoneLive := harness.dialLive(t, phoneToken)
	phoneLive.awaitOwnSession()
	harness.dialLive(t, tvToken).awaitConnected()
	own := harness.dialLive(t, mac).awaitOwnSession()
	player := harness.dialTogetherSignedIn(t, own.MembershipCredential, mac)
	player.awaitWelcome()
	putOn(player, player, 1)
	phoneLive.await(live.MessagePlaying, func(live.Outbound) bool { return true })
	startedCast(t, harness.startCast(t, mac, television, 0))
	tv, isListed := listedIn(harness.localDevices(t, phoneToken), television)
	if !isListed || tv.Film == nil || tv.Film.FileID != 1 || tv.Film.SessionID != own.SessionID ||
		tv.Receiver != nil {
		t.Errorf("the phone lists the TV as %+v (listed %t); want film 1 of the Mac's session, on its own screen",
			tv, isListed)
	}
}

// A device of the person's moving to another network tells their pages, whose lists of the devices on
// their own network change by it, as a film's change does (D875 §7 item 1).
func TestLocalDevices_PagesAreToldWhenADeviceMovesNetwork(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	laptopToken := harness.signIn(t, "owner", "owner-password")
	phone, laptop := harness.thisDevice(t, phoneToken), harness.thisDevice(t, laptopToken)
	phoneLive := harness.dialLive(t, phoneToken)
	harness.dialLive(t, laptopToken).awaitConnected()
	phoneLive.awaitDevices(phone, laptop)
	harness.seenFrom(t, laptopToken, awayAddress)
	phoneLive.await(live.MessagePlaying, func(live.Outbound) bool { return true })
}
