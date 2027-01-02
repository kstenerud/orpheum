// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/problemreport"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// A running core keeps its problem reports: a report holds the lines the process's log kept before
// it and says why the own relay and discovery gave none, and one past its 60 days goes as the core
// starts, though no one lists it (D524 §3, §4).
func TestServe_AProblemReportHoldsTheCoresRecentLogAndAnOldOneGoes(t *testing.T) {
	t.Parallel()
	config, configPath := testConfig(t)
	seedPersistentDatabase(t, config)
	databasePath := filepath.Join(config.Instance.PersistentDir, "persistent.db")
	storetest.ExecRaw(t, databasePath, `INSERT INTO problem_report (user_id, made_at_ms, version, words, gathered_json)
		VALUES (NULL, 1, 'v0.8.4', 'long ago', '{"components":[]}')`)
	recent := slogx.NewRecent(slogx.ProcessRecentLimits())
	processLogger, err := slogx.NewKeeping(&strings.Builder{}, slogx.FormatJSON, slog.LevelWarn, recent)
	if err != nil {
		t.Fatal(err)
	}
	processLogger.Debug("the process's own line, below the level it writes at")
	captured := newCapturedLog("ready", problemreport.EventExpired)
	listener, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	server := serveWithOn(t, listener, config, captured, "ready", serveAlongside{recent: recent})
	testutil.Receive(t, captured.signals[problemreport.EventExpired], "the old report to go")

	owner := signedInOwner(t, server, configPath)
	made := requestAPI(t, http.MethodPost, server.baseURL+"/problem-reports", owner,
		map[string]any{"words": "it stalls", "page": "/", "device": []any{}})
	var report struct {
		ID int64 `json:"id"`
	}
	if err = json.Unmarshal([]byte(made.body), &report); err != nil || made.status != http.StatusCreated {
		t.Fatalf("POST /problem-reports = %d %s", made.status, made.body)
	}
	path := server.baseURL + "/problem-reports/" + strconv.FormatInt(report.ID, 10) + "?form=full"
	downloaded := requestAPI(t, http.MethodGet, path, owner, nil)
	if downloaded.status != http.StatusOK || !strings.Contains(downloaded.body, "below the level it writes at") {
		t.Errorf("GET %s = %d; want the process's recent line in it:\n%s", path, downloaded.status, downloaded.body)
	}
	// The core hands the keeper its own relay and discovery, so a report says of each why it gave no
	// log, where a keeper handed neither names neither (proposals-2026-12-02 E3d).
	for _, want := range []string{"own relay: absent", "own discovery: absent"} {
		if !strings.Contains(downloaded.body, want) {
			t.Errorf("the report lacks %q: the core's keeper was not handed its own services", want)
		}
	}
	if rows := storetest.QueryRaw(t, databasePath, "SELECT words FROM problem_report"); len(rows) != 1 {
		t.Errorf("the reports kept are %v; want the new one alone", rows)
	}
}

// A running core sends an admin's report to the Connect its [reports] send_to names, not to
// production's: staging's core points at staging's Connect (D920 §4).
func TestServe_AReportIsSentToTheConnectTheConfigNames(t *testing.T) {
	t.Parallel()
	received := make(chan string, 1)
	connect := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		body, err := io.ReadAll(request.Body)
		if err != nil {
			t.Error(err)
		}
		received <- request.URL.Path + " " + string(body)
		writer.WriteHeader(http.StatusCreated)
		if _, err := writer.Write([]byte(`{"id":"r-1"}`)); err != nil {
			t.Error(err)
		}
	}))
	t.Cleanup(connect.Close)
	config, configPath := testConfig(t)
	config.Reports.SendTo = connect.URL
	listener, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	server := startServingOn(t, listener, config, newCapturedLog("ready"), "ready", nil)

	owner := signedInOwner(t, server, configPath)
	made := requestAPI(t, http.MethodPost, server.baseURL+"/problem-reports", owner,
		map[string]any{"words": "it stalls", "page": "/", "device": []any{}})
	var report struct {
		ID int64 `json:"id"`
	}
	if err = json.Unmarshal([]byte(made.body), &report); err != nil || made.status != http.StatusCreated {
		t.Fatalf("POST /problem-reports = %d %s", made.status, made.body)
	}
	path := server.baseURL + "/problem-reports/" + strconv.FormatInt(report.ID, 10)
	shown := requestAPI(t, http.MethodGet, path+"/sent", owner, nil)
	var preview struct {
		Digest  string `json:"digest"`
		SendsTo string `json:"sendsTo"`
	}
	if err = json.Unmarshal([]byte(shown.body), &preview); err != nil || shown.status != http.StatusOK {
		t.Fatalf("GET %s/sent = %d %s", path, shown.status, shown.body)
	}
	if want := connect.URL + "/reports/v1"; preview.SendsTo != want {
		t.Errorf("the preview sends to %q; want the configured %q", preview.SendsTo, want)
	}
	sent := requestAPI(t, http.MethodPost, path+"/send", owner, map[string]any{"digest": preview.Digest})
	if sent.status != http.StatusOK || !strings.Contains(sent.body, `"r-1"`) {
		t.Fatalf("POST %s/send = %d %s; want Connect's id", path, sent.status, sent.body)
	}
	got := testutil.Receive(t, received, "the configured Connect to be sent the report")
	if !strings.Contains(got, "it stalls") || !strings.HasPrefix(got, "/reports/v1 ") {
		t.Errorf("the configured Connect was sent %q; want the report at /reports/v1", got)
	}
}
