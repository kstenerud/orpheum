// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/problemreport"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// problemReportWords are the reporting person's words in the API's tests.
const problemReportWords = "it stalls at the start"

// problemReportDeviceNow is the reporting device's clock in the API's tests.
var problemReportDeviceNow = time.Date(2026, 11, 19, 12, 0, 1, 500_000_000, time.UTC)

// signInPartner makes a person who is not an admin, "partner", and signs them in.
func signInPartner(t *testing.T, harness testHarness) string {
	t.Helper()
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	return harness.signIn(t, "partner", "partner-password")
}

// makeProblemReport is a report by token of problemReportWords, its id.
func makeProblemReport(t *testing.T, harness testHarness, token string) int64 {
	t.Helper()
	report := map[string]any{
		"words": problemReportWords, "page": "/watch/12",
		"device":      []map[string]any{{"name": "Screen", "value": "1920×1080"}},
		"playback":    map[string]any{"itemId": 12, "positionMs": 90000, "state": "stalled", "quality": "1080p"},
		"deviceNowMs": problemReportDeviceNow.UnixMilli(),
	}
	header := http.Header{"User-Agent": {"Firefox/158.0"}}
	got := harness.doWithHeader(t, http.MethodPost, "/problem-reports", token, header, report)
	var made struct {
		ID int64 `json:"id"`
	}
	if err := json.Unmarshal([]byte(got.body), &made); err != nil || got.status != http.StatusCreated || made.ID == 0 {
		t.Fatalf("POST /problem-reports = %d %s; want the report made", got.status, got.body)
	}
	return made.ID
}

// A person signed in reports a problem; the admin alone lists it and downloads it, in the form they
// name each time, the shareable one without the person's name (D524 §2, §4).
func TestProblemReports_APersonReportsAndTheAdminAloneListsAndDownloadsIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	person := signInPartner(t, harness)
	reportID := makeProblemReport(t, harness, person)
	path := "/problem-reports/" + strconv.FormatInt(reportID, 10)

	got := harness.do(t, http.MethodGet, "/problem-reports?limit=10", admin, nil)
	var listed api.ProblemReportsOutput
	if err := json.Unmarshal([]byte(got.body), &listed.Body); err != nil || got.status != http.StatusOK ||
		len(listed.Body.Reports) != 1 || listed.Body.Reports[0].UserName != "partner" ||
		listed.Body.Reports[0].Words != problemReportWords {
		t.Errorf("GET /problem-reports = %d %s; want partner's report", got.status, got.body)
	}
	for _, refused := range []string{"/problem-reports?limit=10", path + "?form=full"} {
		if got := harness.do(t, http.MethodGet, refused, person, nil); got.status != http.StatusForbidden {
			t.Errorf("GET %s by a person who is not an admin = %d, want 403", refused, got.status)
		}
	}
	if got := harness.do(t, http.MethodGet, path, admin, nil); got.status != http.StatusUnprocessableEntity {
		t.Errorf("GET %s naming no form = %d %s, want 422: there is no default", path, got.status, got.body)
	}
	full := downloadProblemReport(t, harness, admin, path, problemreport.FormFull)
	for _, want := range []string{
		"partner", problemReportWords, "1920×1080", "Firefox/158.0", "stalled", "1080p",
		"- The device's clock: 2026-11-19T12:00:01.500Z as it sent the report",
	} {
		if !strings.Contains(full, want) {
			t.Errorf("the full report does not say %q:\n%s", want, full)
		}
	}
	if shareable := downloadProblemReport(t, harness, admin, path, problemreport.FormShareable); strings.Contains(
		shareable, "partner") || !strings.Contains(shareable, problemReportWords) {
		t.Errorf("the shareable report names its person, or lost their words:\n%s", shareable)
	}
}

// The line saying a report was made names the device it was made from, so the report joins that
// device's other lines (the logging audit of 2026-12-01).
func TestProblemReports_TheLogSaysWhichDeviceAReportWasMadeFrom(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	harness.createAdminAndSignIn(t)
	makeProblemReport(t, harness, signInPartner(t, harness))
	harness.logs.AwaitEvent(t, "problemReportMade", `"deviceId":`)
	made := testutil.LinesWith(harness.logs.String(), "problemReportMade")
	if len(made) != 1 || strings.Contains(made[0], `"deviceId":0`) {
		t.Errorf("the report's line names no device; want its person's device:\n%s", strings.Join(made, "\n"))
	}
}

// downloadProblemReport is the report at path in form, whole.
func downloadProblemReport(t *testing.T, harness testHarness, token, path string, form problemreport.Form) string {
	t.Helper()
	got := harness.do(t, http.MethodGet, path+"?form="+string(form), token, nil)
	var downloaded api.DownloadProblemReportOutput
	if err := json.Unmarshal([]byte(got.body), &downloaded.Body); err != nil || got.status != http.StatusOK ||
		downloaded.Body.Summary == "" {
		t.Fatalf("GET %s?form=%s = %d %s; want the report and its summary", path, form, got.status, got.body)
	}
	return downloaded.Body.Whole
}

