// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/store"
)

// fakeTraktDeviceCode is the device's code the fake Trakt hands out, which never leaves the server.
const fakeTraktDeviceCode = "fake-trakt-device-code-0123"

// fakeTrakt is Trakt's device-code sign-in, faked: the token poll answers pending until a test
// says the person entered the code (D610).
type fakeTrakt struct {
	*httptest.Server
	mutex     sync.Mutex
	isEntered bool
	// requests counts every request, and revokes the revokes.
	requests, revokes int
}

func newFakeTrakt(t *testing.T) *fakeTrakt {
	t.Helper()
	fake := &fakeTrakt{}
	fake.Server = httptest.NewServer(http.HandlerFunc(fake.answer))
	t.Cleanup(fake.Close)
	return fake
}

func (fake *fakeTrakt) answer(writer http.ResponseWriter, request *http.Request) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.requests++
	writer.Header().Set("Content-Type", "application/json")
	var body string
	switch request.URL.Path {
	case "/oauth/device/code":
		body = `{"device_code":"` + fakeTraktDeviceCode + `","user_code":"ABCD1234",` +
			`"verification_url":"https://trakt.tv/activate","expires_in":600,"interval":1}`
	case "/oauth/device/token":
		if !fake.isEntered {
			writer.WriteHeader(http.StatusBadRequest)
			return
		}
		body = `{"access_token":"fake-access","refresh_token":"fake-refresh","expires_in":7776000}`
	case "/users/settings":
		body = `{"user":{"username":"someone"}}`
	case "/oauth/revoke":
		fake.revokes++
		body = `{}`
	default:
		writer.WriteHeader(http.StatusNotFound)
		return
	}
	_, _ = writer.Write([]byte(body)) //nolint:errcheck // a test's fake
}

// enter has the person enter the code at trakt.tv.
func (fake *fakeTrakt) enter() {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.isEntered = true
}

// counts are the requests Trakt was sent and the revokes among them.
func (fake *fakeTrakt) counts() (requests, revokes int) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	return fake.requests, fake.revokes
}

// traktLink is the person's link as GET /me/trakt answers it.
func (harness testHarness) traktLink(t *testing.T, token string) api.TraktLinkBody {
	t.Helper()
	answer := harness.do(t, http.MethodGet, "/me/trakt", token, nil)
	var link api.TraktLinkBody
	if err := json.Unmarshal([]byte(answer.body), &link); err != nil || answer.status != http.StatusOK {
		t.Fatalf("GET /me/trakt = %d %s", answer.status, answer.body)
	}
	return link
}

// linkTrakt starts the person's link, has them enter the code and polls once, as the server's loop
// does, and fails unless they are linked.
func (harness testHarness) linkTrakt(t *testing.T, token string) {
	t.Helper()
	if started := harness.do(t, http.MethodPost, "/me/trakt/link", token, nil); started.status != http.StatusOK {
		t.Fatalf("POST /me/trakt/link = %d %s", started.status, started.body)
	}
	harness.traktFake.enter()
	harness.clock.Advance(2 * time.Second)
	harness.trakt.Tick(t.Context())
	if link := harness.traktLink(t, token); link.State != "linked" || link.AccountName != "someone" {
		t.Fatalf("after the code was entered, the link is %+v; want linked as someone", link)
	}
}

// A person starts a link and is shown the code and Trakt's address, never the device's code; once
// they enter it the server's poll links them, and Unlink revokes the link at Trakt and forgets it.
func TestTrakt_APersonLinksTheirOwnAccountAndUnlinkRevokesIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	if link := harness.traktLink(t, admin); link.State != "none" {
		t.Errorf("before a start the link is %+v; want none", link)
	}
	started := harness.do(t, http.MethodPost, "/me/trakt/link", admin, nil)
	var link api.TraktLinkBody
	if err := json.Unmarshal([]byte(started.body), &link); err != nil || started.status != http.StatusOK ||
		link.State != "pending" || link.UserCode != "ABCD1234" ||
		link.VerificationURL != "https://trakt.tv/activate" || link.ExpiresAt == nil {
		t.Fatalf("POST /me/trakt/link = %d %s; want pending with the code and its address", started.status,
			started.body)
	}
	if strings.Contains(started.body, fakeTraktDeviceCode) {
		t.Errorf("the device's code left the server: %s", started.body)
	}
	harness.linkTrakt(t, admin)
	unlinked := harness.do(t, http.MethodDelete, "/me/trakt", admin, nil)
	if unlinked.status != http.StatusOK || !strings.Contains(unlinked.body, `"isRevoked":true`) {
		t.Errorf("DELETE /me/trakt = %d %s; want revoked", unlinked.status, unlinked.body)
	}
	if _, revokes := harness.traktFake.counts(); revokes != 1 {
		t.Errorf("Trakt was sent %d revokes; want 1", revokes)
	}
	if link := harness.traktLink(t, admin); link.State != "none" {
		t.Errorf("after Unlink the link is %+v; want none", link)
	}
}

