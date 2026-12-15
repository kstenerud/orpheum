// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"encoding/json"
	"os"
	"testing"
)

// startScreens is testdata/start-screens.json, which the client's twin test reads too (D642).
type startScreens struct {
	Screens []struct {
		Address string `json:"address"`
		Screen  string `json:"screen"`
		ID      int64  `json:"id"`
		Season  *int64 `json:"season"`
	} `json:"screens"`
	Unknown []string `json:"unknown"`
}

// The core names the screen of an address as the client's router does, its id and its season alike,
// and no screen of an address it does not know, so a start's data is the screen's the client opens
// (D723 §3): web/apps/web/src/core-twins.test.ts holds parseRoute to the same file.
func TestStart_NamesTheScreensTheClientRoutes(t *testing.T) {
	t.Parallel()
	text, err := os.ReadFile("testdata/start-screens.json")
	if err != nil {
		t.Fatal(err)
	}
	var file startScreens
	if err := json.Unmarshal(text, &file); err != nil {
		t.Fatal(err)
	}
	if len(file.Screens) == 0 || len(file.Unknown) == 0 {
		t.Fatal("start-screens.json names no addresses")
	}
	for _, want := range file.Screens {
		got, isKnown := screenOf(want.Address)
		switch {
		case !isKnown:
			t.Errorf("the core names no screen of %q; want %s", want.Address, want.Screen)
		case got.Name != want.Screen || got.ID != want.ID:
			t.Errorf("the core names %q %s %d; want %s %d", want.Address, got.Name, got.ID, want.Screen, want.ID)
		case (got.Season == nil) != (want.Season == nil) ||
			(got.Season != nil && *got.Season != *want.Season):
			t.Errorf("the core names %q's season %v; want %v", want.Address, got.Season, want.Season)
		}
	}
	for _, address := range file.Unknown {
		if got, isKnown := screenOf(address); isKnown {
			t.Errorf("the core names %q %+v; want no screen", address, got)
		}
	}
}
