// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
)

// lastPlayed is the owner's last thing played, as GET /home says it: "id:file:position", or "none".
func (harness testHarness) lastPlayed(t *testing.T, sessionToken string) string {
	t.Helper()
	answer := harness.do(t, http.MethodGet, "/home", sessionToken, nil)
	var home struct {
		LastPlayed *api.InProgressBody `json:"lastPlayed"`
	}
	if err := json.Unmarshal([]byte(answer.body), &home); err != nil || answer.status != http.StatusOK {
		t.Fatalf("GET /home = %d %s", answer.status, answer.body)
	}
	if home.LastPlayed == nil {
		return "none"
	}
	return fmt.Sprintf("%d:%d:%d", home.LastPlayed.ID, home.LastPlayed.FileID, home.LastPlayed.PositionMs)
}

// The bar shows the last thing played at any place, barely started or finished as well as partway,
// though Continue Watching shows neither (D763): it showed the last film partway, whatever played
// since (the owner, 2026-12-20).
func TestHome_LastPlayedIsTheLatestWorkPlayedAtAnyPlace(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	librarytest.Probe(t, harness.database, librarytest.ProbeSpec{
		FileID: 1, ProbeJSON: `{"format":{"durationMs":1000000}}`, DurationMs: 1000000,
	})
	if got := harness.lastPlayed(t, user); got != "none" {
		t.Errorf("nothing played: last played = %s, want none", got)
	}
	harness.setPositionReadAt(t, 2, 60_000, 100) // the pilot, partway
	harness.setPositionReadAt(t, 1, 20_000, 200) // Metropolis, 2%: barely started
	if got := harness.lastPlayed(t, user); got != "10:1:20000" {
		t.Errorf("barely started: last played = %s, want Metropolis at 20 s", got)
	}
	harness.setPositionReadAt(t, 1, 990_000, 300) // finished
	if got := harness.lastPlayed(t, user); got != "10:1:990000" {
		t.Errorf("finished: last played = %s, want Metropolis at its end", got)
	}
	harness.setPositionReadAt(t, 2, 70_000, 400) // the pilot again
	if got := harness.lastPlayed(t, user); got != "21:2:70000" {
		t.Errorf("after the pilot: last played = %s, want the pilot", got)
	}
}

// A work hidden since its last watching is passed over for the one played before it (D188).
func TestHome_LastPlayedPassesOverAWorkHiddenSince(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	harness.setPositionReadAt(t, 2, 60_000, 50)
	harness.setPositionReadAt(t, 1, 500_000, 100)
	harness.clock.Advance(1)
	if answer := harness.do(t, http.MethodPut, "/items/10/hidden", user, nil); answer.status != http.StatusNoContent {
		t.Fatalf("PUT /items/10/hidden = %d %s", answer.status, answer.body)
	}
	if got := harness.lastPlayed(t, user); got != "21:2:60000" {
		t.Errorf("Metropolis hidden: last played = %s, want the pilot", got)
	}
}
