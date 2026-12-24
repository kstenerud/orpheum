// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// askedCompat is what a core of release, not yet ready and with no one signed in, answers to the
// question query asks.
func askedCompat(t *testing.T, release, query string) (status int, header http.Header, answer compat.Answer) {
	t.Helper()
	return askedCompatOfClient(t, release, nil, query)
}

// askedCompatOfClient is what askedCompat answers, of a core whose built-in client speaks client.
func askedCompatOfClient(
	t *testing.T, release string, client compat.Speaks, query string,
) (status int, header http.Header, answer compat.Answer) {
	t.Helper()
	server := api.NewServer(slog.New(slog.DiscardHandler))
	server.ServeCompat(release, client)
	served := httptest.NewServer(server.Handler())
	t.Cleanup(served.Close)
	target := served.URL + compat.Path + "?" + query
	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, target, http.NoBody)
	if err != nil {
		t.Fatal(err)
	}
	response, err := served.Client().Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }() //nolint:errcheck // read to its end
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	if answer, _, err = compat.ReadAnswer(body); err != nil {
		t.Fatalf("the core's answer %s is no version's: %v", body, err)
	}
	return response.StatusCode, response.Header, answer
}

func TestCompat_AnsweredWithoutSignIn(t *testing.T) {
	t.Parallel()
	status, header, answer := askedCompat(t, "v1.2.3",
		"compat=1&role=web-client&name=orpheum-web&release=v1.2.3&speaks=protocol:11-11,api:1-1,together:11-11")
	if status != http.StatusOK || header.Get("Access-Control-Allow-Origin") != "*" ||
		header.Get("Cache-Control") != "no-store" {
		t.Errorf("the question was answered %d with %v, want 200, any origin and no store", status, header)
	}
	// The protocol's one version under its own name and Watch Together's, which askers of older
	// releases know, and the prefix's major as "api" (D675, amending D586 §6).
	want := compat.Speaks{
		"protocol":       compat.RangeOf(api.OldestProtocolVersion, api.ProtocolVersion),
		"api":            compat.RangeOf(1, 1),
		"discovery-core": compat.RangeOf(discoveryproto.ProtocolMajor, discoveryproto.ProtocolMajor),
		"together":       compat.RangeOf(api.OldestProtocolVersion, api.ProtocolVersion),
	}
	if answer.Role != compat.RoleCore || answer.Name != "orpheum-core" || answer.Release != "v1.2.3" ||
		answer.Verdict != compat.VerdictOK ||
		len(answer.Speaks) != len(want) {
		t.Errorf("the core answered %+v", answer)
	}
	for name, versions := range want {
		if answer.Speaks[name] != versions {
			t.Errorf("the core speaks %v of %s, want %v", answer.Speaks[name], name, versions)
		}
	}
}

func TestCompat_TheCoreSaysWhichSideIsTooOldInWordsNamingItsRelease(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		query   string
		verdict compat.Verdict
		says    string
	}{
		{"role=web-client&speaks=api:0-0", compat.VerdictAskerTooOld, "This page is older than this server"},
		{"role=native&speaks=api:0-0", compat.VerdictAskerTooOld, "Update the app"},
		{
			"role=web-client&speaks=api:2-2", compat.VerdictAnswererTooOld,
			"This server runs v0.1.0, older than this page",
		},
		{"role=native&speaks=together:12-12", compat.VerdictAnswererTooOld, "older than this app"},
		{"role=web-client&speaks=api:1-1", compat.VerdictOK, "works with this server"},
		{"", compat.VerdictUnknown, "could not tell whether it works with this page"},
	} {
		_, _, answer := askedCompat(t, "v0.1.0", test.query)
		isSaid := strings.Contains(answer.VerdictMessage, test.says)
		if answer.Verdict != test.verdict || !isSaid || answer.RecoveryURL != "" {
			t.Errorf("?%s was answered %q %q %q, want %q saying %q and no link",
				test.query, answer.Verdict, answer.VerdictMessage, answer.RecoveryURL, test.verdict, test.says)
		}
	}
}

