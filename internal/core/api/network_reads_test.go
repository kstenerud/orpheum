// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"net/netip"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/home"
)

// withPublicName has the harness's server serve publicName, its certificate as certificate says.
func withPublicName(harness testHarness, publicName string, certificate api.CertificateExpiry) {
	changed := *harness.server.Dependencies().Load()
	changed.System.PublicName, changed.System.Certificate = publicName, certificate
	harness.server.Dependencies().Store(&changed)
}

// The Network page holds the public name's certificate and the address at home, and System's read
// carries neither (D834 §5): the certificate is on GET /system/discovery's answer, the address at home
// at GET /system/address-at-home, an admin's alone.
func TestNetwork_TheCertificateAndTheAddressAtHomeAreReadForTheNetworkPage(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	withPublicName(harness, "media.example", expiringAt{})
	var standing api.DiscoveryStatusBody
	got := harness.do(t, http.MethodGet, "/system/discovery", admin, nil)
	if err := json.Unmarshal([]byte(got.body), &standing); err != nil || got.status != http.StatusOK {
		t.Fatalf("GET /system/discovery = %d %s", got.status, got.body)
	}
	if standing.Certificate == nil || standing.Certificate.Name != "media.example" ||
		standing.Certificate.ExpiresAtMs != nil {
		t.Errorf("the discovery answer has the certificate %+v; want media.example, none yet", standing.Certificate)
	}
	address := harness.do(t, http.MethodGet, "/system/address-at-home", admin, nil)
	if address.status != http.StatusOK || !strings.Contains(address.body, `"origin"`) {
		t.Errorf("GET /system/address-at-home = %d %s; want the address at home and its origin", address.status,
			address.body)
	}
	partner := harness.signInPartner(t)
	wantError(t, harness.do(t, http.MethodGet, "/system/address-at-home", partner, nil), http.StatusForbidden,
		api.CodeForbidden)
	system := harness.do(t, http.MethodGet, "/system", admin, nil)
	if system.status != http.StatusOK || strings.Contains(system.body, `"certificate"`) ||
		strings.Contains(system.body, `"addressAtHome"`) {
		t.Errorf("GET /system = %d %s; want neither the certificate nor the address at home", system.status,
			system.body)
	}
}

// A public name with no certificate yet is a problem on the Network page, not System's (D834 §5);
// once one is held, or with no public name, it is none.
func TestNeedsAttention_TheCertificateWaitingIsNetworksProblem(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	withPublicName(harness, "media.example", expiringAt{})
	pages := attentionPages(t, harness, admin)
	want := api.AttentionItemBody{Kind: "certificateMissing", IsProblem: true, Name: "media.example"}
	if pages.Network == nil || !pages.Network.IsProblem || !hasItem(pages.Network, want) {
		t.Errorf("Network = %+v; want the certificate not yet obtained, a problem", pages.Network)
	}
	if pages.Diagnostics != nil && hasKind(pages.Diagnostics, "certificateMissing") {
		t.Errorf("Diagnostics = %+v; want the certificate on Network alone", pages.Diagnostics)
	}
	withPublicName(harness, "", nil)
	if network := attentionPages(t, harness, admin).Network; network != nil && hasKind(network, "certificateMissing") {
		t.Errorf("with no public name, Network = %+v; want no certificate problem", network)
	}
}

// hasItem is whether page lists want.
func hasItem(page *api.AttentionPageBody, want api.AttentionItemBody) bool {
	for _, item := range page.Items {
		if item.Kind == want.Kind && item.IsProblem == want.IsProblem && item.Name == want.Name {
			return true
		}
	}
	return false
}

// hasKind is whether page lists an item of kind.
func hasKind(page *api.AttentionPageBody, kind string) bool {
	for _, item := range page.Items {
		if item.Kind == kind {
			return true
		}
	}
	return false
}

// /me tells an admin whether the request came from home, so Network says before it is asked that the
// admin-away setting is changed from home alone (D834 §4); it tells nobody else.
func TestMe_TellsAnAdminWhetherTheyAreAtHome(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	partner := harness.signInPartner(t)
	if me := harness.do(t, http.MethodGet, "/me", admin, nil); !strings.Contains(me.body, `"isFromHome":true`) {
		t.Errorf("an admin's /me from home = %s; want isFromHome", me.body)
	}
	if me := harness.do(t, http.MethodGet, "/me", partner, nil); strings.Contains(me.body, "isFromHome") {
		t.Errorf("a person's /me from home = %s; want nothing of home", me.body)
	}
	harness.server.SetHome(home.Listed(netip.MustParsePrefix("192.168.1.0/24")))
	if me := harness.do(t, http.MethodGet, "/me", admin, nil); strings.Contains(me.body, "isFromHome") {
		t.Errorf("an admin's /me from away = %s; want them not at home", me.body)
	}
}

// The admin-away setting's summary says how it starts: always, so an admin away administers from
// the first install, and never is the choice (D606).
func TestAdminAway_ItsSummarySaysItStartsAlways(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	item, found := harness.server.OpenAPI().Paths["/me/admin-away"]
	if !found || item.Put == nil {
		t.Fatal("no PUT /me/admin-away")
	}
	if summary := item.Put.Summary; !strings.Contains(summary, "always (as it starts, D606)") {
		t.Errorf("PUT /me/admin-away's summary %q says nothing of starting always", summary)
	}
}
