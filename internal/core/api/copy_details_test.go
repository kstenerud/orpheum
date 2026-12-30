// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"runtime"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
)

// Copy details is the shareable report of now, the core's machine and Go version in it and the
// admin's name hidden by the report's own scrubber; it is not kept, so no report is listed after it
// and none is new (D837 §2, answer 6.6). An admin's alone.
func TestCopyDetails_IsTheShareableReportOfNowWithTheMachineAndKeepsNone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	header := http.Header{"User-Agent": {"Firefox/158.0"}}
	got := harness.doWithHeader(t, http.MethodGet, "/diagnostics/details", admin, header, nil)
	var details api.CopyDetailsOutput
	if err := json.Unmarshal([]byte(got.body), &details.Body); err != nil || got.status != http.StatusOK {
		t.Fatalf("GET /diagnostics/details = %d %s", got.status, got.body)
	}
	for _, want := range []string{
		"Orpheum problem report: ", ", shareable</summary>", "## The machine", runtime.Version(),
		"Firefox/158.0", "from the page `/diagnostics`",
	} {
		if !strings.Contains(details.Body.Text, want) {
			t.Errorf("the details do not say %q:\n%s", want, details.Body.Text)
		}
	}
	if strings.Contains(details.Body.Text, "owner") {
		t.Errorf("the details name the admin:\n%s", details.Body.Text)
	}
	listed := harness.do(t, http.MethodGet, "/problem-reports?limit=10", admin, nil)
	var reports api.ProblemReportsOutput
	if err := json.Unmarshal([]byte(listed.body), &reports.Body); err != nil || len(reports.Body.Reports) != 0 {
		t.Errorf("GET /problem-reports after Copy details = %d %s, want none kept", listed.status, listed.body)
	}
	partner := signInPartner(t, harness)
	if refused := harness.do(t, http.MethodGet, "/diagnostics/details", partner, nil); refused.status !=
		http.StatusForbidden {
		t.Errorf("Copy details by a person who is not an admin = %d, want 403", refused.status)
	}
}
