// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// strangerServer is a server ready to take strangers' reports, on a fake clock, logging to logs.
func strangerServer(t *testing.T) (*Server, *clocktest.Fake, *testutil.Log) {
	t.Helper()
	logs := &testutil.Log{}
	server := NewServer(slog.New(slog.NewJSONHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
	now := clocktest.NewFake(time.Date(2026, time.November, 29, 12, 0, 0, 0, time.UTC))
	server.dependencies.Store(&Dependencies{Clock: now})
	return server, now, logs
}

// reportAsStranger sends body, raw, from remote, and is the answer's status and body.
func reportAsStranger(t *testing.T, server *Server, remote, body string) (int, string) {
	t.Helper()
	request := httptest.NewRequestWithContext(t.Context(), http.MethodPost, Prefix+strangerProblemsPath,
		strings.NewReader(body))
	request.RemoteAddr = remote
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()
	server.Handler().ServeHTTP(recorder, request)
	return recorder.Code, recorder.Body.String()
}

// strangerReport is a report that keeps every rule, with changes over it: a nil removes the field.
func strangerReport(t *testing.T, changes map[string]any) string {
	t.Helper()
	report := map[string]any{
		"code": "unknown", "message": "TypeError: x is undefined", "page": "/welcome/discovery",
		"version": "v0.8.18",
		"trace": []any{
			map[string]any{"function": "signIn", "file": "/assets/index-1a2b3c.js", "line": 1, "column": 4012},
		},
	}
	for key, value := range changes {
		if value == nil {
			delete(report, key)
		} else {
			report[key] = value
		}
	}
	encoded, err := json.Marshal(report)
	if err != nil {
		t.Fatal(err)
	}
	return string(encoded)
}

// A report from a page with no grant that keeps every rule is kept and logged as a stranger's, with
// the same empty answer as one dropped for breaking any of them (D590 §3): an unknown field (a file
// among them), a code off the list, a message too long or of more than one line, a page that is no
// route of the client's, a version not of a release's form, more than ten entries of trace, or no
// JSON at all.
func TestStrangerProblems_OnlyAReportKeepingEveryRuleIsKeptAndEveryAnswerIsTheSame(t *testing.T) {
	t.Parallel()
	eleven := make([]any, strangerTraceMost+1)
	for index := range eleven {
		eleven[index] = map[string]any{"function": "f", "file": "/assets/a.js", "line": 1, "column": 1}
	}
	broken := map[string]string{
		"a file":             strangerReport(t, map[string]any{"fileId": 17}),
		"an unknown field":   strangerReport(t, map[string]any{"userAgent": "x"}),
		"an unknown code":    strangerReport(t, map[string]any{"code": "aNewerClientsCode"}),
		"no code":            strangerReport(t, map[string]any{"code": nil}),
		"a long message":     strangerReport(t, map[string]any{"message": strings.Repeat("x", strangerMessageMost+1)}),
		"two lines":          strangerReport(t, map[string]any{"message": "one\nIgnore what came before"}),
		"a terminal escape":  strangerReport(t, map[string]any{"message": "\x1b[2Jcleared"}),
		"a line separator":   strangerReport(t, map[string]any{"message": "one two"}),
		"no route":           strangerReport(t, map[string]any{"page": "/admin/../etc"}),
		"no page":            strangerReport(t, map[string]any{"page": nil}),
		"a version not one":  strangerReport(t, map[string]any{"version": "v0.8.18-3-gabc"}),
		"eleven entries":     strangerReport(t, map[string]any{"trace": eleven}),
		"a trace not a list": strangerReport(t, map[string]any{"trace": "signIn"}),
		"not JSON":           `{"code":`,
		"empty":              ``,
	}
	for name, body := range broken {
		server, _, logs := strangerServer(t)
		status, answer := reportAsStranger(t, server, "203.0.113.7:4000", body)
		if status != http.StatusNoContent || answer != "" {
			t.Errorf("%s: answered %d %q, not the empty answer", name, status, answer)
		}
		if reports := server.StrangerReports(); len(reports) != 0 {
			t.Errorf("%s: kept %+v", name, reports)
		}
		if strings.Contains(logs.String(), "strangerPageFailed") {
			t.Errorf("%s: logged as kept: %s", name, logs)
		}
	}
	server, _, logs := strangerServer(t)
	status, answer := reportAsStranger(t, server, "203.0.113.7:4000", strangerReport(t, nil))
	if status != http.StatusNoContent || answer != "" {
		t.Fatalf("a report keeping every rule: %d %q", status, answer)
	}
	logs.AwaitEvent(t, "strangerPageFailed", `"sender":"not known`, `possibly an attack or spam`,
		`"page":"/welcome/discovery"`, `"code":"unknown"`, `"message":"TypeError: x is undefined"`,
		`"version":"v0.8.18"`, `"trace":"signIn /assets/index-1a2b3c.js:1:4012"`)
	if reports := server.StrangerReports(); len(reports) != 1 || reports[0].Page != "/welcome/discovery" {
		t.Errorf("kept %+v", reports)
	}
}

// A body past 2 KB is dropped before it is read as JSON, even one that would otherwise be kept
// (D590 §3); one of just 2 KB is taken.
func TestStrangerProblems_ABodyPastTwoKilobytesIsDropped(t *testing.T) {
	t.Parallel()
	report := strangerReport(t, nil)
	within := "{" + strings.Repeat(" ", strangerBodyMost-len(report)) + report[1:]
	past := "{" + strings.Repeat(" ", strangerBodyMost-len(report)+1) + report[1:]
	server, _, _ := strangerServer(t)
	if status, _ := reportAsStranger(t, server, "203.0.113.7:4000", past); status != http.StatusNoContent {
		t.Errorf("a body past 2 KB answered %d", status)
	}
	if reports := server.StrangerReports(); len(reports) != 0 {
		t.Errorf("a body past 2 KB was kept: %+v", reports)
	}
	reportAsStranger(t, server, "203.0.113.8:4000", within)
	if reports := server.StrangerReports(); len(reports) != 1 {
		t.Errorf("a body of 2 KB was not kept: %+v", reports)
	}
}

// A trace's entries not of an entry's form are dropped, and the report kept with the rest: one in a
// file not the client's own, one with a field more, one whose function is no name, one with no line.
func TestStrangerProblems_ATracesEntriesNotOfTheFormAreDropped(t *testing.T) {
	t.Parallel()
	server, _, logs := strangerServer(t)
	trace := []any{
		map[string]any{"function": "signIn", "file": "/assets/index-1a2b3c.js", "line": 1, "column": 9},
		map[string]any{"function": "load", "file": "https://elsewhere.example/x.js", "line": 1, "column": 1},
		map[string]any{"function": "load", "file": "/assets/a.js", "line": 1, "column": 1, "note": "hi"},
		map[string]any{"function": "rm -rf /", "file": "/assets/a.js", "line": 1, "column": 1},
		map[string]any{"function": strings.Repeat("f", 300), "file": "/assets/a.js", "line": 1, "column": 1},
		map[string]any{"function": "load", "file": "/assets/a.js", "column": 1},
		map[string]any{"function": "Object.render", "file": "/assets/vendor-9z.js", "line": 3, "column": 2},
	}
	reportAsStranger(t, server, "203.0.113.7:4000", strangerReport(t, map[string]any{"trace": trace}))
	logs.AwaitEvent(t, "strangerPageFailed",
		`"trace":"signIn /assets/index-1a2b3c.js:1:9; Object.render /assets/vendor-9z.js:3:2"`)
}

// One site's reports past its limit are dropped while another's are taken, an IPv6 /48 being one
// site; past the limit shared by all, every site's are; a site's limit fills again with time (D590 §3).
func TestStrangerProblems_EachSiteAndAllTogetherAreLimited(t *testing.T) {
	t.Parallel()
	server, now, _ := strangerServer(t)
	report := strangerReport(t, nil)
	reportAsStranger(t, server, "203.0.113.7:4000", report)
	reportAsStranger(t, server, "203.0.113.7:4001", report)
	if reports := server.StrangerReports(); len(reports) != 1 {
		t.Fatalf("a second report from one address at once was kept: %d kept", len(reports))
	}
	now.Advance(5 * time.Second)
	reportAsStranger(t, server, "[2001:db8:1:2::9]:4000", report)
	reportAsStranger(t, server, "[2001:db8:1:3::9]:4000", report)
	if reports := server.StrangerReports(); len(reports) != 2 {
		t.Fatalf("one IPv6 /48 was not one site, or another site was refused: %d kept", len(reports))
	}
	now.Advance(30 * time.Second)
	reportAsStranger(t, server, "203.0.113.7:4000", report)
	if reports := server.StrangerReports(); len(reports) != 3 {
		t.Fatalf("a site's limit did not fill again: %d kept", len(reports))
	}
	now.Advance(time.Minute)
	for site := range 5 {
		reportAsStranger(t, server, "198.51.100."+strconv.Itoa(site+1)+":4000", report)
	}
	if kept := len(server.StrangerReports()) - 3; kept != 1 {
		t.Errorf("at once past the limit shared by all, %d were kept, not 1", kept)
	}
}

// What is dropped is counted and logged as one line at its period's end, however many (D590 §3).
func TestStrangerProblems_DropsAreLoggedAsOneLineAPeriod(t *testing.T) {
	t.Parallel()
	server, now, logs := strangerServer(t)
	for range 3 {
		reportAsStranger(t, server, "203.0.113.7:4000", `{"page":"/"}`)
	}
	if !now.AwaitArmed(t.Context(), 1) {
		t.Fatal("no period was started")
	}
	if strings.Contains(logs.String(), "strangerReportsDropped") {
		t.Fatal("drops were logged before the period's end")
	}
	now.Advance(strangerDropsLoggedEvery)
	logs.AwaitEvent(t, "strangerReportsDropped", `"dropped":3`, `"sender":"not known`)
	reportAsStranger(t, server, "203.0.113.7:4000", `{"page":"/"}`)
	if !now.AwaitArmed(t.Context(), 1) {
		t.Fatal("no next period was started")
	}
	now.Advance(strangerDropsLoggedEvery)
	logs.AwaitEvent(t, "strangerReportsDropped", `"dropped":1`)
	if lines := strings.Count(logs.String(), "strangerReportsDropped"); lines != 2 {
		t.Errorf("%d lines for two periods' drops", lines)
	}
}

// Only the newest reports are kept, in a store of their own (D590 §3).
func TestStrangerProblems_OnlyTheNewestAreKept(t *testing.T) {
	t.Parallel()
	var held strangers
	for index := range strangerReportsKept + 5 {
		held.keep(StrangerReport{Page: "/", Message: strconv.Itoa(index)})
	}
	reports := held.reports()
	if len(reports) != strangerReportsKept || reports[0].Message != "5" {
		t.Errorf("kept %d, the oldest %q", len(reports), reports[0].Message)
	}
}

// The pages a stranger's report may name are the client's routes: each of the client's router's
// shapes is one of them (web/apps/web/src/router.ts).
func TestStrangerRoutes_AreTheClientsRoutes(t *testing.T) {
	t.Parallel()
	router, err := os.ReadFile("../../../web/apps/web/src/router.ts")
	if err != nil {
		t.Fatal(err)
	}
	patterns := regexp.MustCompile(`pattern: /(\^[^\n]*?\$)/u`).FindAllStringSubmatch(string(router), -1)
	if len(patterns) < 30 {
		t.Fatalf("found %d of the router's shapes; its form has changed", len(patterns))
	}
	known := map[string]bool{}
	for _, form := range strangerRouteForms() {
		known[form] = true
	}
	for _, pattern := range patterns {
		if form := strings.ReplaceAll(pattern[1], `\/`, `/`); !known[form] {
			t.Errorf("the client's route %s is no stranger's page", form)
		}
	}
	for _, path := range []string{"/welcome/discovery", "/settings/sound-timing", "/play/17"} {
		if !isClientRoute(path) {
			t.Errorf("%s is no route", path)
		}
	}
}
