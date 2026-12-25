// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/live"
)

// guestReceiverFor is a guest receiver the phone's grant for a Cast device named name signs in.
func (harness testHarness) guestReceiverFor(t *testing.T, phone, name string) api.TradeGuestGrantOutput {
	t.Helper()
	answer := harness.do(t, http.MethodPost, "/me/casts/guest-grants", phone, map[string]any{"receiverName": name})
	var granted api.GuestGrantOutput
	if err := json.Unmarshal([]byte(answer.body), &granted.Body); err != nil || answer.status != http.StatusCreated {
		t.Fatalf("POST /me/casts/guest-grants = %d %s", answer.status, answer.body)
	}
	return tradedGuest(t, harness.tradeGuestGrant(t, granted.Body.Grant))
}

// deviceDataSaver is what GET /me/devices/{id}/data-saver says to token of deviceID.
func (harness testHarness) deviceDataSaver(t *testing.T, token string, deviceID int64) api.DeviceDataSaverOutput {
	t.Helper()
	answer := harness.do(t, http.MethodGet, "/me/devices/"+strconv.FormatInt(deviceID, 10)+"/data-saver", token, nil)
	var said api.DeviceDataSaverOutput
	if err := json.Unmarshal([]byte(answer.body), &said.Body); err != nil || answer.status != http.StatusOK {
		t.Fatalf("GET device %d's data saver = %d %s", deviceID, answer.status, answer.body)
	}
	return said
}

// putDevice changes deviceID as token, and is the answer.
func (harness testHarness) putDevice(t *testing.T, token string, deviceID int64, change map[string]any) response {
	t.Helper()
	return harness.do(t, http.MethodPut, "/me/devices/"+strconv.FormatInt(deviceID, 10), token, change)
}

// A cast's receiver says nothing of its network: the core decides it, by whether the network it sees
// the receiver at is one of the person's limited ones, and plays it under the receiver's own quality,
// both chosen from the phone's remote; a change of the quality reaches a playback in progress as its
// chunks' ceiling, with no message to the receiver (D850 §1, §3, §4).
func TestDevices_ACastReceiversDataSaverIsChosenFromThePhoneAndAppliedByTheCore(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phone := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.keepFilmOnesTimeline(t)
	phoneSocket := harness.dialLive(t, phone)
	phoneSocket.awaitDevices(harness.thisDevice(t, phone))
	guest := harness.guestReceiverFor(t, phone, "Living room TV").Body
	guestSocket := harness.dialLive(t, guest.Token)
	guestSocket.awaitConnected()
	started := startedCast(t, harness.do(t, http.MethodPost, "/me/casts", phone,
		map[string]any{"toDeviceId": guest.DeviceID, "fileId": 1, "positionMs": 0}))
	guestSocket.await(live.MessageReceive,
		func(each live.Outbound) bool { return each.Receive.CastID == started.CastID })
	if uncapped := harness.playFor(t, guest.Token, chrome(1)); uncapped.Delivery != "direct" {
		t.Errorf("the receiver on a network not said limited started %+v; want it played as it is", uncapped)
	}
	change := map[string]any{"limitedNetworkCapKbps": 1000, "isNetworkLimited": true}
	if put := harness.putDevice(t, phone, guest.DeviceID, change); put.status != http.StatusNoContent {
		t.Fatalf("PUT the receiver's data saver = %d %s", put.status, put.body)
	}
	said := harness.deviceDataSaver(t, phone, guest.DeviceID).Body
	if said.LimitedNetworkCapKbps != 1000 || said.IsNetworkLimited == nil || !*said.IsNetworkLimited ||
		!said.IsNetworkNamed {
		t.Errorf("the receiver's data saver = %+v; want 1000 kbit/s on a named network said limited", said)
	}
	if got := harness.myLimitedPreferences(t, phone).LimitedNetworkCapKbps; got != 1296 {
		t.Errorf("the phone's own quality is %d kbit/s; want its own, Data saver's 1296", got)
	}
	capped := harness.playFor(t, guest.Token, chrome(1))
	if capped.Delivery != "hls" || capped.OnLadder == nil || capped.OnLadder.QualityKbps > 1000 {
		t.Fatalf("the receiver on its limited network started %+v (on its ladder: %+v); want its ladder under 1000",
			capped, capped.OnLadder)
	}
	harness.logs.AwaitEvent(t, "limitedQualityChosen", `"limitedNetworkCapKbps":1000`)
	chunk := api.Prefix + "/bytes/media/chunks/" + capped.MediaToken + "/q400k360p/00001.m4s"
	// Its share of the server's upload is a ceiling below 1000 already (D286 §5).
	shared := harness.getBytePath(t, chunk, guest.Token, true, "").header.Get(api.CeilingHeader)
	if put := harness.putDevice(t, phone, guest.DeviceID, map[string]any{"limitedNetworkCapKbps": 500}); put.status !=
		http.StatusNoContent {
		t.Fatalf("PUT the receiver's quality = %d %s", put.status, put.body)
	}
	if ceiling := harness.getBytePath(t, chunk, guest.Token, true, "").header.Get(api.CeilingHeader); ceiling != "500" {
		t.Errorf("after the quality was lowered while it played, its chunk says %q; want 500", ceiling)
	}
	if put := harness.putDevice(t, phone, guest.DeviceID, map[string]any{"isNetworkLimited": false}); put.status !=
		http.StatusNoContent {
		t.Fatalf("PUT the receiver's network not limited = %d %s", put.status, put.body)
	}
	ceiling := harness.getBytePath(t, chunk, guest.Token, true, "").header.Get(api.CeilingHeader)
	if ceiling != shared {
		t.Errorf("after its network was said not limited, its chunk says a ceiling of %q; want its share's, %q",
			ceiling, shared)
	}
}

