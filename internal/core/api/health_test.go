// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
)

func TestHealth_AnswersBeforeTheDatabaseIsReady(t *testing.T) {
	t.Parallel()
	server := api.NewServer(slog.New(slog.DiscardHandler))
	served := httptest.NewServer(server.Handler())
	t.Cleanup(served.Close)
	harness := testHarness{server: server, httpServer: served}

	for _, tc := range []struct {
		status     api.Status
		httpStatus int
	}{
		{api.StatusStarting, http.StatusOK},
		{api.StatusMigrating, http.StatusOK},
		{api.StatusDegraded, http.StatusServiceUnavailable},
	} {
		server.SetStatus(tc.status, "step 1 of 1", "a reason")
		got := harness.do(t, http.MethodGet, "/health", "", nil)
		if got.status != tc.httpStatus || !strings.Contains(got.body, `"status":"`+string(tc.status)+`"`) {
			t.Errorf("health while %s = %d %s, want %d", tc.status, got.status, got.body, tc.httpStatus)
		}
	}
	server.SetStatus(api.StatusMigrating, "step 1 of 1")
	wantError(t, harness.do(t, http.MethodGet, "/me", "", nil), http.StatusServiceUnavailable, api.CodeMigrating)
}

func TestHealth_TellsTheLastRestoreAskedForAndNothingElseOfIt(t *testing.T) {
	t.Parallel()
	server := api.NewServer(slog.New(slog.DiscardHandler))
	served := httptest.NewServer(server.Handler())
	t.Cleanup(served.Close)
	harness := testHarness{server: server, httpServer: served}
	server.SetStatus(api.StatusStarting, "")

	if got := harness.do(t, http.MethodGet, "/health", "", nil); strings.Contains(got.body, `"restore"`) {
		t.Errorf("health with no restore's status read = %s; want no restore", got.body)
	}
	for _, tc := range []struct {
		id, status string
		err        error
		want       string
	}{
		{"order-1", "waitingForAStart", nil, `"restore":{"restoreId":"order-1","status":"waitingForAStart"}`},
		{"order-1", "restored", nil, `"restore":{"restoreId":"order-1","status":"restored"}`},
		{"", "", nil, ""},
		{"order-1", "notRestored", errors.New("the order cannot be read"), ""},
	} {
		server.SetRestoreStatus(func() (string, string, error) { return tc.id, tc.status, tc.err })
		got := harness.do(t, http.MethodGet, "/health", "", nil)
		if tc.want == "" && strings.Contains(got.body, `"restore"`) || !strings.Contains(got.body, tc.want) {
			t.Errorf("health with %q %q %v = %s; want %s", tc.id, tc.status, tc.err, got.body, tc.want)
		}
	}
}
