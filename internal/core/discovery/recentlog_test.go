// SPDX-License-Identifier: AGPL-3.0-or-later

package discovery

import (
	"errors"
	"testing"
)

// The core asks a household's own discovery for its recent log over its session, and never a hosted
// one: the suggested service, or one that gave the core a realm (D524 §1; proposals-2026-12-02 E3d).
func TestService_AsksOnlyAHouseholdsOwnDiscoveryForItsLog(t *testing.T) {
	t.Parallel()
	built := claimedWorld(t)
	log, err := built.service.RecentLog(t.Context())
	if err != nil || len(log.Lines) != 1 || log.Lines[0].Message != "the discovery's line" {
		t.Fatalf("the own discovery's log was %+v, %v; want its one line", log, err)
	}
	own := built.service.Status()
	for name, hosted := range map[string]func(*Status){
		"a realm":           func(status *Status) { status.Realm = "a-realm" },
		"an account":        func(status *Status) { status.Account = "someone@example.invalid" },
		"an account site":   func(status *Status) { status.AccountOrigin = "https://account.example.invalid" },
		"the suggested one": func(status *Status) { status.SuggestedIssuer = status.Issuer },
	} {
		status := own
		hosted(&status)
		if status.IsOwnDiscovery() {
			t.Errorf("a discovery with %s is taken as a household's own", name)
		}
	}
	built.suggested = Suggestion{Issuer: built.issuer}
	suggested := built.restart(t)
	if _, err = suggested.RecentLog(t.Context()); !errors.Is(err, ErrNotOwnDiscovery) {
		t.Errorf("the suggested discovery: %v; want %v", err, ErrNotOwnDiscovery)
	}
	if asked := built.fake.recentLogAsked.Load(); asked != 1 {
		t.Errorf("the discovery was asked for its log %d times; want once, while it was the household's own", asked)
	}
}
