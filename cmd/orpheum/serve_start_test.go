// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build dev

package main

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"testing"
)

// A served core's start carries the page its client serves at "/", for the loader to check against
// the manifest, so a page starts in one request (D723 §1). It needs a client, which only a
// development build takes from the environment. Not parallel: it sets the environment.
func TestServe_TheStartCarriesTheClientsPage(t *testing.T) {
	client := t.TempDir()
	page := "<!doctype html><html><head></head><body><p>the served client</p></body></html>"
	if err := os.WriteFile(filepath.Join(client, "index.html"), []byte(page), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv(webClientVariable, client)
	config, _ := testConfig(t)
	server := startServing(t, config, newCapturedLog("ready"), "ready", nil)
	started := requestAPI(t, http.MethodGet, server.baseURL+"/start?address=/", "", nil)
	if started.status != http.StatusOK {
		t.Fatalf("GET /start = %d %s", started.status, started.body)
	}
	var body struct {
		ClientPage string `json:"clientPage"`
	}
	if err := json.Unmarshal([]byte(started.body), &body); err != nil {
		t.Fatal(err)
	}
	if decoded, err := base64.RawURLEncoding.DecodeString(body.ClientPage); err != nil || string(decoded) != page {
		t.Errorf("the start's page = %q (%v); want the served client's index.html", decoded, err)
	}
	if err := server.stop(); err != nil {
		t.Fatal(err)
	}
}
