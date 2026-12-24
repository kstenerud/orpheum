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

// The Network page reads the public name's certificate and the address at home (D834 §5): the
// certificate on GET /system/discovery's answer, the address at home at GET /system/address-at-home,
// an admin's alone.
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
