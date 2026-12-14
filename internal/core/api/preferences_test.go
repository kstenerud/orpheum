// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

func TestFilePreferences_ASubtitleOffsetIsKeptPerPersonAndFileAndTheNextPlaybackStartsWithIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	owner := harness.createAdminAndSignIn(t)
	_, err := harness.authService.CreateUser(t.Context(), auth.NewUser{
		Name: "guest", Password: "guest-password", Role: auth.RoleUser,
	})
	if err != nil {
		t.Fatal(err)
	}
	guest := harness.signIn(t, "guest", "guest-password")
	harness.shelveFilms(t)
	if first := harness.play(t, owner, chrome(2)); first.Preferences.SubtitleOffsetMs != 0 {
		t.Errorf("before any choice: %+v, want no offset", first.Preferences)
	}
	set := func(token, fileID string, offset int) int {
		return harness.do(t, http.MethodPut, "/files/"+fileID+"/preferences", token,
			map[string]int{"subtitleOffsetMs": offset}).status
	}
	if status := set(owner, "2", -1500); status != http.StatusNoContent {
		t.Fatalf("PUT the offset: %d, want 204", status)
	}
	if again := harness.play(t, owner, chrome(2)); again.Preferences.SubtitleOffsetMs != -1500 {
		t.Errorf("the next playback: %+v, want the offset -1500 kept", again.Preferences)
	}
	if other := harness.play(t, guest, chrome(2)); other.Preferences.SubtitleOffsetMs != 0 {
		t.Errorf("another person's playback: %+v, want their own, none", other.Preferences)
	}
	if otherFile := harness.play(t, owner, chrome(1)); otherFile.Preferences.SubtitleOffsetMs != 0 {
		t.Errorf("another file: %+v, want its own, none", otherFile.Preferences)
	}
	if status := set(owner, "2", 250); status != http.StatusNoContent {
		t.Fatalf("PUT a second offset: %d", status)
	}
	if changed := harness.play(t, owner, chrome(2)); changed.Preferences.SubtitleOffsetMs != 250 {
		t.Errorf("after a change: %+v, want 250", changed.Preferences)
	}
	if status := set(owner, "3", 100); status != http.StatusNotFound {
		t.Errorf("a file that is not played: %d, want 404", status)
	}
	if status := set(owner, "2", 700000); status < 400 || status >= 500 {
		t.Errorf("an offset over ten minutes: %d, want refused", status)
	}
}

// A person's Show debug tools is off until they turn it on, kept on the server, said by GET /me on
// every device they sign in on, and theirs alone (the owner, 2026-10-29: "the per-user debug
// setting").
func TestPreferences_ShowDebugToolsIsOffUntilThePersonTurnsItOnAndFollowsThem(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	owner := harness.createAdminAndSignIn(t)
	_, err := harness.authService.CreateUser(t.Context(), auth.NewUser{
		Name: "guest", Password: "guest-password", Role: auth.RoleUser,
	})
	if err != nil {
		t.Fatal(err)
	}
	guest := harness.signIn(t, "guest", "guest-password")
	showsDebugTools := func(token string) bool {
		t.Helper()
		var person struct {
			ShowsDebugTools *bool `json:"showsDebugTools"`
		}
		harness.readJSON(t, "/me", token, &person)
		if person.ShowsDebugTools == nil {
			t.Fatal("GET /me says nothing of showsDebugTools")
		}
		return *person.ShowsDebugTools
	}
	if showsDebugTools(owner) {
		t.Error("before any choice: debug tools shown; want hidden")
	}
	set := func(isShown bool) {
		t.Helper()
		answer := harness.do(t, http.MethodPut, "/me/preferences", owner, map[string]bool{"showsDebugTools": isShown})
		if answer.status != http.StatusNoContent {
			t.Fatalf("PUT showsDebugTools %v: %d %s", isShown, answer.status, answer.body)
		}
	}
	set(true)
	if !showsDebugTools(owner) {
		t.Error("turned on: debug tools hidden; want shown")
	}
	if anotherDevice := harness.signIn(t, "owner", "owner-password"); !showsDebugTools(anotherDevice) {
		t.Error("turned on, another device's session: debug tools hidden; want them to follow the person")
	}
	if showsDebugTools(guest) {
		t.Error("another person: debug tools shown; want their own choice, none")
	}
	set(false)
	if showsDebugTools(owner) {
		t.Error("turned off again: debug tools shown; want hidden")
	}
}

