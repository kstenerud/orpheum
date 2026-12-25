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
