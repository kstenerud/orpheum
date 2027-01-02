// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// An admin's report of a work filed wrongly is a Markdown file on the server's disk, drawing its
// files and their sidecars as a tree of their folders in the library, with what each path was read
// as and how it was filed (D919), and the Libraries page reads it back, or says it is too large to
// rather than cut it; nothing leaves the server, and no one else may ask (D306 §3).
func TestFilingReport_IsMarkdownOnTheServersDiskThatTheAdminReadsBack(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	storetest.ExecRaw(t, harness.databasePath,
		"UPDATE place SET path = '/m/Brass Arena/Brass Arena - S01E01 - Pilot.mkv' WHERE id = 2")
	for index, sidecar := range []struct{ kind, path string }{
		{"subtitle", "subs/a.srt"}, {"subtitle", "subs/b.srt"}, {"nfo", "Brass Arena - S01E01 - Pilot.nfo"},
	} {
		id := 900 + index
		storetest.ExecRaw(t, harness.databasePath, fmt.Sprintf(
			"INSERT INTO file (id, size_bytes, sidecar_kind) VALUES (%d, 20, '%s')", id, sidecar.kind))
		storetest.ExecRaw(t, harness.databasePath, fmt.Sprintf(
			"INSERT INTO place (id, file_id, node_id, path, reported_path_raw, read_outcome, attached_to_place, "+
				"first_seen_at_ms, last_seen_at_ms) "+
				"VALUES (%d, %d, 1, '/m/Brass Arena/%s', CAST('%s' AS BLOB), 'read', 2, 1, 1)",
			id, id, sidecar.path, sidecar.path))
	}
	made := harness.do(t, http.MethodPost, "/items/20/filing-report", admin, nil)
	var report api.FilingReportBody
	if err := json.Unmarshal([]byte(made.body), &report); err != nil || made.status != http.StatusCreated {
		t.Fatalf("POST /items/20/filing-report = %d %s", made.status, made.body)
	}
	for _, want := range []string{
		"# Filed wrongly: Brass Arena", "Orpheum test",
		"Legend:\n  - [extracted from the path]\n  - (filed as: how, why → where)\n  - {identification}\n",
		"└── Brass Arena/\n",
		`    ├── Brass Arena - S01E01 - Pilot.mkv  [S01E01]  (listed → S01E01 "Pilot")  {identified}`,
		"    ├── subs/\n    │   └── 2 subtitles: a.srt, b.srt\n",
		"    └── Brass Arena - S01E01 - Pilot.nfo\n",
		"## What it should have been",
	} {
		if !strings.Contains(report.Markdown, want) {
			t.Errorf("the report says:\n%s\nwant %q in it", report.Markdown, want)
		}
	}
	if strings.Contains(report.Markdown, "/m/") {
		t.Errorf("the report names the library's own folder:\n%s", report.Markdown)
	}
	onDisk, err := os.ReadFile(report.Path)
	if err != nil || string(onDisk) != report.Markdown {
		t.Errorf("on the server's disk at %s: %q (%v); want the report", report.Path, onDisk, err)
	}
	listed := harness.do(t, http.MethodGet, "/filing-reports?limit=500", admin, nil)
	if !strings.Contains(listed.body, `"name":"`+report.Name+`"`) {
		t.Errorf("GET /filing-reports = %d %s; want the report listed", listed.status, listed.body)
	}
	read := harness.do(t, http.MethodGet, "/filing-reports/"+report.Name, admin, nil)
	if !strings.Contains(read.body, "Filed wrongly: Brass Arena") {
		t.Errorf("GET /filing-reports/%s = %d %s", report.Name, read.status, read.body)
	}
	wantError(t, harness.do(t, http.MethodGet, "/filing-reports/..%2Fsecret.key", admin, nil),
		http.StatusUnprocessableEntity, api.CodeInvalidRequest)
	if err = os.WriteFile(report.Path, []byte(strings.Repeat("x", instancedir.ReportMostBytes+1)), 0o600); err != nil {
		t.Fatal(err)
	}
	tooLarge := harness.do(t, http.MethodGet, "/filing-reports/"+report.Name, admin, nil)
	wantError(t, tooLarge, http.StatusUnprocessableEntity, api.CodeUnreadable)
	if want := "It's on the core's filesystem at " + report.Path; !strings.Contains(tooLarge.body, want) {
		t.Errorf("a report too large to show says %s; want it to say where the report is: %q", tooLarge.body, want)
	}
	wantError(t, harness.do(t, http.MethodPost, "/items/99/filing-report", admin, nil), http.StatusNotFound,
		api.CodeNotFound)
	if _, err = harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	person := harness.signIn(t, "partner", "partner-password")
	if got := harness.do(t, http.MethodPost, "/items/20/filing-report", person,
		nil); got.status != http.StatusForbidden {
		t.Errorf("a report asked for by a person who is not an admin = %d, want 403", got.status)
	}
}

// An admin deletes a report once dealt with, and it is gone from the disk and the list; a name that
// is not a report's is refused, and no one else may delete (D306 §3, D832 §6).
func TestFilingReport_AnAdminDeletesAReportDealtWith(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	made := harness.do(t, http.MethodPost, "/items/20/filing-report", admin, nil)
	var report api.FilingReportBody
	if err := json.Unmarshal([]byte(made.body), &report); err != nil || made.status != http.StatusCreated {
		t.Fatalf("POST /items/20/filing-report = %d %s", made.status, made.body)
	}
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	person := harness.signIn(t, "partner", "partner-password")
	if got := harness.do(t, http.MethodDelete, "/filing-reports/"+report.Name, person, nil); got.status !=
		http.StatusForbidden {
		t.Errorf("a delete by a person who is not an admin = %d, want 403", got.status)
	}
	if got := harness.do(t, http.MethodDelete, "/filing-reports/"+report.Name, admin, nil); got.status !=
		http.StatusNoContent {
		t.Fatalf("DELETE /filing-reports/%s = %d %s, want 204", report.Name, got.status, got.body)
	}
	if _, err := os.Stat(report.Path); !os.IsNotExist(err) {
		t.Errorf("the report on the disk after the delete: %v; want it gone", err)
	}
	if listed := harness.do(t, http.MethodGet, "/filing-reports", admin, nil); strings.Contains(listed.body,
		report.Name) {
		t.Errorf("GET /filing-reports after the delete = %s; want it unlisted", listed.body)
	}
	wantError(t, harness.do(t, http.MethodDelete, "/filing-reports/"+report.Name, admin, nil),
		http.StatusNotFound, api.CodeNotFound)
	wantError(t, harness.do(t, http.MethodDelete, "/filing-reports/..%2Fsecret.key", admin, nil),
		http.StatusUnprocessableEntity, api.CodeInvalidRequest)
}
