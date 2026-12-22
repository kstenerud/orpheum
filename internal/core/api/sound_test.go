// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// shelveSurroundFilm adds file 4 to shelveFilms' library: an MP4 whose sound is 5.1 AAC, which a
// browser listing aac-multi plays as it is; it has a length, so it is cut on time when converted.
func (harness testHarness) shelveSurroundFilm(t *testing.T) {
	t.Helper()
	probe := `{"format":{"formatNames":["mov","mp4","m4a"],"durationMs":1200000},"streams":[` +
		`{"kind":"video","codec":"h264","codecProfile":"High","video":{"pixelFormat":"yuv420p"}},` +
		`{"streamIndex":1,"kind":"audio","codec":"aac","codecProfile":"LC","audio":{"channelCount":6}}]}`
	librarytest.File(t, harness.database, librarytest.FileSpec{
		ID: 4, LibraryID: 1, NodeID: 1, Path: "/media/Loud (2008).mp4", SizeBytes: 10,
		PayloadHash: []byte{0x1a, 0x1b}, Filing: "listed",
	})
	librarytest.Probe(t, harness.database, librarytest.ProbeSpec{FileID: 4, ProbeJSON: probe, DurationMs: 1200000})
}

// thisDeviceID is the device a session is on, from its list of devices.
func (harness testHarness) thisDeviceID(t *testing.T, token string) int64 {
	t.Helper()
	answer := harness.do(t, http.MethodGet, "/me/devices", token, nil)
	var listed struct {
		Devices []struct {
			ID           int64 `json:"id"`
			IsThisDevice bool  `json:"isThisDevice"`
		} `json:"devices"`
	}
	if err := json.Unmarshal([]byte(answer.body), &listed); err != nil {
		t.Fatalf("GET /me/devices = %d %s", answer.status, answer.body)
	}
	for _, device := range listed.Devices {
		if device.IsThisDevice {
			return device.ID
		}
	}
	t.Fatalf("no device of the session's in %s", answer.body)
	return 0
}

// surroundFormats are Chrome's playable formats for file 4, with aac-multi, so its 5.1 sound plays as it is.
func surroundFormats() map[string]any {
	body := chrome(4)
	body["playableFormats"] = map[string]any{
		"videoCodecs": []string{"hevc-sdr", "h264-sdr"}, "audioCodecs": []string{"aac-stereo", "aac-multi"},
		"subtitleFormats": []string{"ass", "webvtt"}, "containers": []string{"mp4"},
	}
	return body
}

func (harness testHarness) playFor(t *testing.T, token string, body map[string]any) decision {
	t.Helper()
	answer := harness.do(t, http.MethodPost, "/playback", token, body)
	var answered decision
	if err := json.Unmarshal([]byte(answer.body), &answered); err != nil || answer.status != http.StatusOK {
		t.Fatalf("POST /playback = %d %s", answer.status, answer.body)
	}
	return answered
}

// A film's surround sound plays as it is where the browser plays it, with nothing asked of the
// device, until its person turns the dialogue boost on: the server must make that mix, so the film
// plays from its ladder, its boosted mix among its sounds (D336 §1, §2, §4, D344 §1).
func TestPlayback_ASurroundSoundPlaysAsItIsUntilThePersonTurnsTheBoostOn(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.shelveSurroundFilm(t)
	first := harness.playFor(t, user, surroundFormats())
	if first.Delivery != "direct" || len(first.NotDirectReasons) != 0 {
		t.Errorf("5.1 the browser plays, the boost off: %s %v, want direct: it plays as it is",
			first.Delivery, first.NotDirectReasons)
	}
	turnOn := map[string]bool{"isDialogueBoostOn": true}
	if status := harness.do(t, http.MethodPut, "/me/preferences", user, turnOn).status; status != http.StatusNoContent {
		t.Fatalf("PUT the boost: %d", status)
	}
	got := harness.playFor(t, user, surroundFormats())
	isBoosted := false
	for _, sound := range got.Tracks.Sounds {
		isBoosted = isBoosted || sound.IsBoosted
	}
	if got.Delivery != "hls" || !slices.Equal(got.NotDirectReasons, []string{"dialogueBoost"}) || !isBoosted {
		t.Errorf("5.1 with the boost on: %s %v, a boosted mix %v; want converted for dialogueBoost, with it",
			got.Delivery, got.NotDirectReasons, isBoosted)
	}
	if stereo := harness.playFor(t, user, chrome(1)); stereo.Delivery != "direct" {
		t.Errorf("a stereo film with the boost on: %s, want direct: there is no centre to raise", stereo.Delivery)
	}
}

