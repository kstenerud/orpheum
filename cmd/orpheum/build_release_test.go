// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build !dev

package main

import (
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"testing"
)

// A release build sees nothing of its environment but TZ, the machine's time zone, which is only
// the server's default (D204, D246 §7). Not parallel: it sets TZ.
func TestEnvironmentLookup_SeesOnlyTZInARelease(t *testing.T) {
	// PATH is set for every process that can run this test; a release build must still not see it.
	for _, name := range []string{"PATH", "HOME", "ORPHEUM_DEV_TMDB_KEY"} {
		if value, found := environmentLookup()(name); found || value != "" {
			t.Errorf("environmentLookup()(%q) = %q, %v; a release build reads no environment but TZ (D204)",
				name, value, found)
		}
	}
	t.Setenv(timeZoneVariable, "Europe/Berlin")
	if value, found := environmentLookup()(timeZoneVariable); !found || value != "Europe/Berlin" {
		t.Errorf("environmentLookup()(TZ) = %q, %v; want the machine's zone, the default's (D246 §7)", value, found)
	}
}

// A release's WebRTC server checks no address of the core's own networks for a discovery's offers:
// the development build's allowance is not in it.
func TestRelaxForDevelopment_ChangesNothingInARelease(t *testing.T) {
	t.Parallel()
	rtc := newWebRTC(t.Context(), http.NotFoundHandler(), WebRTCConfig{MaxConnections: 64},
		slog.New(slog.DiscardHandler))
	if rtc.AcceptsAnyRelayedAddress() {
		t.Error("a release build lets a discovery's offers check the core's own networks")
	}
}

// A release serves the web client built into it whatever its environment names: only a development
// build serves another (D586 §2). Not parallel: it sets the environment.
func TestWebClientFiles_ServeOnlyTheBuiltInClientInARelease(t *testing.T) {
	elsewhere := t.TempDir()
	if err := os.WriteFile(filepath.Join(elsewhere, "index.html"), []byte("<p>elsewhere</p>"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv(webClientVariable, elsewhere)
	files, hasClient := webClientFiles()
	if !hasClient {
		return // a test binary has no client built in, and serves none from elsewhere either
	}
	if index, err := fs.ReadFile(files, "index.html"); err == nil && string(index) == "<p>elsewhere</p>" {
		t.Errorf("a release serves the client %s names", webClientVariable)
	}
}
