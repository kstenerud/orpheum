// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// A server started where nothing starts it again by itself, a bare `orpheum core`, halts once an
// admin asks a restore over the web: /health alone answers, telling the restore waitingForAStart, and
// every other request and page answers the waiting words, until a person starts it again
// (file-picker.md §9.3, web-restore.md §4.4).
func TestServe_ARestoreAskedOverTheWebHaltsAServerNothingStartsAgain(t *testing.T) {
	t.Parallel()
	config, path := testConfig(t)
	if config.Server.InstallRoute != "" {
		t.Fatalf("the test config names the install route %q; want none, which nothing starts again",
			config.Server.InstallRoute)
	}
	captured := newCapturedLog("ready", "haltedForRestore")
	server := startServing(t, config, captured, "ready", nil)
	token := signedInOwner(t, server, path)
	if made := requestAPI(t, http.MethodPost, server.baseURL+"/backups", token,
		map[string]bool{"includesKey": false}); made.status != http.StatusAccepted {
		t.Fatalf("POST /backups = %d %s", made.status, made.body)
	}
	name := awaitBackupMade(t, server, token)
	listed := requestAPI(t, http.MethodGet, server.baseURL+"/backups/places", token, nil)
	var places api.RestorePlacesOutput
	if err := json.Unmarshal([]byte(listed.body), &places.Body); err != nil || len(places.Body.Places) == 0 {
		t.Fatalf("GET /backups/places = %d %s", listed.status, listed.body)
	}
	checked := requestAPI(t, http.MethodPost, server.baseURL+"/backups/restore/check", token,
		map[string]string{"path": places.Body.Places[0].Directory + "/" + name})
	var check api.CheckRestoreOutput
	if err := json.Unmarshal([]byte(checked.body), &check.Body); err != nil || checked.status != http.StatusOK {
		t.Fatalf("POST /backups/restore/check = %d %s", checked.status, checked.body)
	}
	if check.Body.RestartsBySelf {
		t.Error("the check says a server nothing starts again restarts by itself")
	}
	asked := requestAPI(t, http.MethodPost, server.baseURL+"/backups/restore", token,
		map[string]string{"checkId": check.Body.CheckID, "ownPassword": ownerPassword})
	var restore api.AskRestoreOutput
	if err := json.Unmarshal([]byte(asked.body), &restore.Body); err != nil || asked.status != http.StatusAccepted {
		t.Fatalf("POST /backups/restore = %d %s", asked.status, asked.body)
	}
	testutil.Receive(t, captured.signals["haltedForRestore"], "the server to halt for the restore")

	health := requestAPI(t, http.MethodGet, server.baseURL+"/health", "", nil)
	if health.status != http.StatusOK || !strings.Contains(health.body, `"restoreId":"`+restore.Body.RestoreID+`"`) ||
		!strings.Contains(health.body, `"status":"waitingForAStart"`) {
		t.Errorf("GET /health on the halted server = %d %s; want it to tell the restore waitingForAStart",
			health.status, health.body)
	}
	backups := requestAPI(t, http.MethodGet, server.baseURL+"/backups", token, nil)
	if backups.status != http.StatusServiceUnavailable || !strings.Contains(backups.body, `"waitingForAStart"`) ||
		!strings.Contains(backups.body, api.WaitingForAStartWords) {
		t.Errorf("GET /backups on the halted server = %d %s; want 503 waitingForAStart with the words",
			backups.status, backups.body)
	}
	page := requestAPI(t, http.MethodGet, strings.TrimSuffix(server.baseURL, api.Prefix)+"/", "", nil)
	if page.status != http.StatusServiceUnavailable || !strings.Contains(page.body, api.WaitingForAStartWords) {
		t.Errorf("the page on the halted server = %d %s; want 503 with the words", page.status, page.body)
	}
}

// awaitBackupMade waits for the backup the owner asked to be listed, and is its name.
func awaitBackupMade(t *testing.T, server runningServer, token string) string {
	t.Helper()
	for tries := 0; ; tries++ {
		listed := requestAPI(t, http.MethodGet, server.baseURL+"/backups", token, nil)
		var backups api.BackupsOutput
		if err := json.Unmarshal([]byte(listed.body), &backups.Body); err != nil || listed.status != http.StatusOK {
			t.Fatalf("GET /backups = %d %s", listed.status, listed.body)
		}
		if len(backups.Body.Backups) > 0 {
			return backups.Body.Backups[0].Name
		}
		if tries >= int(testutil.ReceiveLimit/(10*time.Millisecond)) {
			t.Fatal("the backup asked was never listed")
		}
		time.Sleep(10 * time.Millisecond)
	}
}
