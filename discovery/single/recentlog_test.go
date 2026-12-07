// SPDX-License-Identifier: AGPL-3.0-or-later

package single

import (
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
)

// The discovery tells its recent log to the core it claimed, over that core's session, and to no
// caller without one; one that keeps none answers 404 (proposals-2026-12-02 E3d).
func TestDiscovery_TellsItsRecentLogToItsClaimedCoreAlone(t *testing.T) {
	t.Parallel()
	built := newStage(t)
	signer, coreID := built.claimed(t)
	token := built.session(t, signer, coreID)
	status := built.call(t, http.MethodGet, discoveryproto.PathRecentLog, token, nil, nil)
	if status != http.StatusNotFound {
		t.Errorf("a discovery keeping no log answered %d; want 404", status)
	}
	built.discovery.parts.RecentLog = func() any { return map[string]string{"line": "the discovery's line"} }
	var told map[string]string
	status = built.call(t, http.MethodGet, discoveryproto.PathRecentLog, token, nil, &told)
	if status != http.StatusOK || told["line"] != "the discovery's line" {
		t.Errorf("the claimed core was told %d %v; want its recent log", status, told)
	}
	status = built.call(t, http.MethodGet, discoveryproto.PathRecentLog, "", nil, nil)
	if status != http.StatusUnauthorized {
		t.Errorf("a caller with no session was answered %d; want 401", status)
	}
}

// The discovery says in its status that it is a household's own, pending and claimed alike, by
// which alone the core asks it for its recent log (D638).
func TestDiscovery_SaysItIsAHouseholdsOwnInItsStatus(t *testing.T) {
	t.Parallel()
	built := newStage(t)
	signer := newKey(t)
	_, enrolled := built.enrol(t, signer)
	token := built.session(t, signer, enrolled.CoreID)
	var pending discoveryproto.StatusResponse
	built.call(t, http.MethodGet, discoveryproto.PathStatus, token, nil, &pending)
	if pending.State != discoveryproto.StatePending || !pending.IsHouseholdsOwnDiscovery {
		t.Errorf("the pending core's status is %+v; want it to say the discovery is a household's own", pending)
	}
	if err := built.discovery.Claim(enrolled.ClaimCode); err != nil {
		t.Fatal(err)
	}
	var claimed discoveryproto.StatusResponse
	built.call(t, http.MethodGet, discoveryproto.PathStatus, token, nil, &claimed)
	if claimed.State != discoveryproto.StateClaimed || !claimed.IsHouseholdsOwnDiscovery {
		t.Errorf("the claimed core's status is %+v; want it to say the discovery is a household's own", claimed)
	}
}
