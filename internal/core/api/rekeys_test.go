// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/proof"
)

// The server's own origin serves the chain of its key's changes to anyone, in its discovery's form,
// for a browser that reached it directly to follow a change (D618 §4): none before a change, and
// after one the statement from the old key's fingerprint to the new's.
func TestRekeys_TheServersOwnOriginServesItsChainToAnyone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	served := func() []discoveryproto.SignedRekey {
		var chain discoveryproto.RekeysResponse
		got := harness.do(t, http.MethodGet, "/rekeys", "", nil)
		if err := json.Unmarshal([]byte(got.body), &chain); err != nil || got.status != http.StatusOK {
			t.Fatalf("GET /rekeys = %d %s (%v)", got.status, got.body, err)
		}
		return chain.Rekeys
	}
	if before := served(); len(before) != 0 {
		t.Fatalf("before any discovery the chain = %+v; want none", before)
	}
	fake, identity := enrollingDiscovery(t)
	connected := harness.do(t, http.MethodPost, "/system/discovery", admin, connecting(fake.URL, identity))
	if connected.status != http.StatusOK {
		t.Fatalf("POST /system/discovery = %d %s", connected.status, connected.body)
	}
	fingerprint := func() string { return harness.server.Dependencies().Load().Discovery.Status().Fingerprint }
	old := fingerprint()
	if changed := harness.do(t, http.MethodPost, "/system/discovery/rekey", admin, nil); changed.status !=
		http.StatusNoContent {
		t.Fatalf("POST /system/discovery/rekey = %d %s", changed.status, changed.body)
	}
	chain := served()
	if len(chain) != 1 {
		t.Fatalf("after one change the chain = %+v; want one statement", chain)
	}
	rekey, err := proof.ReadRekey(proof.SignedRekey(chain[0]))
	if err != nil || proof.Fingerprint(rekey.Old) != old || proof.Fingerprint(rekey.New) != fingerprint() {
		t.Errorf("the statement served = %+v (%v); want the change from the old key to the new", rekey, err)
	}
}
