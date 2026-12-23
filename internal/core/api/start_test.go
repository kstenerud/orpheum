// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/base64"
	"encoding/json"
	"io"
	"maps"
	"net/http"
	"reflect"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/internal/core/api"
)

// startQuestion is a loader's compatibility question as a start's query carries it, of a protocol
// too old for the core, so its verdict is no default.
const startQuestion = "compat=1&role=loader&name=orpheum-loader&release=v0.0.1&speaks=protocol:1-1"

// started is GET /start at address with the question startQuestion, as token, and its answer.
func (harness testHarness) started(t *testing.T, token, address string) (response, api.StartBody) {
	t.Helper()
	answer := harness.do(t, http.MethodGet, "/start?"+startQuestion+"&address="+address, token, nil)
	var body api.StartBody
	if err := json.Unmarshal([]byte(answer.body), &body); err != nil || answer.status != http.StatusOK {
		t.Fatalf("GET /start at %s = %d %s", address, answer.status, answer.body)
	}
	return answer, body
}

// startFirstRead is api.StartFirstReadBody as a test reads it: an item's body is a union huma
// documents and Go only writes, so its JSON is read as it is.
type startFirstRead struct {
	Me     api.UserBody `json:"me"`
	Screen *struct {
		Name string              `json:"name"`
		Home *api.HomeOutputBody `json:"home"`
		Item json.RawMessage     `json:"item"`
	} `json:"screen"`
	PlaysElsewhere *api.PlaysElsewhereBody `json:"playsElsewhere"`
}

// firstReadOf is a start's first read, decoded, failing the test where it carries none.
func firstReadOf(t *testing.T, body api.StartBody) startFirstRead {
	t.Helper()
	var read startFirstRead
	if body.FirstRead == "" {
		t.Fatal("the start carried no first read")
	}
	if err := json.Unmarshal([]byte(body.FirstRead), &read); err != nil {
		t.Fatalf("the first read is no StartFirstReadBody: %v", err)
	}
	return read
}

// wantSameJSON fails the test where part, written as JSON, says other than answered, an endpoint's
// own answer.
func wantSameJSON(t *testing.T, name string, part any, answered response) {
	t.Helper()
	if answered.status != http.StatusOK {
		t.Fatalf("%s's own endpoint answered %d %s", name, answered.status, answered.body)
	}
	encoded, err := json.Marshal(part)
	if err != nil {
		t.Fatal(err)
	}
	var got, want any
	if err := json.Unmarshal(encoded, &got); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal([]byte(answered.body), &want); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("the start's %s =\n%s\nwant its endpoint's\n%s", name, encoded, answered.body)
	}
}

// A start answers anyone the compatibility answer to the question its query asks, the signed manifest
// and the client's page, each as its own endpoint answers it, and, without a session the core knows,
// no first read; a core that has said nothing of what it speaks answers no start, so a loader asks
// as before (D723 §1, §4).
func TestStart_AnswersTheCompatibilityManifestAndPageAsTheirOwnEndpointsDo(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	wantError(t, harness.do(t, http.MethodGet, "/start?address=/", "", nil), http.StatusNotFound, api.CodeNotFound)
	harness.server.ServeCompat("v1.2.3", compat.Speaks{"loader": compat.RangeOf(1, 1)})
	_, bare := harness.started(t, "", "/")
	if bare.ClientManifest != nil || bare.ClientPage != "" || bare.FirstRead != "" {
		t.Errorf("a core of no client answered %+v; want neither manifest nor page nor first read", bare)
	}
	page := []byte("<!doctype html><title>page</title>")
	harness.server.SetClientManifest([]byte(`{"version":"test","script":"index-x.js","files":[]}`))
	harness.server.SetClientPage(page)
	answered, body := harness.started(t, "", "/")
	if body.Compat.Verdict == compat.VerdictOK {
		t.Errorf("a question of protocol 1 was answered %q; want the question the query asked", body.Compat.Verdict)
	}
	compatAnswer := harness.compatAnswered(t, startQuestion)
	wantSameJSON(t, "compatibility answer", body.Compat, compatAnswer)
	wantSameJSON(t, "manifest", body.ClientManifest, harness.do(t, http.MethodGet, "/client-manifest", "", nil))
	decoded, err := base64.RawURLEncoding.DecodeString(body.ClientPage)
	if err != nil || string(decoded) != string(page) {
		t.Errorf("the start's page = %q (%v); want index.html's bytes", decoded, err)
	}
	if body.FirstRead != "" || answered.header.Get("Set-Cookie") != "" {
		t.Errorf("a start with no session carried a first read or a cookie: %+v", body)
	}
	harness.createAdminAndSignIn(t)
	if _, refused := harness.started(t, "not-a-session", "/"); refused.FirstRead != "" {
		t.Errorf("a token the core does not know got a first read: %s", refused.FirstRead)
	}
}

