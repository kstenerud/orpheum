// SPDX-License-Identifier: AGPL-3.0-or-later

package discovery

import (
	"errors"
	"testing"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
)

// The core asks its discovery for its recent log over its session only while the discovery's status
// says it is a household's own, and never one that says nothing: a hosted service, or an operator's
// discovery with no realm, no account and no account site, which an inference from those passed
// (D524 §1, D638; proposals-2026-12-02 E3d).
func TestService_AsksOnlyAHouseholdsOwnDiscoveryForItsLog(t *testing.T) {
	t.Parallel()
	built := newWorld(t)
	built.fake.mutex.Lock()
	built.fake.isHouseholdsOwn = true
	built.fake.mutex.Unlock()
	if _, err := built.service.Connect(t.Context(), built.issuer, built.fake.chain.ID()); err != nil {
		t.Fatal(err)
	}
	built.fake.claim()
	built.service.step(t.Context())
	built.service.step(t.Context())
	log, err := built.service.RecentLog(t.Context())
	if err != nil || len(log.Lines) != 1 || log.Lines[0].Message != "the discovery's line" {
		t.Fatalf("the own discovery's log was %+v, %v; want its one line", log, err)
	}
	own := built.service.Status()
	for name, change := range map[string]func(*Status){
		"says nothing": func(status *Status) { status.IsStatedHouseholdsOwn = false },
		"says nothing and is the suggested": func(status *Status) {
			status.IsStatedHouseholdsOwn, status.SuggestedIssuer = false, status.Issuer
		},
		"is pending": func(status *Status) { status.State = discoveryproto.StatePending },
	} {
		status := own
		change(&status)
		if status.IsOwnDiscovery() {
			t.Errorf("a discovery that %s is taken as a household's own", name)
		}
	}
	withRealm := own
	withRealm.Realm = "a-realm"
	if !withRealm.IsOwnDiscovery() {
		t.Error("a household's own discovery that gave a realm is not taken as its own")
	}
	built.fake.mutex.Lock()
	built.fake.isHouseholdsOwn = false
	built.fake.mutex.Unlock()
	silent := built.restart(t)
	silent.step(t.Context())
	silent.step(t.Context())
	if status := silent.Status(); status.State != discoveryproto.StateClaimed || status.Realm != "" ||
		status.Account != "" || status.AccountOrigin != "" || status.Issuer == status.SuggestedIssuer {
		t.Fatalf("the operator's discovery stands %+v; want claimed, with no realm, account or account site", status)
	}
	if _, err = silent.RecentLog(t.Context()); !errors.Is(err, ErrNotOwnDiscovery) {
		t.Errorf("a discovery saying nothing: %v; want %v", err, ErrNotOwnDiscovery)
	}
	if asked := built.fake.recentLogAsked.Load(); asked != 1 {
		t.Errorf("the discovery was asked for its log %d times; want once, while it said it was own", asked)
	}
}
