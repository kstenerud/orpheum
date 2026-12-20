// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
)

// D537, D754 §3: an admin alone sets a file's sound offset, and it is every person's: the playback's
// start says it to anyone. A person's own is gone: PUT /files/{id}/preferences refuses one.
func TestFileSoundOffset_AnAdminsIsEveryPersonsAndAPersonKeepsNoneOfTheirOwn(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	partner := signInPartner(t, harness)
	harness.shelveFilms(t)
	expectOffset := func(token string, want int64, why string) {
		t.Helper()
		if got := harness.play(t, token, chrome(2)).FileSoundOffset.SoundOffsetMs; got != want {
			t.Errorf("%s: plays %d, want %d", why, got, want)
		}
	}
	expectStatus := func(got, want int, why string) {
		t.Helper()
		if got != want {
			t.Fatalf("%s: %d, want %d", why, got, want)
		}
	}
	everyones := func(token string, offset int) int {
		return harness.do(t, http.MethodPut, "/files/2/sound-offset", token,
			map[string]int{"soundOffsetMs": offset}).status
	}

	expectOffset(partner, 0, "a file no one set")
	expectStatus(everyones(partner, -1200), http.StatusForbidden, "a person who is not an admin sets it")
	expectStatus(everyones(admin, -1200), http.StatusNoContent, "the admin sets it")
	if status := everyones(admin, 2500); status < 400 || status >= 500 {
		t.Errorf("an offset past two seconds: %d, want refused", status)
	}
	expectOffset(partner, -1200, "the partner")
	expectOffset(admin, -1200, "the admin")
	for _, body := range []map[string]any{{"soundOffsetMs": -900}, {"isSoundOffsetEveryones": true}} {
		if status := harness.do(t, http.MethodPut, "/files/2/preferences", partner, body).status; status < 400 ||
			status >= 500 {
			t.Errorf("a person's own offset %v: %d, want refused", body, status)
		}
	}
	expectOffset(partner, -1200, "the partner, after asking to keep their own")
	expectStatus(everyones(admin, 0), http.StatusNoContent, "the admin puts the file back in step")
	expectOffset(partner, 0, "after 0")
	expectStatus(harness.do(t, http.MethodPut, "/files/3/sound-offset", admin,
		map[string]int{"soundOffsetMs": 300}).status, http.StatusNotFound, "a file that is not played")
}

// D537: a report may say a file needs a sound offset and suggest one; the admin's list says the
// file and the suggestion, which the admin applies with PUT /files/{id}/sound-offset.
func TestProblemReports_AReportSuggestsAFilesSoundOffsetAndTheListSaysIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	person := signInPartner(t, harness)
	harness.shelveFilms(t)
	report := func(fileID int64) int {
		return harness.do(t, http.MethodPost, "/problem-reports", person, map[string]any{
			"words": problemReportWords, "page": "/watch/2", "device": []map[string]any{},
			"soundOffset": map[string]any{"fileId": fileID, "soundOffsetMs": -900},
		}).status
	}
	if status := report(999); status != http.StatusNotFound {
		t.Errorf("a suggestion for a file the person cannot reach: %d, want 404", status)
	}
	if status := report(2); status != http.StatusCreated {
		t.Fatalf("a report suggesting file 2's offset: %d, want 201", status)
	}
	makeProblemReport(t, harness, person)
	got := harness.do(t, http.MethodGet, "/problem-reports", admin, nil)
	var listed api.ProblemReportsOutput
	if err := json.Unmarshal([]byte(got.body), &listed.Body); err != nil || len(listed.Body.Reports) != 2 {
		t.Fatalf("GET /problem-reports = %d %s; want the two reports", got.status, got.body)
	}
	var suggested []api.ProblemReportSoundOffsetBody
	for _, summary := range listed.Body.Reports {
		if summary.SoundOffset != nil {
			suggested = append(suggested, *summary.SoundOffset)
		}
	}
	if len(suggested) != 1 || suggested[0].FileID != 2 || suggested[0].SoundOffsetMs != -900 {
		t.Errorf("the list's suggestions: %+v, want file 2's -900 alone", suggested)
	}
}