// Switching Level loudness or the dialogue boost is logged with the device that switched it, as a
// switch made during a film changes its sound's route and the playback's own line says only how it
// started (the owner's TCL TV, 2026-11-06).
func TestPreferences_SwitchingTheSoundsLevellingIsLogged(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	owner := harness.createAdminAndSignIn(t)
	answer := harness.do(t, http.MethodPut, "/me/preferences", owner,
		map[string]bool{"isLevellingOn": true, "isDialogueBoostOn": false})
	if answer.status != http.StatusNoContent {
		t.Fatalf("PUT the sound's switches: %d %s", answer.status, answer.body)
	}
	logged := harness.logs.String()
	for _, want := range []string{
		testutil.EventInJSON("levellingSwitched"), `"isLevellingOn":true`,
		testutil.EventInJSON("dialogueBoostSwitched"), `"isDialogueBoostOn":false`, `"deviceId":`,
	} {
		if !strings.Contains(logged, want) {
			t.Errorf("the log has no %s:\n%s", want, logged)
		}
	}
}

// GET /me carries the person's own choices, as GET /me/preferences answers them, so a library's
// choices read none of their own (D480 §2).
func TestMe_CarriesThePersonsOwnChoices(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	if put := harness.do(t, http.MethodPut, "/me/preferences", admin, map[string]any{
		"leftOutOfHomeLibraryIds": []int64{1}, "isAutoplayOn": true,
	}); put.status != http.StatusNoContent {
		t.Fatalf("PUT /me/preferences = %d %s", put.status, put.body)
	}
	var mine api.MyPreferencesBody
	harness.readJSON(t, "/me/preferences", admin, &mine)
	if !mine.IsAutoplayOn || len(mine.LeftOutOfHomeLibraryIDs) != 1 {
		t.Fatalf("GET /me/preferences = %+v; want what was put", mine)
	}
	for _, path := range []string{"/me", "/me?shell=true"} {
		var me struct {
			Preferences *api.MyPreferencesBody `json:"preferences"`
		}
		harness.readJSON(t, path, admin, &me)
		if me.Preferences == nil || !reflect.DeepEqual(*me.Preferences, mine) {
			t.Errorf("GET %s's preferences = %+v; want GET /me/preferences' %+v", path, me.Preferences, mine)
		}
	}
}

// libraryOrderOf is the order of libraries GET /me/preferences answers token with, as
// "[ids], n favourites".
func (harness testHarness) libraryOrderOf(t *testing.T, token string) string {
	t.Helper()
	var mine api.MyPreferencesBody
	harness.readJSON(t, "/me/preferences", token, &mine)
	return fmt.Sprintf("%v, %d favourites", mine.LibraryOrder.LibraryIDs, mine.LibraryOrder.FavoriteCount)
}

