// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// setMyPreferences changes the signed-in person's preferences, as their browser does.
func (harness testHarness) setMyPreferences(t *testing.T, token string, change map[string]any) {
	t.Helper()
	answer := harness.do(t, http.MethodPut, "/me/preferences", token, change)
	if answer.status != http.StatusNoContent && answer.status != http.StatusOK {
		t.Fatalf("PUT /me/preferences %v = %d %s", change, answer.status, answer.body)
	}
}

// limitedPreferences are what GET /me/preferences says of limited networks.
type limitedPreferences struct {
	LimitedNetworkCapKbps int64 `json:"limitedNetworkCapKbps"`
	IsNetworkLimited      *bool `json:"isNetworkLimited"`
}

// myLimitedPreferences are the person's quality for limited networks and whether the network they
// ask from is one, as GET /me/preferences says.
func (harness testHarness) myLimitedPreferences(t *testing.T, token string) limitedPreferences {
	t.Helper()
	answer := harness.do(t, http.MethodGet, "/me/preferences", token, nil)
	var said limitedPreferences
	if err := json.Unmarshal([]byte(answer.body), &said); err != nil || answer.status != http.StatusOK {
		t.Fatalf("GET /me/preferences = %d %s", answer.status, answer.body)
	}
	return said
}

// Each device's quality for limited networks is kept by the core, its own, Data saver's until one is
// chosen for it, and 0 for no limit: one chosen on the phone leaves the television's at Data saver's
// (D850 §1; it was the person's on every device, D769 §1).
func TestPreferences_EachDevicesQualityForLimitedNetworksIsKeptByTheCore(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	if got := harness.myLimitedPreferences(t, user).LimitedNetworkCapKbps; got != 1296 {
		t.Errorf("a new device's quality for limited networks is %d kbit/s; want Data saver's, 1296", got)
	}
	harness.setMyPreferences(t, user, map[string]any{"limitedNetworkCapKbps": 3000})
	if got := harness.myLimitedPreferences(t, user).LimitedNetworkCapKbps; got != 3000 {
		t.Errorf("the device that chose plays at %d kbit/s; want the 3000 it chose", got)
	}
	other := harness.signIn(t, "owner", "owner-password")
	if got := harness.myLimitedPreferences(t, other).LimitedNetworkCapKbps; got != 1296 {
		t.Errorf("on another device, the quality is %d kbit/s; want its own, Data saver's 1296", got)
	}
	harness.setMyPreferences(t, user, map[string]any{"limitedNetworkCapKbps": 0})
	if got := harness.myLimitedPreferences(t, user).LimitedNetworkCapKbps; got != 0 {
		t.Errorf("after No limit was chosen, the quality is %d kbit/s; want 0", got)
	}
	if answer := harness.do(t, http.MethodPut, "/me/preferences", user,
		map[string]any{"limitedNetworkCapKbps": -1}); answer.status != http.StatusUnprocessableEntity &&
		answer.status != http.StatusBadRequest {
		t.Errorf("a quality below 0 = %d %s; want it refused", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "limitedQualityChosen", `"limitedNetworkCapKbps":3000`)
}

// A network the person said is limited is kept for them by the core, so it is limited on every
// device of theirs there, and Forget makes it unlimited again (D769).
func TestPreferences_ANetworkSaidLimitedIsRememberedForThePersonUntilForgotten(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	if got := harness.myLimitedPreferences(t, user).IsNetworkLimited; got == nil || *got {
		t.Fatalf("a network never said limited is %v; want said not limited", got)
	}
	harness.setMyPreferences(t, user, map[string]any{"isNetworkLimited": true})
	other := harness.signIn(t, "owner", "owner-password")
	if got := harness.myLimitedPreferences(t, other).IsNetworkLimited; got == nil || !*got {
		t.Errorf("on another device on the same network, it is %v; want remembered as limited", got)
	}
	harness.setMyPreferences(t, other, map[string]any{"isNetworkLimited": false})
	if got := harness.myLimitedPreferences(t, user).IsNetworkLimited; got == nil || *got {
		t.Errorf("after Forget, the network is %v; want it unlimited again", got)
	}
	harness.logs.AwaitEvent(t, "networkLimitedSet", `"isNetworkLimited":true`)
}

// A start on a limited network says so, and the core keeps it under the device's quality for limited
// networks: the film plays from its ladder, starting on the highest rung under it, where it began at
// the top and made the own picture's chunks while the player dropped (staging, 2026-11-15); a start
// that does not say so, by a device no cast plays on, plays with no cap (D769, D850 §1, §4).
func TestPlayback_AStartOnALimitedNetworkStartsOnItsLadderUnderTheDevicesQuality(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.keepFilmOnesTimeline(t)
	harness.setMyPreferences(t, user, map[string]any{"limitedNetworkCapKbps": 1000})
	limited := chrome(1)
	limited["isNetworkLimited"], limited["networkKind"] = true, "mobile"
	capped := harness.playFor(t, user, limited)
	if capped.Delivery != "hls" || !slices.Equal(capped.NotDirectReasons, []string{"userChoice"}) ||
		capped.OnLadder == nil || capped.OnLadder.QualityKbps > 1000 {
		t.Errorf("on a limited network under a 1000 kbit/s quality, film 1 started %+v (on its ladder: %+v); "+
			"want its ladder, at a rung under the quality", capped, capped.OnLadder)
	}
	harness.logs.AwaitEvent(t, "playbackStarted", `"isNetworkLimited":true`, `"dataCapKbps":1000`,
		`"ladderQuality":"q700k432p"`, `"ladderStartBound":"startAtMost"`,
		// every rung offered, highest first, and why the lowest is the lowest (D761 §5)
		`"ladderRungs":["picture",`, `"q700k432p"`, `"ladderLowestBecause":"ladderLowest"`)
	notLimited := chrome(1)
	notLimited["isNetworkLimited"], notLimited["networkKind"] = false, "wifi"
	if uncapped := harness.playFor(t, user, notLimited); uncapped.Delivery != "direct" {
		t.Errorf("on a network not said limited, film 1 started %+v; want it played as it is", uncapped)
	}
	if uncapped := harness.playFor(t, user, chrome(1)); uncapped.Delivery != "direct" {
		t.Errorf("a start that says nothing of its network started %+v; want no cap", uncapped)
	}
	// The film's own file, chosen, plays from the ladder still under a quality below its rate (D491 §4).
	original := chrome(1)
	original["isNetworkLimited"], original["preferredDelivery"] = true, "direct"
	if chosen := harness.playFor(t, user, original); chosen.Delivery != "hls" {
		t.Errorf("the original chosen under a quality below its rate started %+v; want the ladder", chosen)
	}
	// No limit chosen plays as it is, even on a limited network.
	harness.setMyPreferences(t, user, map[string]any{"limitedNetworkCapKbps": 0})
	if unlimited := harness.playFor(t, user, limited); unlimited.Delivery != "direct" {
		t.Errorf("with No limit chosen, a limited network's start was %+v; want it played as it is", unlimited)
	}
}

// The films whose own picture a device gave up are kept in the store, so a core that never heard
// the report, one restarted since, does not offer the device the picture; another device still is
// offered it (D266, D493).
func TestChunks_AnOwnPictureGivenUpOutlivesTheCoreThatHeardIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.keepFilmOnesTimeline(t)
	deviceID := harness.thisDeviceID(t, user)
	// As the core before the restart kept it.
	storetest.ExecRaw(t, harness.databasePath, `INSERT INTO own_picture_given_up (device_id, file_id, given_up_at_ms) `+
		`VALUES (`+strconv.FormatInt(deviceID, 10)+`, 1, 0)`)
	next := api.Prefix + "/bytes/media/chunks/" + harness.play(t, user, chrome(1)).MediaToken + "/master.m3u8"
	if master := harness.getBytePath(t, next, user, true, ""); master.status != http.StatusOK ||
		strings.Contains(master.body, "picture/stream.m3u8") {
		t.Errorf("the device's playback after a restart offers the picture it gave up:\n%s", master.body)
	}
	other := harness.signIn(t, "owner", "owner-password")
	elsewhere := api.Prefix + "/bytes/media/chunks/" + harness.play(t, other, chrome(1)).MediaToken + "/master.m3u8"
	if master := harness.getBytePath(t, elsewhere, other, true, ""); !strings.Contains(master.body,
		"picture/stream.m3u8") {
		t.Errorf("another device's master playlist lost the picture:\n%s", master.body)
	}
}
