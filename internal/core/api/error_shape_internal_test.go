// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"bytes"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// wantErrorShape asserts an answer is an error in the API's one shape, {"error":{"code","message"}},
// with the status and code given, and nothing else in it (D675 §8).
func wantErrorShape(t *testing.T, answer *httptest.ResponseRecorder, status int, code Code) {
	t.Helper()
	if answer.Code != status {
		t.Errorf("answered %d %q; want %d", answer.Code, answer.Body.String(), status)
	}
	if contentType := answer.Header().Get("Content-Type"); contentType != "application/json" {
		t.Errorf("answered as %q: %q; want JSON in the error's shape", contentType, answer.Body.String())
	}
	var body struct {
		Error struct {
			Code    Code            `json:"code"`
			Message string          `json:"message"`
			Detail  json.RawMessage `json:"detail"`
		} `json:"error"`
	}
	decoder := json.NewDecoder(bytes.NewReader(answer.Body.Bytes()))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&body); err != nil {
		t.Fatalf("%q is not the error's shape: %v", answer.Body.String(), err)
	}
	if body.Error.Code != code || body.Error.Message == "" {
		t.Errorf("the error is %q %q; want code %s and a message", body.Error.Code, body.Error.Message, code)
	}
}

// ask is the answer handler gives a request of method for path, naming host.
func ask(t *testing.T, handler http.Handler, method, path, host string) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequestWithContext(t.Context(), method, path, http.NoBody)
	if host != "" {
		request.Host = host
	}
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

// A path under the API's prefix that no route serves, or a method its route does not take, is
// answered notFound in the one shape, as huma answers its own 404 and 405, not the web client's plain
// text it fell through to (D675 §8).
func TestErrorShape_AnUnknownPathOrMethodUnderThePrefixIsNotFound(t *testing.T) {
	t.Parallel()
	server := NewServer(slog.New(slog.DiscardHandler))
	for _, each := range []struct{ method, path string }{
		{http.MethodGet, Prefix + "/no-such-route"},
		{http.MethodGet, Prefix},
		{http.MethodGet, Prefix + "/"},
		{http.MethodDelete, Prefix + "/health"},
		{http.MethodPost, socketPath},
	} {
		t.Run(each.method+" "+each.path, func(t *testing.T) {
			t.Parallel()
			wantErrorShape(t, ask(t, server.Handler(), each.method, each.path, ""), http.StatusNotFound, CodeNotFound)
		})
	}
}

// The plain listener's refusal of a host it does not answer to is in the one shape under the API's
// prefix, naming the Host header as where the problem is; the web client's own files keep plain text
// (D675 §8).
func TestErrorShape_TheLANHostRefusalUnderThePrefixIsInvalidRequest(t *testing.T) {
	t.Parallel()
	server := NewServer(slog.New(slog.DiscardHandler))
	handler := server.LANHandler(nil)
	refused := ask(t, handler, http.MethodGet, Prefix+"/health", "rebind.attacker.example")
	wantErrorShape(t, refused, http.StatusMisdirectedRequest, CodeInvalidRequest)
	if !strings.Contains(refused.Body.String(), `"location":"header.Host"`) {
		t.Errorf("the refusal %q names no Host header", refused.Body.String())
	}
	page := ask(t, handler, http.MethodGet, "/", "rebind.attacker.example")
	if page.Code != http.StatusMisdirectedRequest || strings.HasPrefix(page.Body.String(), "{") {
		t.Errorf("a page's refusal answered %d %q; want 421 in plain text", page.Code, page.Body.String())
	}
}

// The socket asked for before the server is ready is answered migrating, as every operation asked
// then is, in the one shape (D675 §8).
func TestErrorShape_TheSocketBeforeTheServerIsReadyIsMigrating(t *testing.T) {
	t.Parallel()
	server := NewServer(slog.New(slog.DiscardHandler))
	wantErrorShape(t, ask(t, server.Handler(), http.MethodGet, socketPath, ""),
		http.StatusServiceUnavailable, CodeMigrating)
}

// A request for scans refused as a route that does not exist is answered as one in the one shape
// (D619 §2, D675 §8).
func TestErrorShape_TheScanPathsRefusalIsNotFound(t *testing.T) {
	t.Parallel()
	server, _, _ := scanStage(t)
	wantErrorShape(t, askScans(t, server, scanPathsPath, scanFromAway, scanPlainBody, nil),
		http.StatusNotFound, CodeNotFound)
}

// unwritableDetail is a detail whose encoding fails, as no real one's does.
type unwritableDetail struct{}

func (unwritableDetail) problemCode() Code { return CodeInternal }

func (unwritableDetail) MarshalJSON() ([]byte, error) { return nil, errors.New("unwritable") }

// An error whose own body cannot be encoded still leaves in the one shape, as internal, never as
// plain text (D675 §8).
func TestErrorShape_AnErrorThatCannotBeEncodedIsStillInTheShape(t *testing.T) {
	t.Parallel()
	recorder := httptest.NewRecorder()
	writeErrorAnswer(recorder, newDetailedError(http.StatusConflict, "unwritable", unwritableDetail{}))
	wantErrorShape(t, recorder, http.StatusInternalServerError, CodeInternal)
}
