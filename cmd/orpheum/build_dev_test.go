// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build dev

package main

import (
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"testing"
)

// A development build lets a discovery's offers check the machine's own addresses, for its browser
// tests on one machine.
func TestRelaxForDevelopment_LetsADevelopmentBuildCheckItsOwnAddresses(t *testing.T) {
	t.Parallel()
	rtc := newWebRTC(t.Context(), http.NotFoundHandler(), WebRTCConfig{MaxConnections: 64},
		slog.New(slog.DiscardHandler))
	if !rtc.AcceptsAnyRelayedAddress() {
		t.Error("a development build still refuses a discovery's offers its own addresses")
	}
}

// A development build serves the web client the environment names in place of its own, as the
// cross-release browser test serves a released tag's (D586 §2), and none from a directory holding no
// client. Not parallel: it sets the environment.
func TestWebClientFiles_ServeTheClientTheEnvironmentNamesInADevelopmentBuild(t *testing.T) {
	released := t.TempDir()
	if err := os.WriteFile(filepath.Join(released, "index.html"), []byte("<p>released</p>"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv(webClientVariable, released)
	files, hasClient := webClientFiles()
	if !hasClient {
		t.Fatalf("%s names a built client, and the development build serves none", webClientVariable)
	}
	if index, err := fs.ReadFile(files, "index.html"); err != nil || string(index) != "<p>released</p>" {
		t.Errorf("the client served is not the one named: %q, %v", index, err)
	}
	t.Setenv(webClientVariable, t.TempDir())
	if _, hasClient = webClientFiles(); hasClient {
		t.Errorf("%s names a directory with no index.html, and it is served as a client", webClientVariable)
	}
}