// Cancel forgets a started link: its code is not shown again.
func TestTrakt_CancelForgetsAStartedLink(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.do(t, http.MethodPost, "/me/trakt/link", admin, nil)
	if cancelled := harness.do(t, http.MethodDelete, "/me/trakt/link", admin, nil); cancelled.status !=
		http.StatusNoContent {
		t.Fatalf("DELETE /me/trakt/link = %d %s", cancelled.status, cancelled.body)
	}
	if link := harness.traktLink(t, admin); link.State != "none" || link.UserCode != "" {
		t.Errorf("after Cancel the link is %+v; want none", link)
	}
}

// Only a role with linkTrakt may link, and /me says which may, so a client shows the card to them
// alone.
func TestTrakt_ARoleWithoutLinkTraktMayNotLink(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	made := harness.do(t, http.MethodPost, "/roles", admin, map[string]any{
		"name": "watchers", "capabilities": []string{}, "libraries": []any{},
	})
	if made.status != http.StatusCreated {
		t.Fatalf("POST /roles = %d %s", made.status, made.body)
	}
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "watcher", Password: "watcher-password", Role: "watchers"}); err != nil {
		t.Fatal(err)
	}
	watcher := harness.signIn(t, "watcher", "watcher-password")
	for _, request := range []struct{ method, path string }{
		{http.MethodGet, "/me/trakt"},
		{http.MethodPost, "/me/trakt/link"},
		{http.MethodDelete, "/me/trakt/link"},
		{http.MethodDelete, "/me/trakt"},
	} {
		wantError(t, harness.do(t, request.method, request.path, watcher, nil), http.StatusForbidden,
			api.CodeForbidden)
	}
	if me := harness.do(t, http.MethodGet, "/me", watcher, nil); !strings.Contains(me.body, `"canLinkTrakt":false`) {
		t.Errorf("GET /me of a role without linkTrakt = %d %s", me.status, me.body)
	}
	if me := harness.do(t, http.MethodGet, "/me", admin, nil); !strings.Contains(me.body, `"canLinkTrakt":true`) {
		t.Errorf("GET /me of the admin = %d %s", me.status, me.body)
	}
}

// The admin's switch turned off keeps a link but says Trakt is off, starts nothing and sends Trakt
// nothing.
func TestTrakt_TurnedOffTheLinkSaysSoAndTraktIsSentNothing(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.linkTrakt(t, admin)
	harness.do(t, http.MethodPost, "/users", admin,
		map[string]string{"name": "partner", "password": "partner-password", "role": "user"})
	partner := harness.signIn(t, "partner", "partner-password")
	if started := harness.do(t, http.MethodPost, "/me/trakt/link", partner, nil); started.status != http.StatusOK {
		t.Fatalf("POST /me/trakt/link = %d %s", started.status, started.body)
	}
	if err := harness.settings.Set(t.Context(),
		map[string]json.RawMessage{string(settings.ShouldUseTrakt): json.RawMessage("false")}, nil, false); err != nil {
		t.Fatal(err)
	}
	before, _ := harness.traktFake.counts()
	wantError(t, harness.do(t, http.MethodPost, "/me/trakt/link", admin, nil), http.StatusConflict, api.CodeConflict)
	if link := harness.traktLink(t, admin); link.State != "off" {
		t.Errorf("while Trakt is off the link is %+v; want off", link)
	}
	// The partner's started link is due a poll, and the code was entered: none is sent.
	harness.traktFake.enter()
	harness.clock.Advance(2 * time.Second)
	harness.trakt.Tick(t.Context())
	if after, _ := harness.traktFake.counts(); after != before {
		t.Errorf("Trakt was sent %d requests while off; want none", after-before)
	}
	if err := harness.settings.Set(t.Context(),
		map[string]json.RawMessage{string(settings.ShouldUseTrakt): json.RawMessage("true")}, nil, false); err != nil {
		t.Fatal(err)
	}
	if link := harness.traktLink(t, admin); link.State != "linked" {
		t.Errorf("turned on again the link is %+v; want it kept", link)
	}
}

// Removing a person unlinks them first: their link is revoked at Trakt and its row deleted.
func TestTrakt_RemovingAPersonUnlinksThemFirst(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.do(t, http.MethodPost, "/users", admin,
		map[string]string{"name": "partner", "password": "partner-password", "role": "user"})
	partner := harness.signIn(t, "partner", "partner-password")
	harness.linkTrakt(t, partner)
	if removed := harness.do(t, http.MethodDelete, "/users/2", admin, nil); removed.status != http.StatusNoContent {
		t.Fatalf("DELETE /users/2 = %d %s", removed.status, removed.body)
	}
	if _, revokes := harness.traktFake.counts(); revokes != 1 {
		t.Errorf("Trakt was sent %d revokes; want the removed person's link revoked", revokes)
	}
	if _, err := store.OrNotFound(harness.database.Read().GetTraktLink(t.Context(), 2)); err == nil {
		t.Error("the removed person's Trakt link is still stored")
	}
}