// Only a person signed in reports, and only so many an hour; the admin deletes a report, which is
// then gone (D524 §2, §4).
func TestProblemReports_ARefusedReportAndADeletedOne(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	report := map[string]any{"words": problemReportWords, "page": "/", "device": []map[string]any{}}
	if got := harness.do(t, http.MethodPost, "/problem-reports", "", report); got.status != http.StatusUnauthorized {
		t.Errorf("a report from a page signed in to nothing = %d, want 401", got.status)
	}
	reportID := makeProblemReport(t, harness, admin)
	for range problemreport.PerPersonPerHour - 1 {
		makeProblemReport(t, harness, admin)
	}
	got := harness.do(t, http.MethodPost, "/problem-reports", admin, report)
	if got.status != http.StatusTooManyRequests {
		t.Errorf("a report past the hour's = %d %s, want 429", got.status, got.body)
	}
	path := "/problem-reports/" + strconv.FormatInt(reportID, 10)
	if got := harness.do(t, http.MethodDelete, path, admin, nil); got.status != http.StatusNoContent {
		t.Errorf("DELETE %s = %d %s, want 204", path, got.status, got.body)
	}
	if got := harness.do(t, http.MethodDelete, path, admin, nil); got.status != http.StatusNotFound {
		t.Errorf("DELETE %s again = %d, want 404", path, got.status)
	}
	if got := harness.do(t, http.MethodGet, path+"?form=full", admin, nil); got.status != http.StatusNotFound {
		t.Errorf("GET %s once deleted = %d, want 404", path, got.status)
	}
}

// A report carries the page's own recent failures, each with its code, what failed and when, to the
// admin's download; a text with a line end or a terminal escape is refused, as is a list past the
// page's twenty (D590 §2, §3).
func TestProblemReports_AReportCarriesThePagesOwnFailuresAndRefusesAnyNotOneLine(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	person := signInPartner(t, harness)
	report := func(failures []map[string]any) map[string]any {
		return map[string]any{
			"words": problemReportWords, "page": "/watch/12", "device": []any{}, "clientFailures": failures,
		}
	}
	failure := map[string]any{
		"message": "TypeError: x is undefined", "code": "decode", "whatFailed": "the decoder",
		"failedAtMs": 1_700_000_000_000,
	}
	for name, refused := range map[string][]map[string]any{
		"a line end":                {{"message": "one\ntwo", "failedAtMs": 1}},
		"a terminal escape":         {{"message": "red\u001b[31m", "failedAtMs": 1}},
		"a line end in what failed": {{"message": "one", "whatFailed": "a\r\nb", "failedAtMs": 1}},
		"a code not a word":         {{"message": "one", "code": "not a code", "failedAtMs": 1}},
		"too many":                  slices.Repeat([]map[string]any{failure}, 21),
	} {
		if got := harness.do(t, http.MethodPost, "/problem-reports", person, report(refused)); got.status !=
			http.StatusUnprocessableEntity {
			t.Errorf("a report with %s = %d %s; want 422", name, got.status, got.body)
		}
	}
	got := harness.do(t, http.MethodPost, "/problem-reports", person, report([]map[string]any{failure}))
	var made struct {
		ID int64 `json:"id"`
	}
	if err := json.Unmarshal([]byte(got.body), &made); err != nil || got.status != http.StatusCreated {
		t.Fatalf("POST /problem-reports with the page's failures = %d %s; want it made", got.status, got.body)
	}
	full := downloadProblemReport(t, harness, admin, "/problem-reports/"+strconv.FormatInt(made.ID, 10),
		problemreport.FormFull)
	want := "    2023-11-14T22:13:20.000Z decode TypeError: x is undefined (what failed: the decoder)"
	if !strings.Contains(full, "## The page's own failures") || !strings.Contains(full, want) {
		t.Errorf("the full report does not list the page's failure as %q:\n%s", want, full)
	}
}

// A report made from the player carries its recent history and the route its chunks came by, and the
// API refuses a switch's why that is not one line, a route it does not know, or more moments than a
// report holds (D761 §2, §6).
func TestProblemReports_AReportCarriesThePlayersHistoryAndRouteAndRefusesAWhyNotOneLine(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	person := signInPartner(t, harness)
	report := func(route string, history []map[string]any) map[string]any {
		return map[string]any{
			"words": problemReportWords, "page": "/watch/12", "device": []any{},
			"playback": map[string]any{
				"itemId": 12, "positionMs": 90000, "state": "stalled", "route": route, "history": history,
			},
		}
	}
	moment := map[string]any{
		"agoMs": 9_000, "aheadMs": 1_000, "kind": "switch", "rung": 0, "linkKbps": 640,
		"why": "the link fell",
	}
	twoLines := map[string]any{"agoMs": 1, "aheadMs": 0, "kind": "switch", "why": "one\ntwo"}
	tooMany := slices.Repeat([]map[string]any{moment}, problemreport.MaxPlayerHistory+1)
	for name, refused := range map[string]map[string]any{
		"a why with a line end":  report("lan", []map[string]any{twoLines}),
		"a route it cannot tell": report("pigeon", []map[string]any{moment}),
		"too many moments":       report("lan", tooMany),
	} {
		if got := harness.do(t, http.MethodPost, "/problem-reports", person, refused); got.status !=
			http.StatusUnprocessableEntity {
			t.Errorf("a report with %s = %d %s; want 422", name, got.status, got.body)
		}
	}
	got := harness.do(t, http.MethodPost, "/problem-reports", person,
		report("householdRelay", []map[string]any{moment}))
	var made struct {
		ID int64 `json:"id"`
	}
	if err := json.Unmarshal([]byte(got.body), &made); err != nil || got.status != http.StatusCreated {
		t.Fatalf("POST /problem-reports with the player's history = %d %s; want it made", got.status, got.body)
	}
	full := downloadProblemReport(t, harness, admin, "/problem-reports/"+strconv.FormatInt(made.ID, 10),
		problemreport.FormFull)
	for _, want := range []string{
		"| Route | through the household's relay |",
		"    -9.0 s, 1.0 s ahead: switched to rung 0, the link 640 kb/s: the link fell",
	} {
		if !strings.Contains(full, want) {
			t.Errorf("the full report does not say %q:\n%s", want, full)
		}
	}
}