// A person playing with the dialogue boost starts on their track's boosted mix, which their player
// starts on: the start makes it beside the picture and carries its playlist, not the standard
// sound's, which their player never asks for (staging, 2026-12-06; D624 §1).
func TestPlayback_ABoostedStartMakesTheBoostedMixBesideItsPicture(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.shelveSurroundFilm(t)
	librarytest.Stream(t, harness.database,
		librarytest.StreamSpec{BytesFile: 4, StreamIndex: 1, Kind: "audio", Codec: "aac", ChannelCount: 6})
	turnOn := map[string]bool{"isDialogueBoostOn": true}
	if status := harness.do(t, http.MethodPut, "/me/preferences", user, turnOn).status; status != http.StatusNoContent {
		t.Fatalf("PUT the boost: %d", status)
	}
	started := harness.playFor(t, user, surroundFormats())
	if started.OnLadder == nil || started.OnLadder.Playlists == nil || started.OnLadder.Playlists.Sound == nil {
		t.Fatalf("a boosted start of film 4 was offered %+v; want its ladder's first playlists", started.OnLadder)
	}
	if sound := started.OnLadder.Playlists.Sound.URL; !strings.Contains(sound, "/sound0-boost-") {
		t.Errorf("a boosted start's sound is %s; want the boosted mix its player starts on", sound)
	}
	harness.logs.AwaitEvent(t, "chunkRunQueued", `"stream":"sound0-boost-`)
}

func TestFilePreferences_TheDialogueBoostIsThePersonsInEveryFile(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	boostOf := func(fileID int64) bool {
		t.Helper()
		answer := harness.do(t, http.MethodPost, "/playback", user, chrome(fileID))
		var answered struct {
			Preferences struct {
				IsDialogueBoostOn bool `json:"isDialogueBoostOn"`
			} `json:"preferences"`
		}
		if err := json.Unmarshal([]byte(answer.body), &answered); err != nil {
			t.Fatalf("POST /playback = %d %s", answer.status, answer.body)
		}
		return answered.Preferences.IsDialogueBoostOn
	}
	if boostOf(2) {
		t.Error("before any choice: the boost is on, want off (D222)")
	}
	turnOn := map[string]bool{"isDialogueBoostOn": true}
	if status := harness.do(t, http.MethodPut, "/me/preferences", user, turnOn).status; status != http.StatusNoContent {
		t.Fatalf("PUT the boost: %d", status)
	}
	if !boostOf(2) || !boostOf(1) {
		t.Error("after turning it on in one file: want it on in that file and the next (D83)")
	}
	turnOff := map[string]bool{"isDialogueBoostOn": false}
	if status := harness.do(t, http.MethodPut, "/me/preferences", user,
		turnOff).status; status != http.StatusNoContent {
		t.Fatalf("PUT the boost off: %d", status)
	}
	if boostOf(2) {
		t.Error("after turning it off: want it off everywhere")
	}
}

// No one is asked how their device makes sound (D336 §4): nothing the API documents names it, and a
// change to a device that says only that is refused, naming nothing it changes.
func TestDevices_NothingTheAPIDocumentsAsksHowADeviceMakesSound(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	served := harness.do(t, http.MethodGet, "/openapi.json", "", nil)
	var document struct {
		Components struct {
			Schemas map[string]struct {
				Properties map[string]json.RawMessage `json:"properties"`
			} `json:"schemas"`
		} `json:"components"`
	}
	if err := json.Unmarshal([]byte(served.body), &document); err != nil {
		t.Fatalf("GET /openapi.json = %d: %v", served.status, err)
	}
	for name, schema := range document.Components.Schemas {
		if _, isNamed := schema.Properties["audioOutput"]; isNamed {
			t.Errorf("%s names audioOutput, want no schema to ask how a device makes sound", name)
		}
	}
	device := "/me/devices/" + strconv.FormatInt(harness.thisDeviceID(t, user), 10)
	changed := harness.do(t, http.MethodPut, device, user, map[string]string{"audioOutput": "receiver"})
	if changed.status < 400 || changed.status >= 500 {
		t.Errorf("PUT audioOutput alone = %d, want refused: a device's sound is asked of no one", changed.status)
	}
}

