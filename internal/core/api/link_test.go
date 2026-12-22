// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/discovery/link"
	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/discovery"
)

// Every link is its origin, one letter and its secret (D776 §1, §12): the discovery's client while one
// has claimed the core, else the asking page's, by its Origin header or else the host it reached.
func TestLink_IsMadeAtTheDiscoverysClientElseTheAskingPage(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	wantLink := func(name string, got api.IssuedSecretBody, origin string) {
		t.Helper()
		read, err := link.Read(got.Link)
		if err != nil || read.Origin != origin || read.Kind != link.KindRegister || read.Secret != got.Secret ||
			got.Link != origin+"/r#"+got.Secret {
			t.Errorf("%s, the link is %q (%+v, %v); want %s/r#<its secret>", name, got.Link, read, err, origin)
		}
	}
	wantLink("asked with no Origin header", harness.invite(t, admin, "user", "one").Link, harness.httpServer.URL)
	header := http.Header{"Origin": {"https://page.example"}}
	asked := harness.doWithHeader(t, http.MethodPost, "/invitations", admin, header,
		map[string]string{"role": "user", "adminNote": "two"})
	var made api.InviteOutput
	if err := json.Unmarshal([]byte(asked.body), &made.Body); err != nil || asked.status != http.StatusCreated {
		t.Fatalf("POST /invitations = %d %s", asked.status, asked.body)
	}
	wantLink("asked from a page", made.Body.Link, "https://page.example")
	client := "https://app.orpheum-app.com"
	harness.server.NamedClientOrigin().Store(&client)
	wantLink("while a discovery has claimed the core", harness.invite(t, admin, "user", "three").Link, client)
}

// A device that joins a Watch Together session is handed the project's site, where its session's
// end sends a guest by link (D781).
func TestTogether_AJoinNamesTheSiteItsSessionsEndGoesTo(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	joined := harness.joinByLink(t, admin, opened.Body.SessionID, "my partner", "Pat")
	if joined.Body.Website != discovery.Suggested().Website {
		t.Errorf("a join names site %q; want the suggestion's", joined.Body.Website)
	}
}

// A device that joins a Watch Together session is handed the locator a discovery finds the core by
// for it, which the core registers (discovery-core.md K7).
func TestTogether_AJoiningDeviceIsHandedTheLocatorTheCoreRegisters(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	joined := harness.joinByLink(t, admin, opened.Body.SessionID, "my partner", "Pat")
	dependencies, err := harness.server.ReadyDependencies()
	if err != nil {
		t.Fatal(err)
	}
	if joined.Body.Locator == "" ||
		!slices.Equal(dependencies.Together.LiveLocators(), []string{link.LocatorHash(joined.Body.Locator)}) {
		t.Errorf("the joined device was handed locator %q, and the core registers %v; want the one handed",
			joined.Body.Locator, dependencies.Together.LiveLocators())
	}
}

// A person's page says until when their own link leads them back, and the admin alone ends it,
// leaving them signed in (D292 §4; A12).
func TestPerson_TheAdminSeesAndEndsAPersonsOwnLink(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	invitation := harness.invite(t, admin, "user", "the partner")
	partner, _ := readSignIn(t, harness.do(t, http.MethodPost, "/registration", "", map[string]any{
		"secret": invitation.Link.Secret, "name": "partner", "password": "partner-password", "device": testDevice,
	}))
	id := harness.accountNamed(t, admin, "partner").ID
	path := fmt.Sprintf("/users/%d", id)
	if page := harness.personPage(t, admin, path); page.Body.OwnLinkExpiresAtMs <= harness.clock.Now().UnixMilli() {
		t.Errorf("the person's page says their own link ends at %d; want a time to come", page.Body.OwnLinkExpiresAtMs)
	}
	wantError(t, harness.do(t, http.MethodDelete, path+"/own-link", partner, nil), http.StatusForbidden,
		api.CodeForbidden)
	if ended := harness.do(t, http.MethodDelete, path+"/own-link", admin, nil); ended.status != http.StatusNoContent {
		t.Fatalf("DELETE %s/own-link = %d %s", path, ended.status, ended.body)
	}
	if page := harness.personPage(t, admin, path); page.Body.OwnLinkExpiresAtMs != 0 {
		t.Errorf("after it ended, the person's page says their own link ends at %d; want none",
			page.Body.OwnLinkExpiresAtMs)
	}
	if me := harness.do(t, http.MethodGet, "/me", partner, nil); me.status != http.StatusOK {
		t.Errorf("ending their own link signed the person out: GET /me = %d", me.status)
	}
	wantError(t, harness.do(t, http.MethodDelete, "/users/99/own-link", admin, nil), http.StatusNotFound,
		api.CodeNotFound)
}

// personPage is GET path, a person's page, as the admin.
func (harness testHarness) personPage(t *testing.T, admin, path string) api.UserPageOutput {
	t.Helper()
	read := harness.do(t, http.MethodGet, path, admin, nil)
	var page api.UserPageOutput
	if err := json.Unmarshal([]byte(read.body), &page.Body); err != nil || read.status != http.StatusOK {
		t.Fatalf("GET %s = %d %s", path, read.status, read.body)
	}
	return page
}

// A person who registered by a link is shown it again as their own link, at the origin it was made at
// with the own link's letter; someone with none is told so (D292 §4; D776 §1).
func TestOwnLink_IsTheLinkThePersonRegisteredBy(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	invitation := harness.invite(t, admin, "user", "the partner")
	partner, _ := readSignIn(t, harness.do(t, http.MethodPost, "/registration", "", map[string]any{
		"secret": invitation.Link.Secret, "name": "partner", "password": "partner-password", "device": testDevice,
	}))
	read := harness.do(t, http.MethodGet, "/me/own-link", partner, nil)
	var own api.OwnLinkOutput
	if err := json.Unmarshal([]byte(read.body), &own.Body); err != nil || read.status != http.StatusOK {
		t.Fatalf("GET /me/own-link = %d %s", read.status, read.body)
	}
	if own.Body.Secret != invitation.Link.Secret || own.Body.ExpiresAtMs <= harness.clock.Now().UnixMilli() {
		t.Errorf("the partner's own link is %+v; want the invitation's secret, alive", own.Body)
	}
	if want := harness.httpServer.URL + "/s#" + invitation.Link.Secret; own.Body.Link != want {
		t.Errorf("the partner's own link is %q; want %q", own.Body.Link, want)
	}
	wantError(t, harness.do(t, http.MethodGet, "/me/own-link", admin, nil), http.StatusNotFound, api.CodeNotFound)
	wantError(t, harness.do(t, http.MethodGet, "/me/own-link", "", nil), http.StatusUnauthorized, api.CodeAuthRequired)
}
