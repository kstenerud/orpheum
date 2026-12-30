// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// itemOf is page's first item of kind, or nil.
func itemOf(page *api.AttentionPageBody, kind string) *api.AttentionItemBody {
	if page == nil {
		return nil
	}
	for index := range page.Items {
		if page.Items[index].Kind == kind {
			return &page.Items[index]
		}
	}
	return nil
}

// A connected machine's work stuck on a disk that does not answer is a problem on Diagnostics, counted
// by its runs and dated by the first given up on, and names no path (D837 §8, K15).
func TestNeedsAttention_AMachinesStuckWorkIsDiagnosticsProblemWithoutItsPaths(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media/films")
	harness.nodes.build = harnessServerBuild
	harness.nodes.stuck = []nodeproto.Stuck{
		{Tool: "ffprobe", PID: 42, Paths: []string{"/media/films/A.mkv"}, GaveUpAtMs: 9},
		{Tool: "ffmpeg", PID: 43, Paths: []string{"/media/films/B.mkv"}, GaveUpAtMs: 7},
	}
	harness.nodes.disks = []nodeproto.Disk{{Path: "/media/films", TotalBytes: 4000, AvailableBytes: 3000}}
	stuck := itemOf(attentionPages(t, harness, admin).Diagnostics, "workStuck")
	if stuck == nil || !stuck.IsProblem || stuck.Count != 2 || stuck.ProblemBeganAtMs != 7 ||
		stuck.NodeName != "local" {
		t.Fatalf("Diagnostics' stuck work = %+v; want local's two runs, a problem since 7", stuck)
	}
	if listed := harness.do(t, http.MethodGet, "/needs-attention", admin, nil); strings.Contains(listed.body,
		"/media/films") {
		t.Errorf("GET /needs-attention = %s; want no stuck run's path", listed.body)
	}
}

// A connected machine too slow to convert a film is a notice on Diagnostics: shown, and not counted
// (D457, D831).
func TestNeedsAttention_AMachineTooSlowToConvertIsDiagnosticsNotice(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media/films")
	harness.nodes.build = harnessServerBuild
	harness.nodes.hardware = nodeproto.Hardware{ChosenEncoder: "x264", EncodeSpeedPercent: 40}
	pages := attentionPages(t, harness, admin)
	slow := itemOf(pages.Diagnostics, "tooSlowToConvert")
	if slow == nil || slow.IsProblem || slow.NodeName != "local" {
		t.Fatalf("Diagnostics' slowness = %+v; want local too slow to convert, a notice", slow)
	}
	if got, want := shellAttentionCount(t, harness, admin), countedInAll(pages); got != want {
		t.Errorf("the attention count = %d; want the problems alone, %d", got, want)
	}
}

// Thirty wrong secrets for the server's links within an hour are a problem on Network, someone
// perhaps guessing; twenty-nine are none (D834 §6, the plan's question 6.1).
func TestNeedsAttention_ThirtyWrongLinkSecretsInAnHourAreNetworksProblem(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	guess := func() {
		harness.do(t, http.MethodPost, "/registration/link", "", map[string]string{"secret": "WRONGSECRET"})
		harness.clock.Advance(auth.LinkWait)
	}
	for range 29 {
		guess()
	}
	if wrong := itemOf(attentionPages(t, harness, admin).Network, "wrongLinks"); wrong != nil {
		t.Errorf("after 29 wrong secrets, Network lists %+v; want none", wrong)
	}
	guess()
	wrong := itemOf(attentionPages(t, harness, admin).Network, "wrongLinks")
	if wrong == nil || !wrong.IsProblem || wrong.Count != 30 {
		t.Errorf("after 30 wrong secrets, Network lists %+v; want a problem counting 30", wrong)
	}
}

// A problem report no admin has seen is a notice on Diagnostics, counted until an admin looks; a look
// by one admin ends it for every admin, and a report made after the list was read stays new (D837 §8,
// the plan's question 6.2).
func TestNeedsAttention_ANewProblemReportIsCountedUntilAnAdminSeesIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	person := signInPartner(t, harness)
	first := makeProblemReport(t, harness, person)
	makeProblemReport(t, harness, person)
	pages := attentionPages(t, harness, admin)
	fresh := itemOf(pages.Diagnostics, "problemReportNew")
	if fresh == nil || fresh.IsProblem || fresh.Count != 2 {
		t.Fatalf("Diagnostics' new reports = %+v; want a notice counting 2", fresh)
	}
	if got, want := shellAttentionCount(t, harness, admin), countedInAll(pages); got != want {
		t.Errorf("the attention count = %d; want the problems and the new reports' notice, %d", got, want)
	}
	if got := harness.do(t, http.MethodPut, "/problem-reports/seen", person,
		map[string]int64{"newestId": first}); got.status != http.StatusForbidden {
		t.Errorf("PUT /problem-reports/seen by a person who is not an admin = %d; want 403", got.status)
	}
	if got := harness.do(t, http.MethodPut, "/problem-reports/seen", admin,
		map[string]int64{"newestId": first}); got.status != http.StatusNoContent {
		t.Fatalf("PUT /problem-reports/seen = %d %s; want 204", got.status, got.body)
	}
	fresh = itemOf(attentionPages(t, harness, admin).Diagnostics, "problemReportNew")
	if fresh == nil || fresh.Count != 1 {
		t.Errorf("after the first is seen, the new reports = %+v; want the later one alone", fresh)
	}
	listed := harness.do(t, http.MethodGet, "/problem-reports?limit=10", admin, nil)
	if !strings.Contains(listed.body, `"isSeen":true`) || !strings.Contains(listed.body, `"isSeen":false`) {
		t.Errorf("GET /problem-reports = %s; want the first seen and the later one new", listed.body)
	}
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "second", Password: "second-password", Role: auth.RoleAdmin}); err != nil {
		t.Fatal(err)
	}
	other := harness.signIn(t, "second", "second-password")
	if got := harness.do(t, http.MethodPut, "/problem-reports/seen", other,
		map[string]int64{"newestId": first + 1}); got.status != http.StatusNoContent {
		t.Fatalf("PUT /problem-reports/seen = %d %s; want 204", got.status, got.body)
	}
	if fresh = itemOf(attentionPages(t, harness, admin).Diagnostics, "problemReportNew"); fresh != nil {
		t.Errorf("after another admin saw both, the first admin's new reports = %+v; want none", fresh)
	}
}
