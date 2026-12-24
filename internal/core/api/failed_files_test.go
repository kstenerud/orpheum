// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/unexpected"
	"github.com/kstenerud/orpheum/internal/store/rowstest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// failFile7 keeps a failure of unknown cause of file 7, at /m/x.mkv, whose words name its path.
func failFile7(t *testing.T, harness *testHarness) {
	t.Helper()
	storetest.ExecRaw(t, harness.databasePath,
		rowstest.Node(rowstest.NodeSpec{ID: 1}),
		rowstest.File(rowstest.FileSpec{ID: 7, NodeID: 1, Path: "/m/x.mkv", PayloadHash: []byte{0x0a}}))
	recordFailureOfFile7(t, harness)
}

func recordFailureOfFile7(t *testing.T, harness *testHarness) {
	t.Helper()
	err := harness.unknownFailures.Record(t.Context(), unexpected.Failure{
		Kind: string(jobs.KindMakeChunks), Subject: jobs.Subject(jobs.Target{FileID: 7}),
		Error: "ffmpeg: /m/x.mkv: Invalid data found", Output: "frame=0",
	})
	if err != nil {
		t.Fatal(err)
	}
}

// failedFilesOf is GET /failed-files as session reads it.
func failedFilesOf(t *testing.T, harness *testHarness, session string) []api.FailedFileBody {
	t.Helper()
	got := harness.do(t, http.MethodGet, "/failed-files", session, nil)
	var body api.FailedFilesBody
	if err := json.Unmarshal([]byte(got.body), &body); err != nil || got.status != http.StatusOK {
		t.Fatalf("GET /failed-files = %d %s", got.status, got.body)
	}
	return body.Files
}

// failedFilesLine is Library setup's line of files that failed in session's GET /needs-attention,
// and the count beside it.
func failedFilesLine(t *testing.T, harness *testHarness, session string) (count int, line *api.AttentionItemBody) {
	t.Helper()
	got := harness.do(t, http.MethodGet, "/needs-attention", session, nil)
	var body api.NeedsAttentionBody
	if err := json.Unmarshal([]byte(got.body), &body); err != nil || got.status != http.StatusOK {
		t.Fatalf("GET /needs-attention = %d %s", got.status, got.body)
	}
	if body.Pages != nil && body.Pages.LibrarySetup != nil {
		for _, item := range body.Pages.LibrarySetup.Items {
			if item.Kind == "failedFiles" {
				line = &item
			}
		}
	}
	return body.FailedFilesUnseenCount, line
}

// checkFile7sRow fails t unless file is file 7's play failing once at atMs, unseen, in its own
// words, with a text to copy that names it by its id and holds no path.
func checkFile7sRow(t *testing.T, file api.FailedFileBody, atMs int64) {
	t.Helper()
	want := api.FailedFileBody{
		FileID: 7, Path: "/m/x.mkv", What: "play", Kind: "make_chunks", Error: file.Error, Version: file.Version,
		FirstFailedAtMs: atMs, LastFailedAtMs: atMs, Count: 1, IsUnseen: true, Report: file.Report,
	}
	if file != want || file.Version == "" || !strings.Contains(file.Error, "/m/x.mkv") {
		t.Errorf("file = %+v, want file 7's play failing once just now, unseen, in its own words", file)
	}
	for _, held := range []string{"File 7: play (make_chunks) failed", "Invalid data found"} {
		if !strings.Contains(file.Report, held) {
			t.Errorf("the text to copy = %q, want %q in it", file.Report, held)
		}
	}
	for _, kept := range []string{"x.mkv", "/m/"} {
		if strings.Contains(file.Report, kept) {
			t.Errorf("the text to copy = %q, want no path: it holds %q", file.Report, kept)
		}
	}
}

// D583 §1 and §4: an admin reads each file that failed with what failed, when, how often and on
// which version, and a text to copy that names the file by its id and holds no path; no one else
// reads the list.
func TestFailedFiles_AnAdminReadsTheListWithATextToCopyThatHoldsNoPathAndNoOneElseDoes(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	failFile7(t, &harness)
	files := failedFilesOf(t, &harness, admin)
	if len(files) != 1 {
		t.Fatalf("files = %+v, want file 7's one row", files)
	}
	checkFile7sRow(t, files[0], harness.clock.Now().UnixMilli())
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	person := harness.signIn(t, "partner", "partner-password")
	for _, call := range []string{http.MethodGet + " /failed-files", http.MethodPut + " /failed-files/last-look"} {
		method, path, _ := strings.Cut(call, " ")
		if got := harness.do(t, method, path, person, nil); got.status != http.StatusForbidden {
			t.Errorf("%s by a person who is not an admin = %d, want 403", call, got.status)
		}
	}
}

// wantNoLine fails t when session's GET /needs-attention counts a file that failed or has its line.
func wantNoLine(t *testing.T, harness *testHarness, session, when string) {
	t.Helper()
	if count, line := failedFilesLine(t, harness, session); count != 0 || line != nil {
		t.Errorf("%s: count %d, line %+v; want none", when, count, line)
	}
}

// D583 §2 and §3: what needs an admin counts the files that failed since that admin last looked, as
// a notice beneath Libraries (D832 §7); looking clears it for that admin alone, until a file fails again.
func TestFailedFiles_WhatNeedsAnAdminCountsThoseFailedSinceTheirOwnLastLook(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "second", Password: "second-password", Role: auth.RoleAdmin}); err != nil {
		t.Fatal(err)
	}
	second := harness.signIn(t, "second", "second-password")
	wantNoLine(t, &harness, admin, "with no file failed")
	failFile7(t, &harness)
	count, line := failedFilesLine(t, &harness, admin)
	if count != 1 || line == nil || line.Count != 1 || line.IsProblem {
		t.Fatalf("after a file failed: count %d, line %+v; want 1, as a notice", count, line)
	}
	harness.clock.Advance(time.Minute)
	if got := harness.do(t, http.MethodPut, "/failed-files/last-look", admin, nil); got.status != http.StatusOK {
		t.Fatalf("PUT /failed-files/last-look = %d %s", got.status, got.body)
	}
	wantNoLine(t, &harness, admin, "after the admin looked")
	if files := failedFilesOf(t, &harness, admin); len(files) != 1 || files[0].IsUnseen {
		t.Errorf("after the admin looked, the list = %+v; want file 7's row still there, seen", files)
	}
	if count, line := failedFilesLine(t, &harness, second); count != 1 || line == nil {
		t.Errorf("the admin who has not looked: count %d, line %+v; want 1", count, line)
	}
	harness.clock.Advance(time.Minute)
	recordFailureOfFile7(t, &harness)
	if count, _ := failedFilesLine(t, &harness, admin); count != 1 {
		t.Errorf("after the file failed again: count %d, want 1", count)
	}
}