// A device's sound offset is its own, kept by the core: set on the device, it comes with every
// playback the device asks for, later or earlier, and within 2 s either way (the owner's TCL TV,
// 2026-10-24).
func TestPlayback_ADevicesSoundOffsetIsKeptAndComesWithItsPlaybacks(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	device := "/me/devices/" + strconv.FormatInt(harness.thisDeviceID(t, user), 10)
	offsetOf := func() int64 {
		t.Helper()
		answer := harness.do(t, http.MethodPost, "/playback", user, chrome(1))
		var answered struct {
			SoundOffsetMs int64 `json:"soundOffsetMs"`
		}
		if err := json.Unmarshal([]byte(answer.body), &answered); err != nil || answer.status != http.StatusOK {
			t.Fatalf("POST /playback = %d %s", answer.status, answer.body)
		}
		return answered.SoundOffsetMs
	}
	setOffset := func(ms int64) int {
		return harness.do(t, http.MethodPut, device, user, map[string]int64{"soundOffsetMs": ms}).status
	}
	if got := offsetOf(); got != 0 {
		t.Errorf("a device that set none: %d ms, want 0", got)
	}
	for _, kept := range []int64{600, -450} {
		if status := setOffset(kept); status != http.StatusNoContent {
			t.Fatalf("PUT soundOffsetMs %d: %d", kept, status)
		}
		if got := offsetOf(); got != kept {
			t.Errorf("after the device set %d ms: %d ms", kept, got)
		}
		// each setting and each playback's offset are in the log, for a device's test to be read
		// there (the owner, 2026-11-06)
		harness.logs.AwaitEvent(t, "soundOffsetSet",
			`"soundOffsetMs":`+strconv.FormatInt(kept, 10))
		harness.logs.AwaitEvent(t, "playbackStarted", `"soundOffsetMs":`+strconv.FormatInt(kept, 10))
	}
	for _, refused := range []int64{-2050, 2050} {
		if status := setOffset(refused); status < 400 || status >= 500 {
			t.Errorf("an offset of %d ms: %d, want refused", refused, status)
		}
	}
}

// GET /me's device says its sound offset, so a Watch Together guest's control starts from it with
// no read of the person's devices (D480 §5).
func TestMe_TheSessionsDeviceSaysItsSoundOffset(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	device := "/me/devices/" + strconv.FormatInt(harness.thisDeviceID(t, user), 10)
	if set := harness.do(t, http.MethodPut, device, user, map[string]int64{"soundOffsetMs": 350}); set.status !=
		http.StatusNoContent {
		t.Fatalf("PUT soundOffsetMs: %d", set.status)
	}
	var signedIn struct {
		Device *struct {
			SoundOffsetMs int64 `json:"soundOffsetMs"`
		} `json:"device"`
	}
	harness.readJSON(t, "/me", user, &signedIn)
	if signedIn.Device == nil || signedIn.Device.SoundOffsetMs != 350 {
		t.Errorf("GET /me's device = %+v; want its sound offset, 350 ms", signedIn.Device)
	}
}

// The person's list of devices says each one's sound offset (the owner, 2026-11-06: "Put a control
// in watch together").
func TestDevices_ListEachDevicesSoundOffset(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	id := harness.thisDeviceID(t, user)
	device := "/me/devices/" + strconv.FormatInt(id, 10)
	set := harness.do(t, http.MethodPut, device, user, map[string]int64{"soundOffsetMs": -200})
	if set.status != http.StatusNoContent {
		t.Fatalf("PUT soundOffsetMs: %d", set.status)
	}
	answer := harness.do(t, http.MethodGet, "/me/devices", user, nil)
	var listed struct {
		Devices []struct {
			ID            int64 `json:"id"`
			SoundOffsetMs int64 `json:"soundOffsetMs"`
		} `json:"devices"`
	}
	if err := json.Unmarshal([]byte(answer.body), &listed); err != nil || answer.status != http.StatusOK {
		t.Fatalf("GET /me/devices = %d %s", answer.status, answer.body)
	}
	for _, each := range listed.Devices {
		if each.ID == id && each.SoundOffsetMs == -200 {
			return
		}
	}
	t.Errorf("devices = %+v; want device %d at -200 ms", listed.Devices, id)
}

// rangeDecision is the part of a playback's answer that says its sound's range.
type rangeDecision struct {
	Delivery         string   `json:"delivery"`
	NotDirectReasons []string `json:"notDirectReasons"`
	Preferences      struct {
		SoundRangeMode string `json:"soundRangeMode"`
	} `json:"preferences"`
}

