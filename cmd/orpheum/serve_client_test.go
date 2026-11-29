// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/internal/core/api"
)

// The server serves its built client at "/", and every API answer names the client's script, so a
// page left open across an update reloads itself; a binary built without one names none.
func TestServeClient_ServesTheClientAndNamesItsScriptOnEveryAnswer(t *testing.T) {
	t.Parallel()
	page := `<script type="module" crossorigin src="/assets/index-DCLi77_b.js"></script>`
	client := fstest.MapFS{"index.html": {Data: []byte(page)}}
	for _, built := range []struct {
		hasClient bool
		want      string
	}{{true, "index-DCLi77_b.js"}, {false, ""}} {
		server := api.NewServer(slog.New(slog.DiscardHandler))
		if err := serveClient(server, client, built.hasClient); err != nil {
			t.Fatal(err)
		}
		answer := httptest.NewRecorder()
		server.Handler().ServeHTTP(answer,
			httptest.NewRequestWithContext(t.Context(), http.MethodGet, api.Prefix+"/health", nil))
		if got := answer.Header().Get(api.ClientScriptHeader); got != built.want {
			t.Errorf("built with a client %v, an API answer names %q; want %q", built.hasClient, got, built.want)
		}
		if !built.hasClient {
			continue
		}
		home := httptest.NewRecorder()
		server.Handler().ServeHTTP(home, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil))
		if home.Code != http.StatusOK || !strings.Contains(home.Body.String(), "index-DCLi77_b.js") {
			t.Errorf("/ answered %d %q; want the client's page", home.Code, home.Body.String())
		}
	}
}

// The core states the loader interface its built client speaks, which its build names, so a loader
// of another is refused in words before it runs the client (D586 §6, §9).
func TestBuiltClientSpeaks_IsTheLoaderInterfaceItsBuildNames(t *testing.T) {
	t.Parallel()
	client := fstest.MapFS{"index.html": {Data: []byte(`<meta name="orpheum-loader-major" content="1">`)}}
	if speaks := builtClientSpeaks(client, true); len(speaks) != 1 || speaks["loader"] != compat.RangeOf(1, 1) {
		t.Errorf("a client of loader major 1 speaks %v, want loader 1-1", speaks)
	}
	if speaks := builtClientSpeaks(client, false); speaks != nil {
		t.Errorf("a binary built without its client speaks %v for it, want nothing", speaks)
	}
	unnamed := fstest.MapFS{"index.html": {Data: []byte("<!doctype html>")}}
	if speaks := builtClientSpeaks(unnamed, true); speaks != nil {
		t.Errorf("a client naming no loader major speaks %v, want nothing", speaks)
	}
}