// A person's order of libraries is every library they reach, whatever they kept (D722 §4): by name
// and all favourites until they keep one, a library made since at the foot of their favourites, and
// one their role no longer reaches left out. GET /me carries the same order.
func TestMyPreferences_TheLibraryOrderIsEveryLibraryThePersonReaches(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelve(t)            // library 1, "Films"
	harness.shelveOtherVideos(t) // library 2, "Home movies"
	partner := harness.signInPartner(t)
	if got, want := harness.libraryOrderOf(t, partner), "[1 2], 2 favourites"; got != want {
		t.Errorf("with nothing kept: %s; want %s, by name and all favourites", got, want)
	}
	if put := harness.do(t, http.MethodPut, "/me/preferences", partner, map[string]any{
		"libraryOrder": map[string]any{"libraryIds": []int64{2, 1}, "favoriteCount": 1},
	}); put.status != http.StatusNoContent {
		t.Fatalf("PUT /me/preferences = %d %s", put.status, put.body)
	}
	if got, want := harness.libraryOrderOf(t, partner), "[2 1], 1 favourites"; got != want {
		t.Errorf("as kept: %s; want %s", got, want)
	}
	if got, want := harness.libraryOrderOf(t, admin), "[1 2], 2 favourites"; got != want {
		t.Errorf("another person's, who kept none: %s; want %s", got, want)
	}
	// A write that names no order leaves the one kept alone.
	if put := harness.do(t, http.MethodPut, "/me/preferences", partner,
		map[string]any{"isAutoplayOn": true}); put.status != http.StatusNoContent {
		t.Fatalf("PUT /me/preferences = %d %s", put.status, put.body)
	}
	if got, want := harness.libraryOrderOf(t, partner), "[2 1], 1 favourites"; got != want {
		t.Errorf("after a write naming no order: %s; want %s", got, want)
	}

	madeSince := librarytest.LibraryOn(t, harness.database, 1,
		librarytest.Library{Name: "Concerts", Kind: "other", MetadataSource: "nfo", Root: "/c"})
	want := fmt.Sprintf("[2 %d 1], 2 favourites", madeSince)
	if got := harness.libraryOrderOf(t, partner); got != want {
		t.Errorf("with a library made since: %s; want %s, it at the foot of the favourites", got, want)
	}
	var me struct {
		Preferences api.MyPreferencesBody `json:"preferences"`
	}
	harness.readJSON(t, "/me", partner, &me)
	if got := fmt.Sprintf("%v, %d favourites", me.Preferences.LibraryOrder.LibraryIDs,
		me.Preferences.LibraryOrder.FavoriteCount); got != want {
		t.Errorf("GET /me's order: %s; want GET /me/preferences' %s", got, want)
	}

	harness.giveRoleLibraries(t, admin, "user", 1, madeSince)
	want = fmt.Sprintf("[%d 1], 1 favourites", madeSince)
	if got := harness.libraryOrderOf(t, partner); got != want {
		t.Errorf("with library 2 no longer reached: %s; want %s", got, want)
	}
}

// An order is kept whole or refused at its field (D722 §4): one naming a library the person's role
// does not reach, naming one twice, or with more favourites than libraries is a 422, and the order
// kept before it stands.
func TestMyPreferences_ALibraryOrderOfLibrariesNotReachedIsRefused(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	harness.shelveOtherVideos(t)
	partner := harness.signInPartner(t)
	harness.giveRoleLibraries(t, admin, "user", 1)
	for name, order := range map[string]map[string]any{
		"a library the role does not reach": {"libraryIds": []int64{1, 2}, "favoriteCount": 1},
		"a library that is not":             {"libraryIds": []int64{1, 99}, "favoriteCount": 1},
		"a library named twice":             {"libraryIds": []int64{1, 1}, "favoriteCount": 1},
		"more favourites than libraries":    {"libraryIds": []int64{1}, "favoriteCount": 2},
		"fewer favourites than none":        {"libraryIds": []int64{1}, "favoriteCount": -1},
	} {
		refused := harness.do(t, http.MethodPut, "/me/preferences", partner, map[string]any{"libraryOrder": order})
		if refused.status != http.StatusUnprocessableEntity {
			t.Errorf("%s: PUT /me/preferences = %d %s; want 422", name, refused.status, refused.body)
		}
	}
	wantInvalidAt(t, harness.do(t, http.MethodPut, "/me/preferences", partner, map[string]any{
		"libraryOrder": map[string]any{"libraryIds": []int64{2}, "favoriteCount": 0},
	}), http.StatusUnprocessableEntity, "body.libraryOrder")
	if got, want := harness.libraryOrderOf(t, partner), "[1], 1 favourites"; got != want {
		t.Errorf("after the refusals: %s; want %s", got, want)
	}
	// The admin reaches both, and may order both.
	if put := harness.do(t, http.MethodPut, "/me/preferences", admin, map[string]any{
		"libraryOrder": map[string]any{"libraryIds": []int64{2, 1}, "favoriteCount": 2},
	}); put.status != http.StatusNoContent {
		t.Errorf("the admin's PUT /me/preferences = %d %s; want 204", put.status, put.body)
	}
}