// A device plays at the full range until its person chooses another on it: night mode then makes the
// film's sound on the server, compressed, so a film whose sound the browser plays as it is leaves its
// own file for its ladder, and the playback says the range it was made at. The choice is the
// device's: the person's other device plays the film as it is (D336 §2, §5; D103).
func TestPlayback_NightModeIsTheDevicesAndMakesItsSoundOnTheServer(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	other := harness.signIn(t, "owner", "owner-password")
	harness.shelveFilms(t)
	harness.shelveSurroundFilm(t)
	play := func(token string) rangeDecision {
		t.Helper()
		answer := harness.do(t, http.MethodPost, "/playback", token, surroundFormats())
		var answered rangeDecision
		if err := json.Unmarshal([]byte(answer.body), &answered); err != nil || answer.status != http.StatusOK {
			t.Fatalf("POST /playback = %d %s", answer.status, answer.body)
		}
		return answered
	}
	rangeOf := func(token string) string {
		t.Helper()
		var mine api.MyPreferencesBody
		answer := harness.do(t, http.MethodGet, "/me/preferences", token, nil)
		if err := json.Unmarshal([]byte(answer.body), &mine); err != nil {
			t.Fatalf("GET /me/preferences = %d %s", answer.status, answer.body)
		}
		return mine.SoundRangeMode
	}
	expect := func(when, token string, want rangeDecision) {
		t.Helper()
		got := play(token)
		if got.Delivery != want.Delivery || !slices.Equal(got.NotDirectReasons, want.NotDirectReasons) ||
			got.Preferences.SoundRangeMode != want.Preferences.SoundRangeMode ||
			rangeOf(token) != want.Preferences.SoundRangeMode {
			t.Errorf("%s: %+v, kept %q; want %+v", when, got, rangeOf(token), want)
		}
	}
	atFull := rangeDecision{Delivery: "direct"}
	atFull.Preferences.SoundRangeMode = "full"
	expect("before any choice", user, atFull)
	put := func(soundRangeMode string) int {
		body := map[string]string{"soundRangeMode": soundRangeMode}
		return harness.do(t, http.MethodPut, "/me/preferences", user, body).status
	}
	if status := put("night"); status != http.StatusNoContent {
		t.Fatalf("PUT night mode: %d", status)
	}
	atNight := rangeDecision{Delivery: "hls", NotDirectReasons: []string{"soundRangeMode"}}
	atNight.Preferences.SoundRangeMode = "night"
	expect("in night mode", user, atNight)
	expect("the person's other device", other, atFull)
	if status := put("loud"); status != http.StatusUnprocessableEntity {
		t.Errorf("PUT an unknown range: %d; want 422", status)
	}
}

// A device keeps the range another device of its person's chooses for it, as a Google Cast
// device's sender keeps the range its remote chooses for the Cast device, which is refused the
// person's routes (D598 §3); the device choosing keeps its own, and no one keeps a range for a
// device not theirs.
func TestDevices_ADevicesRangeIsKeptForItByAnotherOfItsPersonsDevices(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	receiver := harness.signIn(t, "owner", "owner-password")
	harness.shelveFilms(t)
	harness.shelveSurroundFilm(t)
	rangeOf := func(token string) string {
		t.Helper()
		answer := harness.do(t, http.MethodPost, "/playback", token, surroundFormats())
		var answered rangeDecision
		if err := json.Unmarshal([]byte(answer.body), &answered); err != nil || answer.status != http.StatusOK {
			t.Fatalf("POST /playback = %d %s", answer.status, answer.body)
		}
		return answered.Preferences.SoundRangeMode
	}
	put := func(deviceID int64, soundRangeMode string) int {
		path := "/me/devices/" + strconv.FormatInt(deviceID, 10)
		return harness.do(t, http.MethodPut, path, user, map[string]string{"soundRangeMode": soundRangeMode}).status
	}
	if status := put(harness.thisDeviceID(t, receiver), "night"); status != http.StatusNoContent {
		t.Fatalf("PUT the receiver's range: %d", status)
	}
	if got := rangeOf(receiver); got != "night" {
		t.Errorf("the receiver plays at %q; want night", got)
	}
	if got := rangeOf(user); got != "full" {
		t.Errorf("the device that chose plays at %q; want its own, full", got)
	}
	harness.logs.AwaitEvent(t, "soundRangeModeChosen", `"soundRangeMode":"night"`)
	if status := put(9999, "night"); status != http.StatusNotFound {
		t.Errorf("PUT a range for a device not the person's: %d; want 404", status)
	}
	if status := put(harness.thisDeviceID(t, receiver), "loud"); status != http.StatusUnprocessableEntity {
		t.Errorf("PUT an unknown range: %d; want 422", status)
	}
}

