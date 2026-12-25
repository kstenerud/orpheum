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
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// fakeTraktDeviceCode is the device's code the fake Trakt hands out, which never leaves the server.
const fakeTraktDeviceCode = "fake-trakt-device-code-0123"

// fakeTrakt is Trakt's device-code sign-in, faked: the token poll answers pending until a test
// says the person entered the code (D610).
type fakeTrakt struct {
	*httptest.Server
	mutex     sync.Mutex
	isEntered bool
	// refusesApp is Trakt refusing this server's registration: 403 to everything.
	refusesApp bool
	// date is every answer's Date header, "" for none.
	date string
	// requests counts every request, revokes the revokes and asks those asking what changed.
	requests, revokes, asks int
	// scrobbles are the scrobbles' paths, each with the token it was sent with.
	scrobbles []string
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
	// No Date but the one a test sets: the server's own is the real clock's (D622, the clock warning).
	writer.Header()["Date"] = nil
	if fake.date != "" {
		writer.Header().Set("Date", fake.date)
	}
	if fake.refusesApp {
		writer.WriteHeader(http.StatusForbidden)
		return
	}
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
	case "/sync/last_activities":
		fake.asks++
		// Nothing watched at Trakt: stage c's read finds it so and never holds back what is sent.
		body = `{"all":"2026-01-01T00:00:00.000Z","movies":{},"episodes":{}}`
	case "/sync/history/movies", "/sync/history/episodes", "/sync/watched/movies", "/sync/watched/shows",
		"/sync/playback":
		// Nothing watched or paused at Trakt: the pull reads empty lists (D622 §7).
		body = `[]`
	default:
		if strings.HasPrefix(request.URL.Path, "/search/") {
			// Trakt finds a title by its ids: its own id, which its entries are read by (D622).
			body = `[{"type":"movie","score":1000,"movie":{"ids":{"trakt":1}}}]`
			if request.URL.Query().Get("type") == "episode" {
				body = `[{"type":"episode","score":1000,"episode":{"ids":{"trakt":1}}}]`
			}
			break
		}
		if strings.HasPrefix(request.URL.Path, "/sync/history/") {
			// A title's entries, read before and after a write to it (D622): none.
			body = `[]`
			break
		}
		if !strings.HasPrefix(request.URL.Path, "/scrobble/") {
			writer.WriteHeader(http.StatusNotFound)
			return
		}
		fake.scrobbles = append(fake.scrobbles, request.URL.Path+" "+request.Header.Get("Authorization"))
		writer.WriteHeader(http.StatusCreated)
		body = `{}`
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

// sent are the scrobbles Trakt was sent, each its path and the token it came with.
func (fake *fakeTrakt) sent() string {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	return strings.Join(fake.scrobbles, "\n")
}

// asked is how many times Trakt was asked what changed.
func (fake *fakeTrakt) asked() int {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	return fake.asks
}

// Opening Home has the server's next tick ask the person's Trakt what changed, within the hour it
// would wait otherwise; the answer to Home waits on no request to Trakt (D622 §7).
func TestTrakt_OpeningHomeAsksTheirTraktWhatChanged(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.linkTrakt(t, admin)
	harness.sendToTrakt(t)
	asked := harness.traktFake.asked()
	harness.sendToTrakt(t)
	if got := harness.traktFake.asked(); got != asked {
		t.Fatalf("with Home not opened, Trakt was asked what changed %d times in 4 s; want none", got-asked)
	}
	if answer := harness.do(t, http.MethodGet, "/home", admin, nil); answer.status != http.StatusOK {
		t.Fatalf("GET /home = %d %s", answer.status, answer.body)
	}
	if got := harness.traktFake.asked(); got != asked {
		t.Errorf("Home's answer asked Trakt %d times; want none, left to the tick", got-asked)
	}
	harness.sendToTrakt(t)
	if got := harness.traktFake.asked(); got != asked+1 {
		t.Errorf("after Home was opened, Trakt was asked what changed %d times; want once", got-asked)
	}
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
		link.VerificationURL != "https://trakt.tv/activate" || link.ExpiresAtMs == 0 {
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

// sendToTrakt lets the server's Trakt loop run for a few seconds.
func (harness testHarness) sendToTrakt(t *testing.T) {
	t.Helper()
	for range 4 {
		harness.clock.Advance(time.Second)
		harness.trakt.Tick(t.Context())
	}
}

// A person's own play goes to their own Trakt as it starts and pauses; below the point where the
// server calls the film watched a pause is sent and never a stop, though Trakt would call 85 % a
// play; once a report finishes it here, a stop follows (D615 §3).
func TestTrakt_APlayIsSentAsItPausesAndAsWatchedOnlyOnceFinishedHere(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	storetest.ExecRaw(t, harness.databasePath,
		"INSERT INTO item_provider_id (item_id, provider, provider_id) VALUES (11, 'tmdb', '5011')")
	harness.linkTrakt(t, admin)
	playing := harness.play(t, admin, chrome(2))
	// Film 2 is 1,200 s long: 1,020 s is 85 %, short of the 90 % that finishes it (D615).
	paused := reportBody(1, 1_020_000, 0)
	events, isList := paused["events"].([]any)
	if !isList {
		t.Fatalf("the report's events: %T", paused["events"])
	}
	paused["events"] = append(events, map[string]any{
		"kind": "paused", "positionMs": 1_020_000, "happenedMonoMs": 1_000_000,
	})
	if answer := harness.report(t, admin, playing, paused); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	harness.sendToTrakt(t)
	want := "/scrobble/start Bearer fake-access\n/scrobble/pause Bearer fake-access"
	if sent := harness.traktFake.sent(); sent != want {
		t.Fatalf("below the watched point Trakt was sent\n%s\nwant\n%s", sent, want)
	}
	if answer := harness.report(t, admin, playing, reportBody(2, 1_150_000, 0)); answer.status != http.StatusOK {
		t.Fatalf("the finishing report: %d %s", answer.status, answer.body)
	}
	harness.sendToTrakt(t)
	want += "\n/scrobble/stop Bearer fake-access"
	if sent := harness.traktFake.sent(); sent != want {
		t.Errorf("once finished here Trakt was sent\n%s\nwant\n%s", sent, want)
	}
}

// A signed-in Watch Together viewer's watching is their own (D191), and goes to their own Trakt:
// here only the viewer is linked, and their film's finish is sent.
func TestTrakt_AWatchTogetherViewersWatchingGoesToTheirOwnTrakt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	partner := harness.signInPartner(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	storetest.ExecRaw(t, harness.databasePath,
		"INSERT INTO item_provider_id (item_id, provider, provider_id) VALUES (11, 'tmdb', '5011')")
	harness.linkTrakt(t, partner)
	opened := harness.openTogether(t, admin)
	membership := harness.joinByLinkAs(t, admin, partner, opened.Body.SessionID)
	host := harness.dialTogether(t, opened.Body.MembershipCredential)
	host.awaitWelcome()
	credential := membership.Body.MembershipCredential
	viewer := harness.dialTogether(t, credential)
	viewer.awaitWelcome()
	putOn(host, viewer, 2)
	started := harness.viewerPlayback(t, credential)
	var playing decision
	if err := json.Unmarshal([]byte(started.body), &playing); err != nil || started.status != http.StatusOK {
		t.Fatalf("POST /together/playback = %d %s", started.status, started.body)
	}
	if answer := harness.report(t, credential, playing, reportBody(1, 1_150_000, 0)); answer.status != http.StatusOK {
		t.Fatalf("the viewer's report: %d %s", answer.status, answer.body)
	}
	harness.sendToTrakt(t)
	if sent := harness.traktFake.sent(); !strings.Contains(sent, "/scrobble/stop Bearer fake-access") {
		t.Errorf("the viewer's Trakt was sent\n%s\nwant their film's stop", sent)
	}
}

// This server's clock more than two minutes from the Date of Trakt's answers is one admin problem on
// Settings, never on System, with the seconds apart; back within two minutes, it is gone (D622, the
// clock warning; D836, the plan's answer 2).
func TestTrakt_TheClockApartFromTraktsIsOneItemOnSettings(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.linkTrakt(t, admin)
	clockApart := func() []api.AttentionItemBody {
		harness.clock.Advance(time.Hour)
		harness.trakt.Tick(t.Context())
		pages := attentionPages(t, harness, admin)
		if kindsIn(pages.Diagnostics, "traktClockApart") != 0 {
			t.Errorf("Diagnostics lists %+v; want Trakt's clock on Settings alone", pages.Diagnostics)
		}
		if pages.Settings == nil {
			return nil
		}
		var found []api.AttentionItemBody
		for _, item := range pages.Settings.Items {
			if item.Kind == "traktClockApart" {
				found = append(found, item)
			}
		}
		return found
	}
	harness.traktFake.mutex.Lock()
	harness.traktFake.date = harness.clock.Now().Add(time.Hour + 10*time.Minute).UTC().Format(http.TimeFormat)
	harness.traktFake.mutex.Unlock()
	if found := clockApart(); len(found) != 1 || !found[0].IsProblem || found[0].Count != 600 {
		t.Errorf("Trakt's clock ten minutes ahead lists %+v on Settings; want one problem, 600 seconds apart", found)
	}
	harness.traktFake.mutex.Lock()
	harness.traktFake.date = harness.clock.Now().Add(time.Hour).UTC().Format(http.TimeFormat)
	harness.traktFake.mutex.Unlock()
	if found := clockApart(); len(found) != 0 {
		t.Errorf("back on Trakt's time, Settings lists %+v; want no clock apart", found)
	}
}

// kindsIn is how many of a page's items are of the kind; none for a page that is absent.
func kindsIn(page *api.AttentionPageBody, kind string) int {
	if page == nil {
		return 0
	}
	count := 0
	for _, item := range page.Items {
		if item.Kind == kind {
			count++
		}
	}
	return count
}

// Trakt refusing this server's app is one admin item on Settings, never on System, and the person's
// card says it; a start is refused without asking Trakt, the person stays linked, and Unlink ends
// the link here (D836, the plan's answer 2).
func TestTrakt_ARefusedAppIsOneItemAndTheLinkStays(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.linkTrakt(t, admin)
	harness.traktFake.mutex.Lock()
	harness.traktFake.refusesApp = true
	harness.traktFake.mutex.Unlock()
	harness.clock.Advance(time.Hour)
	harness.trakt.Tick(t.Context())
	if link := harness.traktLink(t, admin); link.State != "linked" || link.Problem != "appRefused" {
		t.Fatalf("with the app refused the link is %+v; want linked, appRefused", link)
	}
	pages := attentionPages(t, harness, admin)
	if refused := kindsIn(pages.Settings, "traktAppRefused"); refused != 1 {
		t.Errorf("Settings lists %+v; want one traktAppRefused", pages.Settings)
	}
	if refused := kindsIn(pages.Diagnostics, "traktAppRefused"); refused != 0 {
		t.Errorf("Diagnostics lists %+v; want Trakt's refusal on Settings alone", pages.Diagnostics)
	}
	before, _ := harness.traktFake.counts()
	if started := harness.do(t, http.MethodPost, "/me/trakt/link", admin, nil); started.status != http.StatusConflict {
		t.Errorf("POST /me/trakt/link = %d %s; want 409", started.status, started.body)
	}
	if after, _ := harness.traktFake.counts(); after != before {
		t.Errorf("a start asked Trakt %d times while it refuses the app; want 0", after-before)
	}
	unlinked := harness.do(t, http.MethodDelete, "/me/trakt", admin, nil)
	if unlinked.status != http.StatusOK || !strings.Contains(unlinked.body, `"isRevoked":false`) {
		t.Errorf("DELETE /me/trakt = %d %s; want unlinked, not revoked", unlinked.status, unlinked.body)
	}
	if link := harness.traktLink(t, admin); link.State != "none" {
		t.Errorf("after Unlink the link is %+v; want none", link)
	}
}

// A title's page says whether its person's Trakt is linked, so a mark unwatched asks first (D622
// section 3); linked, the card carries the offer at linking, asked until answered, and an answer is
// kept (D622 section 9).
func TestTrakt_ATitleSaysWhetherItsPersonIsLinkedAndTheOfferIsAnswered(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmsAsTitles(t)
	isLinked := func() bool {
		t.Helper()
		var title struct {
			IsTraktLinked bool `json:"isTraktLinked"`
		}
		harness.readJSON(t, "/items/11", admin, &title)
		return title.IsTraktLinked
	}
	if isLinked() {
		t.Errorf("before linking, film 11 says its person is linked; want not")
	}
	harness.linkTrakt(t, admin)
	if !isLinked() {
		t.Errorf("once linked, film 11 says its person is not; want linked")
	}
	if link := harness.traktLink(t, admin); link.HistoryOffer != "asked" {
		t.Errorf("once linked, the offer is %q; want asked", link.HistoryOffer)
	}
	answered := harness.do(t, http.MethodPut, "/me/trakt/history-offer", admin, map[string]any{"isSend": false})
	if answered.status != http.StatusOK || !strings.Contains(answered.body, `"historyOffer":"declined"`) {
		t.Errorf("PUT /me/trakt/history-offer no = %d %s; want declined", answered.status, answered.body)
	}
}