// A device's data saver lists the rungs its playback in progress is offered, lowest first, each its
// rate and height, for a remote with no picture of its own to choose its quality from: none while it
// plays the film's own file, though the start keeps a ladder for its player to go over to, until its
// player asks for the ladder's chunks (D850 §3).
func TestDevices_ADevicesDataSaverListsItsPlaybacksRungs(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.keepFilmOnesTimeline(t)
	device := harness.thisDevice(t, user)
	if direct := harness.play(t, user, chrome(1)); direct.Delivery != "direct" {
		t.Fatalf("film 1 started %+v; want it played as it is", direct)
	}
	if rungs := harness.deviceDataSaver(t, user, device).Body.Rungs; len(rungs) != 0 {
		t.Errorf("playing the film's own file, its data saver lists %+v; want no rungs", rungs)
	}
	twin := chrome(1)
	twin["hasGivenUpOwnPicture"] = true
	laddered := harness.play(t, user, twin)
	if rungs := harness.deviceDataSaver(t, user, device).Body.Rungs; len(rungs) != 0 {
		t.Errorf("before its player asks for the ladder's chunks, its data saver lists %+v; want no rungs", rungs)
	}
	chunks := api.Prefix + "/bytes/media/chunks/" + laddered.MediaToken
	if read := harness.getBytePath(t, chunks+"/master.m3u8", user, true, ""); read.status != http.StatusOK {
		t.Fatalf("GET its master playlist = %d %s", read.status, read.body)
	}
	// The chunk asked for is still being made, which its ask says (425); asked for, it is fetched.
	if read := harness.getBytePath(t, chunks+"/q400k360p/00001.m4s", user, true, ""); read.status != http.StatusOK &&
		read.status != http.StatusTooEarly {
		t.Fatalf("GET its first chunk = %d %s", read.status, read.body)
	}
	// Film 1's picture says no width, so its playlist gives its rungs no height (chunks'
	// TestLadder_EachRungSaysItsPicturesHeight holds the heights).
	rungs := harness.deviceDataSaver(t, user, device).Body.Rungs
	want := []api.OfferedRung{{Kbps: 496}, {Kbps: 796}, {Kbps: 1296}, {Kbps: 2096}}
	if !slices.Equal(rungs, want) {
		t.Errorf("on its ladder, its data saver lists %+v; want %+v, lowest first", rungs, want)
	}
}

// A Google Cast device's data saver, chosen from the phone's remote, is kept by its person and its
// name: their next cast to a Cast device of that name starts at it, though each cast's receiver is a
// device made for that cast alone, and one of another name at Data saver's (D850 §5, as D602 §1). A
// network the core has not seen the device at cannot be said limited, and no one changes a device
// not theirs.
func TestGuestReceiver_ACastDevicesDataSaverIsKeptForThePersonsNextCastToItsName(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phone := harness.createAdminAndSignIn(t)
	first := harness.guestReceiverFor(t, phone, "Living room TV").Body
	if put := harness.putDevice(t, phone, first.DeviceID, map[string]any{"isNetworkLimited": true}); put.status !=
		http.StatusConflict {
		t.Errorf("PUT the network of a receiver never seen limited = %d %s; want 409", put.status, put.body)
	}
	if put := harness.putDevice(t, phone, first.DeviceID, map[string]any{"limitedNetworkCapKbps": 3000}); put.status !=
		http.StatusNoContent {
		t.Fatalf("PUT the receiver's quality = %d %s", put.status, put.body)
	}
	if said := harness.deviceDataSaver(t, phone, first.DeviceID).Body; said.IsNetworkLimited != nil {
		t.Errorf("a receiver never seen says its network is %v; want nothing said", *said.IsNetworkLimited)
	}
	next := harness.guestReceiverFor(t, phone, "Living room TV").Body
	if got := harness.deviceDataSaver(t, phone, next.DeviceID).Body.LimitedNetworkCapKbps; got != 3000 {
		t.Errorf("the next cast to the same name plays at %d kbit/s; want the 3000 chosen for it", got)
	}
	other := harness.guestReceiverFor(t, phone, "Kitchen TV").Body
	if got := harness.deviceDataSaver(t, phone, other.DeviceID).Body.LimitedNetworkCapKbps; got != 1296 {
		t.Errorf("a cast to another name plays at %d kbit/s; want Data saver's, 1296", got)
	}
	harness.logs.AwaitEvent(t, "limitedQualityChosen", `"limitedNetworkCapKbps":3000`)
	if put := harness.putDevice(t, phone, 9999, map[string]any{"limitedNetworkCapKbps": 500}); put.status !=
		http.StatusNotFound {
		t.Errorf("PUT a quality for a device not the person's = %d; want 404", put.status)
	}
	path := fmt.Sprintf("/me/devices/%d/data-saver", 9999)
	if got := harness.do(t, http.MethodGet, path, phone, nil); got.status != http.StatusNotFound {
		t.Errorf("GET a device not the person's data saver = %d; want 404", got.status)
	}
}