// A removed device's range goes with it, kept at its scope alone (D103), and another device's
// stays; it was left behind before.
func TestDevices_ARemovedDevicesRangeGoesWithIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	other := harness.signIn(t, "owner", "owner-password")
	userDevice, otherDevice := harness.thisDeviceID(t, user), harness.thisDeviceID(t, other)
	for _, deviceID := range []int64{userDevice, otherDevice} {
		path := "/me/devices/" + strconv.FormatInt(deviceID, 10)
		put := harness.do(t, http.MethodPut, path, user, map[string]string{"soundRangeMode": "night"})
		if status := put.status; status != http.StatusNoContent {
			t.Fatalf("PUT device %d's range: %d", deviceID, status)
		}
	}
	removed := harness.do(t, http.MethodDelete, "/me/devices/"+strconv.FormatInt(otherDevice, 10), user, nil)
	if removed.status != http.StatusNoContent {
		t.Fatalf("DELETE the other device = %d %s", removed.status, removed.body)
	}
	keptAt := func(deviceID int64) int {
		t.Helper()
		listed, err := harness.database.Read().ListPreferencesAtScope(t.Context(), sqlcgen.ListPreferencesAtScopeParams{
			UserID: 1, Scope: "device", ScopeID: deviceID,
		})
		if err != nil {
			t.Fatal(err)
		}
		return len(listed)
	}
	if kept := keptAt(otherDevice); kept != 0 {
		t.Errorf("the removed device keeps %d choices; want none, its range gone with it", kept)
	}
	if kept := keptAt(userDevice); kept != 1 {
		t.Errorf("the device kept has %d choices; want its range", kept)
	}
}

// A Google Cast device's range, chosen from its sender's remote, is kept by its person and its name:
// their next cast to a Cast device of that name starts at it, though each cast's receiver is a
// device made for that cast alone, and a cast to a Cast device of another name starts at the full
// range (D602 §1; VQ452).
func TestGuestReceiver_ACastDevicesRangeIsKeptForThePersonsNextCastToItsName(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phone := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.shelveSurroundFilm(t)
	phoneSocket := harness.dialLive(t, phone)
	phoneSocket.awaitDevices(harness.thisDevice(t, phone))
	traded := func(name string) api.TradeGuestGrantOutput {
		t.Helper()
		answer := harness.do(t, http.MethodPost, "/me/casts/guest-grants", phone,
			map[string]any{"receiverName": name})
		var granted api.GuestGrantOutput
		err := json.Unmarshal([]byte(answer.body), &granted.Body)
		if err != nil || answer.status != http.StatusCreated {
			t.Fatalf("POST /me/casts/guest-grants = %d %s", answer.status, answer.body)
		}
		return tradedGuest(t, harness.tradeGuestGrant(t, granted.Body.Grant))
	}
	// castRange casts the 5.1 film to a Cast device named name and is the range its receiver plays it
	// at.
	castRange := func(name string) string {
		t.Helper()
		guest := traded(name).Body
		guestSocket := harness.dialLive(t, guest.Token)
		guestSocket.awaitConnected()
		started := startedCast(t, harness.do(t, http.MethodPost, "/me/casts", phone,
			map[string]any{"toDeviceId": guest.DeviceID, "fileId": 4, "positionMs": 0}))
		guestSocket.await(live.MessageReceive, func(each live.Outbound) bool {
			return each.Receive.CastID == started.CastID
		})
		answer := harness.do(t, http.MethodPost, "/playback", guest.Token, surroundFormats())
		var answered rangeDecision
		if err := json.Unmarshal([]byte(answer.body), &answered); err != nil || answer.status != http.StatusOK {
			t.Fatalf("the receiver's POST /playback = %d %s", answer.status, answer.body)
		}
		ended := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/end", started.CastID), phone,
			map[string]any{"reason": "stopped"})
		if ended.status != http.StatusOK && ended.status != http.StatusNoContent {
			t.Fatalf("the cast's end = %d %s", ended.status, ended.body)
		}
		return answered.Preferences.SoundRangeMode
	}
	if got := castRange("Living room TV"); got != "full" {
		t.Errorf("the first cast plays at %q; want the full range", got)
	}
	chosenOn := traded("Living room TV").Body
	path := "/me/devices/" + strconv.FormatInt(chosenOn.DeviceID, 10)
	if put := harness.do(t, http.MethodPut, path, phone, map[string]string{"soundRangeMode": "night"}); put.status !=
		http.StatusNoContent {
		t.Fatalf("PUT the Cast device's range = %d %s", put.status, put.body)
	}
	if got := castRange("Living room TV"); got != "night" {
		t.Errorf("the next cast to the same name plays at %q; want night, as the last was left", got)
	}
	if got := castRange("Kitchen TV"); got != "full" {
		t.Errorf("a cast to another name plays at %q; want the full range", got)
	}
}