// v0.8.18's client ran under v0.8.17's loader and drew a black page (the owner's production,
// 2026-11-29): a loader asks of the loader interface the core's client speaks before it runs it.
func TestCompat_TheCoreStatesTheLoaderInterfaceItsClientSpeaks(t *testing.T) {
	t.Parallel()
	client := compat.Speaks{"loader": compat.RangeOf(2, 2)}
	for _, test := range []struct {
		query   string
		verdict compat.Verdict
		says    string
	}{
		{"role=loader&speaks=loader:2-2,api:1-1", compat.VerdictOK, "works with this server"},
		{
			"role=loader&speaks=loader:1-1,api:1-1", compat.VerdictAskerTooOld,
			"The site this server was opened through is older than the server can work with",
		},
		{"role=loader&speaks=loader:3-3", compat.VerdictAnswererTooOld, "This server runs v0.1.0, older"},
	} {
		_, _, answer := askedCompatOfClient(t, "v0.1.0", client, test.query)
		if answer.Speaks["loader"] != compat.RangeOf(2, 2) || answer.Speaks["api"] != compat.RangeOf(1, 1) {
			t.Errorf("the core speaks %v, want its client's loader 2-2 beside its own", answer.Speaks)
		}
		if answer.Verdict != test.verdict || !strings.Contains(answer.VerdictMessage, test.says) {
			t.Errorf("?%s was answered %q %q, want %q saying %q",
				test.query, answer.Verdict, answer.VerdictMessage, test.verdict, test.says)
		}
	}
	_, _, answer := askedCompat(t, "v0.1.0", "role=loader&speaks=loader:1-1")
	if answer.Verdict != compat.VerdictUnknown {
		t.Errorf("a core built without its client judged a loader %q, want unknown", answer.Verdict)
	}
}

func TestCompat_TheCoreLogsTheAskersClaimsCapped(t *testing.T) {
	t.Parallel()
	logs := &testutil.Log{}
	server := api.NewServer(slog.New(slog.NewJSONHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
	server.ServeCompat("v1.2.3", nil)
	served := httptest.NewServer(server.Handler())
	t.Cleanup(served.Close)
	long := strings.Repeat("r", 200)
	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet,
		served.URL+compat.Path+"?compat=1&role=loader&name=orpheum-loader&release="+long, http.NoBody)
	if err != nil {
		t.Fatal(err)
	}
	response, err := served.Client().Do(request)
	if err != nil {
		t.Fatal(err)
	}
	_ = response.Body.Close() //nolint:errcheck // only the log is read
	logged := logs.AwaitEvent(t, "compatAsked", `"role":"loader"`, `"name":"orpheum-loader"`)
	if strings.Contains(logged, long) || !strings.Contains(logged, `"release":"`+strings.Repeat("r", 64)+`"`) {
		t.Errorf("the asker's release was logged uncapped or not at all (D675 §6): %s", logged)
	}
}

func TestCompat_TheCoreCountsAskersByVersionRoleAndRelease(t *testing.T) {
	t.Parallel()
	logs := &testutil.Log{}
	server := api.NewServer(slog.New(slog.NewJSONHandler(logs, &slog.HandlerOptions{Level: slog.LevelInfo})))
	server.ServeCompat("v1.2.3", nil)
	served := httptest.NewServer(server.Handler())
	t.Cleanup(served.Close)
	for range 3 {
		request, err := http.NewRequestWithContext(t.Context(), http.MethodGet,
			served.URL+compat.Path+"?compat=1&role=web-client&release=v0.8.44", http.NoBody)
		if err != nil {
			t.Fatal(err)
		}
		response, err := served.Client().Do(request)
		if err != nil {
			t.Fatal(err)
		}
		_ = response.Body.Close() //nolint:errcheck // only the log is read
	}
	logs.AwaitEvent(t, "compatAskersCounted", `"answerVersion":1`, `"role":"web-client"`,
		`"release":"v0.8.44"`, `"count":2`)
	if counted := logs.CountLines("compatAskersCounted"); counted != 2 {
		t.Errorf("three askers of one kind were logged %d times, want 2, at the first and the second", counted)
	}
}