// A start names the suggestion's site to anyone, signed in or not, for every dead end of the page it
// starts to go to: a guest by link has no session at Decline (D807 §1, §2).
func TestStart_NamesTheSuggestionsSiteForEveryDeadEnd(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	harness.server.ServeCompat("v1.2.3", compat.Speaks{"loader": compat.RangeOf(1, 1)})
	if _, body := harness.started(t, "", "/"); body.DeadEndSite != "https://orpheum-app.com/" {
		t.Errorf("a start sends dead ends to %q; want the suggestion's https://orpheum-app.com/", body.DeadEndSite)
	}
}

// A start answers its question in the version it asks, under that version's key alone: compat for
// version 1, as a loader of v0.8.44 reads it, and compatibilityAnswer for version 2, for one naming
// none and for one naming a version the core does not know, each as GET /compat answers it but for
// the grease key, which the start's schema would otherwise name (D785 §2, §4).
func TestStart_AnswersTheCompatibilityQuestionInTheVersionItAsks(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	harness.server.ServeCompat("v1.2.3", compat.Speaks{"loader": compat.RangeOf(1, 1)})
	asking := "role=loader&name=orpheum-loader&release=v0.0.1&speaks=protocol:1-1"
	for query, version := range map[string]int{
		"compat=1&" + asking: 1, "answerVersion=1&" + asking: 1, "answerVersion=2&" + asking: 2, asking: 2,
		"compat=999&" + asking: 2,
	} {
		answered := harness.do(t, http.MethodGet, "/start?"+query+"&address=/", "", nil)
		var keys map[string]json.RawMessage
		if err := json.Unmarshal([]byte(answered.body), &keys); err != nil {
			t.Fatalf("GET /start?%s = %d %s", query, answered.status, answered.body)
		}
		_, hasV1 := keys["compat"]
		newer, hasV2 := keys["compatibilityAnswer"]
		if hasV1 != (version == 1) || hasV2 != (version == 2) {
			t.Errorf("GET /start?%s answered the keys %v; want version %d's alone", query,
				slices.Sorted(maps.Keys(keys)),
				version)
			continue
		}
		if version != 2 {
			continue
		}
		var endpoint map[string]any
		if err := json.Unmarshal([]byte(harness.compatAnswered(t, query).body), &endpoint); err != nil {
			t.Fatal(err)
		}
		delete(endpoint, compat.GreaseKey)
		var started map[string]any
		if err := json.Unmarshal(newer, &started); err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(started, endpoint) {
			t.Errorf("GET /start?%s answered %s, not GET /compat's %v", query, newer, endpoint)
		}
	}
}

// compatAnswered is the core's answer at compat.Path to the question query asks.
func (harness testHarness) compatAnswered(t *testing.T, query string) response {
	t.Helper()
	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet,
		harness.httpServer.URL+compat.Path+"?"+query, http.NoBody)
	if err != nil {
		t.Fatal(err)
	}
	answer, err := harness.httpServer.Client().Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = answer.Body.Close() }() //nolint:errcheck // read to its end
	text, err := io.ReadAll(answer.Body)
	if err != nil {
		t.Fatal(err)
	}
	return response{status: answer.StatusCode, body: string(text), header: answer.Header}
}

