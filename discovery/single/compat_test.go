// SPDX-License-Identifier: AGPL-3.0-or-later

package single

import (
	"crypto/rand"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strconv"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/discovery/discoveryproto"
)

// TestCompat_TheDiscoveryAnswersWhatItServesWithNothingPublished: the self-hosted discovery answers
// "are we compatible?" at compat.Path beside its published files, with none published, naming its
// release and the majors of the core's protocol its handler answers, and judging a core that speaks
// a major it does not serve.
func TestCompat_TheDiscoveryAnswersWhatItServesWithNothingPublished(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 11, 29, 9, 0, 0, 0, time.UTC)
	held, err := New(Parts{
		Identity: testIdentity, Zone: testZone, Release: "v0.9.1",
		Store: FileStore{Path: filepath.Join(t.TempDir(), "discovery.json")},
		Now:   func() time.Time { return now }, Random: rand.Reader,
	})
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(held.WellKnownHandler())
	t.Cleanup(server.Close)
	ask := func(speaks string) compat.AnswerV1 {
		t.Helper()
		request, requestErr := http.NewRequestWithContext(t.Context(), http.MethodGet,
			server.URL+compat.Path+"?compat=1&role=core&release=v0.9.0&speaks="+speaks, http.NoBody)
		if requestErr != nil {
			t.Fatal(requestErr)
		}
		response, doErr := server.Client().Do(request)
		if doErr != nil {
			t.Fatal(doErr)
		}
		defer func() { _ = response.Body.Close() }() //nolint:errcheck // read below
		if response.StatusCode != http.StatusOK {
			t.Fatalf("%s: %d, want 200", compat.Path, response.StatusCode)
		}
		var answer compat.AnswerV1
		if decodeErr := json.NewDecoder(response.Body).Decode(&answer); decodeErr != nil {
			t.Fatal(decodeErr)
		}
		return answer
	}
	major := discoveryproto.ProtocolMajor
	served := "discovery-core:" + strconv.Itoa(major) + "-" + strconv.Itoa(major)
	answer := ask(served)
	want := compat.RangeOf(major, major)
	if answer.Role != compat.RoleDiscovery || answer.Release != "v0.9.1" || answer.Speaks["discovery-core"] != want ||
		len(answer.Speaks) != 1 || answer.Verdict != compat.VerdictOK || answer.Words == "" {
		t.Errorf("a core speaking what it serves: %+v; want the discovery's release, discovery-core %v alone, ok, "+
			"and words", answer, want)
	}
	newer := "discovery-core:" + strconv.Itoa(major+1) + "-" + strconv.Itoa(major+1)
	if answer = ask(newer); answer.Verdict != compat.VerdictAnswererTooOld {
		t.Errorf("a core speaking only the next major: %s, want %s", answer.Verdict, compat.VerdictAnswererTooOld)
	}
	// What it names is what its handler serves: the next major is refused there too.
	if discoveryproto.Serves(servedMajors(), strconv.Itoa(major+1)+".0") ||
		!discoveryproto.Serves(servedMajors(), discoveryproto.ProtocolVersion) {
		t.Errorf("servedMajors() %v does not serve this build's protocol alone", servedMajors())
	}
}
