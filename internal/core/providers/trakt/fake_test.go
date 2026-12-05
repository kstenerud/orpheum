// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"encoding/json"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/outbound"
)

// The fake's codes and tokens, which no log line may hold.
const (
	fakeDeviceCode   = "DEVICE-c0de-fake"
	fakeAccessToken  = "ACCESS-t0ken-fake"
	fakeRefreshToken = "REFRESH-t0ken-fake"
	fakeNewAccess    = "ACCESS-t0ken-new"
	fakeNewRefresh   = "REFRESH-t0ken-new"
)

// fakeTrakt is Trakt's API as this package uses it: it answers each path with the status set for
// it, and records every request. A path no test set answers from the fake's state where it has one
// (fakestate_test.go): a stop, a change of the history, the watched list and a title's entries.
type fakeTrakt struct {
	server *httptest.Server

	mutex        sync.Mutex
	statusByPath map[string]int
	// bodyByPath is a path's body in place of its own, whatever its status; headerByPath its
	// headers.
	bodyByPath   map[string]string
	headerByPath map[string]http.Header
	// statusForAll, when set, is every path's status, as a registration Trakt deleted answers.
	statusForAll int
	// fault, when set, is every request's failure before it reaches the fake: Trakt not reached.
	fault           error
	verificationURL string
	// activities is what /sync/last_activities says of the person's films and episodes, history
	// their plays by "movies" and "episodes", newest first, and pauses their resume points, each
	// served a page at a time.
	activities string
	history    map[string][]map[string]any
	pauses     []map[string]any
	// pausedAt is what /sync/last_activities says of when they last paused, and noSeasons whether
	// the watched list gives a show's seasons.
	pausedAt  string
	noSeasons bool
	requests  []fakeRequest
	// failures holds what the fake could not write, for the test to fail on.
	failures []error
	state    fakeState
}

type fakeRequest struct {
	Path string
	// Page is the page asked for, "" where none is.
	Page   string
	Header http.Header
	Body   map[string]string
	// Raw is the body as sent: a scrobble's is nested.
	Raw []byte
}

func newFakeTrakt(t *testing.T) *fakeTrakt {
	t.Helper()
	fake := &fakeTrakt{
		statusByPath: map[string]int{}, verificationURL: "https://auth.trakt.tv/activate",
		bodyByPath: map[string]string{}, headerByPath: map[string]http.Header{},
		activities: "2026-01-01T00:00:00.000Z", history: map[string][]map[string]any{}, state: newFakeState(),
	}
	fake.server = httptest.NewServer(http.HandlerFunc(fake.serve))
	t.Cleanup(fake.server.Close)
	t.Cleanup(func() {
		for _, failure := range fake.failures {
			t.Errorf("the fake Trakt could not answer: %v", failure)
		}
	})
	return fake
}

func (fake *fakeTrakt) client(t *testing.T) *Client {
	t.Helper()
	httpClient, err := outbound.NewClient(5*time.Second, "test")
	if err != nil {
		t.Fatal(err)
	}
	httpClient.Transport = faultTransport{base: httpClient.Transport, fake: fake}
	client, err := New(httpClient, fake.server.URL, fake.server.URL)
	if err != nil {
		t.Fatal(err)
	}
	return client
}

// faultTransport fails every request with the fake's fault while one is set, recording it as a
// request made: Trakt not reached, at once, with no real time passing.
type faultTransport struct {
	base http.RoundTripper
	fake *fakeTrakt
}

func (transport faultTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	transport.fake.mutex.Lock()
	fault := transport.fake.fault
	transport.fake.mutex.Unlock()
	if fault == nil {
		return transport.base.RoundTrip(request) //nolint:wrapcheck // the transport's own error
	}
	var raw []byte
	if request.Body != nil {
		raw, _ = io.ReadAll(request.Body) //nolint:errcheck // a request the test reads as it can
	}
	transport.fake.mutex.Lock()
	transport.fake.requests = append(transport.fake.requests, fakeRequest{
		Path: request.URL.Path, Header: request.Header.Clone(), Body: map[string]string{}, Raw: raw,
	})
	transport.fake.mutex.Unlock()
	return nil, fault
}

// fail makes every request fail with fault before it reaches the fake; nil ends it.
func (fake *fakeTrakt) fail(fault error) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.fault = fault
}

// answerAll makes every path answer status; 0 ends it.
func (fake *fakeTrakt) answerAll(status int) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.statusForAll = status
}

// answerWith makes path answer status with body and header in place of its own.
func (fake *fakeTrakt) answerWith(path string, status int, body string, header http.Header) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.statusByPath[path] = status
	fake.bodyByPath[path] = body
	fake.headerByPath[path] = header
}

func (fake *fakeTrakt) answer(path string, status int) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.statusByPath[path] = status
}

// answerAgain has path answered as the fake would, the status a test set for it gone.
func (fake *fakeTrakt) answerAgain(path string) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	delete(fake.statusByPath, path)
}

// watched makes the person's history at Trakt plays, of "movies" or "episodes", and says it
// changed, as watching at Trakt does.
func (fake *fakeTrakt) watched(kind string, plays ...map[string]any) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.history[kind] = plays
	fake.hold(kind, plays)
	fake.moved()
}

// paused makes the person's resume points at Trakt pauses and says they changed, as pausing at
// Trakt does: last_activities' paused_at is inside its movies and episodes.
func (fake *fakeTrakt) paused(pauses ...map[string]any) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.pauses = pauses
	fake.pausedAt = time.Unix(int64(len(fake.pausedAt)), 0).UTC().Format(time.RFC3339) + fake.pausedAt
}