// A session's start carries who is signed in with the shell as GET /me?shell=true answers it, sets
// the media cookie as it does, and carries Home's rows as GET /home answers them (D723 §1).
func TestStart_TheFirstReadIsMeWithTheShellAndHomeAsTheirEndpointsAnswer(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	harness.server.ServeCompat("v1.2.3", nil)
	admin := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	answered, body := harness.started(t, admin, "/")
	read := firstReadOf(t, body)
	wantSameJSON(t, "who is signed in", read.Me, harness.do(t, http.MethodGet, "/me?shell=true", admin, nil))
	if read.Me.Shell == nil {
		t.Error("the first read carried no shell")
	}
	if answered.header.Get("Set-Cookie") == "" {
		t.Error("a session's start set no media cookie")
	}
	if read.Screen == nil || read.Screen.Name != "home" || read.Screen.Home == nil {
		t.Fatalf("the start at / carried the screen %+v; want Home's", read.Screen)
	}
	wantSameJSON(t, "Home", read.Screen.Home, harness.do(t, http.MethodGet, "/home", admin, nil))
}

// A start at a title's or a series' page carries the item as GET /items/{id} answers it, a series'
// at the season its address says; at an address the core names no screen of, or an item that cannot
// be read, it carries who is signed in alone, and the screen reads as now (D723 §3).
func TestStart_ATitlesOrASeriesPageCarriesTheItemAsGetItemsAnswersIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	harness.server.ServeCompat("v1.2.3", nil)
	admin := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	for address, endpoint := range map[string]string{
		"/titles/10":          "/items/10",
		"/series/20":          "/items/20",
		"/series/20?season=1": "/items/20?season=1",
	} {
		_, body := harness.started(t, admin, address)
		screen := firstReadOf(t, body).Screen
		if screen == nil || len(screen.Item) == 0 {
			t.Fatalf("the start at %s carried %s; want its item", address, body.FirstRead)
		}
		wantSameJSON(t, "item at "+address, screen.Item, harness.do(t, http.MethodGet, endpoint, admin, nil))
	}
	for _, address := range []string{"/settings", "/titles/999"} {
		_, body := harness.started(t, admin, address)
		if read := firstReadOf(t, body); read.Screen != nil || read.Me.Shell == nil {
			t.Errorf("the start at %s carried the screen %+v; want the shell alone", address, read.Screen)
		}
	}
}

// A start says the cast the asking device sends, as its live connection's first message would, and
// the sessions the person is in as GET /me/together answers them (D723 §6).
func TestStart_SaysTheCastThisDeviceSendsAndTheSessionsAsMeTogetherDoes(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	harness.server.ServeCompat("v1.2.3", nil)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	receiver := harness.thisDevice(t, tvToken)
	harness.dialLive(t, tvToken).awaitDevices(receiver)
	_, before := harness.started(t, phoneToken, "/settings")
	if elsewhere := firstReadOf(t, before).PlaysElsewhere; elsewhere == nil || elsewhere.Sending != nil ||
		len(elsewhere.Together.Sessions) != 0 {
		t.Errorf("before any cast or session the start said %+v; want nothing playing elsewhere", elsewhere)
	}
	cast := startedCast(t, harness.startCast(t, phoneToken, receiver, 0))
	harness.openTogether(t, phoneToken)
	_, body := harness.started(t, phoneToken, "/settings")
	elsewhere := firstReadOf(t, body).PlaysElsewhere
	if elsewhere == nil || elsewhere.Sending == nil || elsewhere.Sending.CastID != cast.CastID ||
		elsewhere.Sending.ReceiverDeviceID != receiver {
		t.Fatalf("the phone's start said %+v; want its cast %d to device %d", elsewhere, cast.CastID, receiver)
	}
	wantSameJSON(t, "sessions", elsewhere.Together, harness.do(t, http.MethodGet, "/me/together", phoneToken, nil))
	if len(elsewhere.Together.Sessions) != 1 {
		t.Errorf("the start's sessions = %+v; want the one the phone opened", elsewhere.Together)
	}
	_, receiving := harness.started(t, tvToken, "/settings")
	if sending := firstReadOf(t, receiving).PlaysElsewhere.Sending; sending != nil {
		t.Errorf("the receiving TV's start said it sends %+v", sending)
	}
}
