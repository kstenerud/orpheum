// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
)

// A server halted for a restore answers every request, a signed-in one and a page's alike, with the
// words that it waits to be started again; only /health answers as before, telling the restore
// (web-restore.md §4.4).
func TestHaltForRestore_AnswersOnlyHealthAndEverythingElseWithTheWords(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	token := harness.createAdminAndSignIn(t)
	harness.server.SetRestoreStatus(func() (string, string, error) { return "order-1", "waitingForAStart", nil })
	if before := harness.do(t, http.MethodGet, "/me", token, nil); before.status != http.StatusOK {
		t.Fatalf("GET /me before the halt = %d %s", before.status, before.body)
	}

	harness.server.HaltForRestore()

	wantError(t, harness.do(t, http.MethodGet, "/me", token, nil), http.StatusServiceUnavailable,
		api.CodeWaitingForAStart)
	wantError(t, harness.do(t, http.MethodPost, "/session", "", map[string]any{"name": "a", "password": "b"}),
		http.StatusServiceUnavailable, api.CodeWaitingForAStart)
	said := harness.do(t, http.MethodGet, "/me", token, nil)
	if !strings.Contains(said.body, api.WaitingForAStartWords) {
		t.Errorf("a halted server's answer = %s; want it to say %q", said.body, api.WaitingForAStartWords)
	}
	health := harness.do(t, http.MethodGet, "/health", "", nil)
	if health.status != http.StatusOK ||
		!strings.Contains(health.body, `"restore":{"restoreId":"order-1","status":"waitingForAStart"}`) {
		t.Errorf("health on a halted server = %d %s; want it to answer and tell the restore",
			health.status, health.body)
	}
	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, harness.httpServer.URL+"/libraries",
		http.NoBody)
	if err != nil {
		t.Fatal(err)
	}
	page, err := harness.httpServer.Client().Do(request)
	if err != nil {
		t.Fatal(err)
	}
	text, err := io.ReadAll(page.Body)
	if closeErr := page.Body.Close(); err != nil || closeErr != nil {
		t.Fatal(err, closeErr)
	}
	if page.StatusCode != http.StatusServiceUnavailable || !strings.Contains(string(text), api.WaitingForAStartWords) ||
		!strings.HasPrefix(page.Header.Get("Content-Type"), "text/html") {
		t.Errorf("a page of a halted server = %d %q %s; want a page saying %q", page.StatusCode,
			page.Header.Get("Content-Type"), text, api.WaitingForAStartWords)
	}
}