// givesNoSeasons makes the watched list give each show without its seasons, as the real Trakt was
// measured to.
func (fake *fakeTrakt) givesNoSeasons() {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.noSeasons = true
}

func (fake *fakeTrakt) count() int {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	return len(fake.requests)
}

func (fake *fakeTrakt) sendTo(verificationURL string) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.verificationURL = verificationURL
}

func (fake *fakeTrakt) requestsTo(path string) []fakeRequest {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	var to []fakeRequest
	for _, request := range fake.requests {
		if request.Path == path {
			to = append(to, request)
		}
	}
	return to
}

// fakeOverride is what a test set a path to answer in place of its own: its status (200 unless
// set), and a body when a test set one or the status is not 200.
type fakeOverride struct {
	status  int
	body    string
	hasBody bool
}

// override is what a test set path to answer, and whether it set anything. Called with the mutex
// held.
func (fake *fakeTrakt) override(path string) (fakeOverride, bool) {
	status, isSet := fake.statusByPath[path]
	if fake.statusForAll != 0 {
		status, isSet = fake.statusForAll, true
	}
	if !isSet {
		status = http.StatusOK
	}
	body, hasBody := fake.bodyByPath[path]
	if !hasBody && status != http.StatusOK {
		body, hasBody = `{"error":"refused"}`, true
	}
	return fakeOverride{status: status, body: body, hasBody: hasBody}, isSet || hasBody
}

func (fake *fakeTrakt) serve(writer http.ResponseWriter, request *http.Request) {
	body := map[string]string{}
	text, err := io.ReadAll(request.Body)
	if err == nil && len(text) > 0 {
		_ = json.Unmarshal(text, &body) //nolint:errcheck // a request the test reads as it can
	}
	fake.mutex.Lock()
	fake.requests = append(fake.requests, fakeRequest{
		Path: request.URL.Path, Page: request.URL.Query().Get("page"), Header: request.Header.Clone(), Body: body,
		Raw: text,
	})
	overridden, isOverridden := fake.override(request.URL.Path)
	// No Date but one a test sets: the server's own would be the real clock's (D622, the clock
	// warning).
	writer.Header()["Date"] = nil
	maps.Copy(writer.Header(), fake.headerByPath[request.URL.Path])
	if !isOverridden {
		if stated, isStated := fake.serveState(request, text); isStated {
			fake.mutex.Unlock()
			fake.write(writer, stated)
			return
		}
	}
	answer := fake.ownAnswer(request)
	fake.mutex.Unlock()
	if !overridden.hasBody {
		fake.write(writer, fakeAnswer{status: overridden.status, body: answer})
		return
	}
	writer.Header().Set("Content-Type", "application/json")
	writer.WriteHeader(overridden.status)
	if _, writeErr := io.WriteString(writer, overridden.body); writeErr != nil {
		fake.mutex.Lock()
		defer fake.mutex.Unlock()
		fake.failures = append(fake.failures, writeErr)
	}
}

// ownAnswer is the body the fake answers a request with that no test set and its state does not
// answer. Called with the mutex held.
func (fake *fakeTrakt) ownAnswer(request *http.Request) any {
	switch request.URL.Path {
	case "/oauth/device/code":
		return map[string]any{
			"device_code": fakeDeviceCode, "user_code": "ABCD1234", "verification_url": fake.verificationURL,
			"expires_in": 600, "interval": 6,
		}
	case "/oauth/device/token":
		return map[string]any{
			"access_token": fakeAccessToken, "refresh_token": fakeRefreshToken, "expires_in": 7 * 24 * 3600,
			"token_type": "bearer", "scope": "public", "created_at": 1,
		}
	case "/oauth/token":
		return map[string]any{
			"access_token": fakeNewAccess, "refresh_token": fakeNewRefresh, "expires_in": 7 * 24 * 3600,
		}
	case "/users/settings":
		return map[string]any{"user": map[string]any{"username": "someone"}}
	case "/sync/last_activities":
		return map[string]any{
			"all":      fake.activities,
			"movies":   map[string]any{"watched_at": fake.activities, "paused_at": fake.pausedAt},
			"episodes": map[string]any{"watched_at": fake.activities, "paused_at": fake.pausedAt},
		}
	}
	lists := map[string][]map[string]any{
		"/sync/history/movies": fake.history["movies"], "/sync/history/episodes": fake.history["episodes"],
		"/sync/playback": fake.pauses,
	}
	if list, isList := lists[request.URL.Path]; isList {
		return pageOf(list, request)
	}
	return map[string]any{}
}

// write writes answer, as JSON.
func (fake *fakeTrakt) write(writer http.ResponseWriter, answer fakeAnswer) {
	maps.Copy(writer.Header(), answer.header)
	writer.Header().Set("Content-Type", "application/json")
	writer.WriteHeader(answer.status)
	encoded, err := json.Marshal(answer.body)
	if err == nil {
		_, err = writer.Write(encoded)
	}
	if err != nil {
		fake.mutex.Lock()
		defer fake.mutex.Unlock()
		fake.failures = append(fake.failures, err)
	}
}

// pageOf is the page of plays a request's page and limit ask for: none past the last (Trakt's
// pagination).
func pageOf(plays []map[string]any, request *http.Request) []map[string]any {
	page, pageErr := strconv.Atoi(request.URL.Query().Get("page"))
	limit, limitErr := strconv.Atoi(request.URL.Query().Get("limit"))
	if pageErr != nil || limitErr != nil || page < 1 || limit < 1 {
		return []map[string]any{}
	}
	from := min((page-1)*limit, len(plays))
	return append([]map[string]any{}, plays[from:min(from+limit, len(plays))]...)
}
