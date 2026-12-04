// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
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
// it, and records every request.
type fakeTrakt struct {
	server *httptest.Server

	mutex           sync.Mutex
	statusByPath    map[string]int
	verificationURL string
	requests        []fakeRequest
	// failures holds what the fake could not write, for the test to fail on.
	failures []error
}

type fakeRequest struct {
	Path   string
	Header http.Header
	Body   map[string]string
	// Raw is the body as sent: a scrobble's is nested.
	Raw []byte
}

func newFakeTrakt(t *testing.T) *fakeTrakt {
	t.Helper()
	fake := &fakeTrakt{
		statusByPath: map[string]int{}, verificationURL: "https://auth.trakt.tv/activate",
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
	client, err := New(httpClient, fake.server.URL)
	if err != nil {
		t.Fatal(err)
	}
	return client
}

func (fake *fakeTrakt) answer(path string, status int) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.statusByPath[path] = status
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

func (fake *fakeTrakt) serve(writer http.ResponseWriter, request *http.Request) {
	body := map[string]string{}
	text, err := io.ReadAll(request.Body)
	if err == nil && len(text) > 0 {
		_ = json.Unmarshal(text, &body) //nolint:errcheck // a request the test reads as it can
	}
	fake.mutex.Lock()
	fake.requests = append(fake.requests, fakeRequest{
		Path: request.URL.Path, Header: request.Header.Clone(), Body: body, Raw: text,
	})
	status, isSet := fake.statusByPath[request.URL.Path]
	verificationURL := fake.verificationURL
	fake.mutex.Unlock()
	if !isSet {
		status = http.StatusOK
	}
	writer.Header().Set("Content-Type", "application/json")
	writer.WriteHeader(status)
	if status != http.StatusOK {
		if _, writeErr := io.WriteString(writer, `{"error":"refused"}`); writeErr != nil {
			fake.failures = append(fake.failures, writeErr)
		}
		return
	}
	var answer any
	switch request.URL.Path {
	case "/oauth/device/code":
		answer = map[string]any{
			"device_code": fakeDeviceCode, "user_code": "ABCD1234", "verification_url": verificationURL,
			"expires_in": 600, "interval": 6,
		}
	case "/oauth/device/token":
		answer = map[string]any{
			"access_token": fakeAccessToken, "refresh_token": fakeRefreshToken, "expires_in": 7 * 24 * 3600,
			"token_type": "bearer", "scope": "public", "created_at": 1,
		}
	case "/oauth/token":
		answer = map[string]any{
			"access_token": fakeNewAccess, "refresh_token": fakeNewRefresh, "expires_in": 7 * 24 * 3600,
		}
	case "/users/settings":
		answer = map[string]any{"user": map[string]any{"username": "someone"}}
	default:
		answer = map[string]any{}
	}
	encoded, err := json.Marshal(answer)
	if err == nil {
		_, err = writer.Write(encoded)
	}
	if err != nil {
		fake.failures = append(fake.failures, err)
	}
}
