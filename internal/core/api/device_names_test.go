// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/live"
)

// Every sign-in of the harness names its device testDevice.Name, so a person's second and third
// devices are its namesakes, told apart by a number (D875 §11).
var (
	secondDeviceName = testDevice.Name + " (2)"
	thirdDeviceName  = testDevice.Name + " (3)"
)

// A cast names its sender and its receiver as the person's list does, each with its number among the
// devices of its name, and the receiver is told who casts by that name (D875 §11); the list gives
// each device's name as given, which a rename starts from, and its number beside it.
func TestCast_ADevicesNameCarriesItsNumberAmongItsNamesakes(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	macToken := harness.signIn(t, "owner", "owner-password")
	television, mac := harness.thisDevice(t, tvToken), harness.thisDevice(t, macToken)
	macSocket := harness.dialLive(t, macToken)
	macSocket.awaitDevices(mac)
	started := startedCast(t, harness.startCast(t, tvToken, mac, 0))
	if started.SenderName != secondDeviceName || started.ReceiverName != thirdDeviceName {
		t.Errorf("the cast is from %q to %q; want from %q to %q",
			started.SenderName, started.ReceiverName, secondDeviceName, thirdDeviceName)
	}
	received := macSocket.await(live.MessageReceive, func(live.Outbound) bool { return true }).Receive
	if received.FromDeviceName != secondDeviceName {
		t.Errorf("the Mac was handed a cast from %q; want %q", received.FromDeviceName, secondDeviceName)
	}
	var devices api.DevicesOutput
	listed := harness.do(t, http.MethodGet, "/me/devices", phoneToken, nil)
	if err := json.Unmarshal([]byte(listed.body), &devices.Body); err != nil {
		t.Fatalf("GET /me/devices = %d %s", listed.status, listed.body)
	}
	numbers := map[int64]int{television: 2, mac: 3}
	for _, device := range devices.Body.Devices {
		if device.Name != testDevice.Name || device.NameNumber != numbers[device.ID] {
			t.Errorf("device %d is listed as %q numbered %d; want %q numbered %d",
				device.ID, device.Name, device.NameNumber, testDevice.Name, numbers[device.ID])
		}
	}
}

// What a device plays is listed to another of the person's under its name with its number among the
// devices of that name (D875 §11).
func TestMyPlaying_ADevicesNameCarriesItsNumberAmongItsNamesakes(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phone := harness.createAdminAndSignIn(t)
	tv := harness.signIn(t, "owner", "owner-password")
	phoneLive := harness.dialLive(t, phone)
	phoneLive.awaitOwnSession()
	own := harness.dialLive(t, tv).awaitOwnSession()
	player := harness.dialTogetherSignedIn(t, own.MembershipCredential, tv)
	player.awaitWelcome()
	putOn(player, player, 1)
	phoneLive.await(live.MessagePlaying, func(live.Outbound) bool { return true })
	listed := harness.myPlaying(t, phone)
	if len(listed) != 1 || listed[0].Name != testDevice.Name || listed[0].NameNumber != 2 {
		t.Errorf("the phone is shown %+v playing; want the TV's, named %q", listed, secondDeviceName)
	}
}

// The device a person's Watch Together session is on is named to their other device with its number
// among the devices of its name (D875 §11).
func TestTogether_TheDeviceASessionIsOnIsNamedWithItsNumberAmongItsNamesakes(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phone := harness.createAdminAndSignIn(t)
	laptop := harness.signIn(t, "owner", "owner-password")
	opened := harness.openTogether(t, laptop)
	harness.dialTogetherSignedIn(t, opened.Body.MembershipCredential, laptop).awaitWelcome()
	hosted := harness.mine(t, phone).Body.Sessions
	if len(hosted) != 1 || hosted[0].DeviceName != secondDeviceName {
		t.Errorf("the phone is told of %+v; want the session on %q", hosted, secondDeviceName)
	}
}
