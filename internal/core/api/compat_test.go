// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// askedCompat is what a core of release, not yet ready and with no one signed in, answers to the
// question query asks.
func askedCompat(t *testing.T, release, query string) (status int, header http.Header, answer compat.AnswerV1) {
	t.Helper()
	server := api.NewServer(slog.New(slog.DiscardHandler))
	server.ServeCompat(release)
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
	if err = strictjson.Decode(response.Body, &answer); err != nil {
		t.Fatalf("the core's answer is not version 1's: %v", err)
	}
	return response.StatusCode, response.Header, answer
}

func TestCompat_AnsweredWithoutSignIn(t *testing.T) {
	t.Parallel()
	status, header, answer := askedCompat(t, "v1.2.3",
		"compat=1&role=web-client&release=v1.2.3&speaks=api:1-1,together:3-3")
	if status != http.StatusOK || header.Get("Access-Control-Allow-Origin") != "*" ||
		header.Get("Cache-Control") != "no-store" {
		t.Errorf("the question was answered %d with %v, want 200, any origin and no store", status, header)
	}
	want := compat.Speaks{
		"api":            compat.RangeOf(1, 1),
		"discovery-core": compat.RangeOf(discoveryproto.ProtocolMajor, discoveryproto.ProtocolMajor),
		"together":       compat.RangeOf(together.ProtocolVersion, together.ProtocolVersion),
	}
	if answer.Role != compat.RoleCore || answer.Release != "v1.2.3" || answer.Verdict != compat.VerdictOK ||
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
		{"role=native&speaks=together:9-9", compat.VerdictAnswererTooOld, "older than this app"},
		{"role=web-client&speaks=api:1-1", compat.VerdictOK, "works with this server"},
		{"", compat.VerdictUnknown, "could not tell whether it works with this page"},
	} {
		_, _, answer := askedCompat(t, "v0.1.0", test.query)
		if answer.Verdict != test.verdict || !strings.Contains(answer.Words, test.says) || answer.Recover != "" {
			t.Errorf("?%s was answered %q %q %q, want %q saying %q and no link",
				test.query, answer.Verdict, answer.Words, answer.Recover, test.verdict, test.says)
		}
	}
}
