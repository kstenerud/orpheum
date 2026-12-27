// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
)

// A guest signed in browses no library from joining until the session ends for them, and its host
// browses on: the guest's reads of the library are refused, an item's, a season's and a folder's
// among them, who they are lists no browse right, their shell no library, and their page's start no
// screen; the host ending the session gives them all back (D871 §12).
func TestRights_AGuestSignedInBrowsesNoLibraryUntilTheSessionEndsForThem(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	harness.server.ServeCompat("v1.2.3", nil)
	host := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	guest := harness.signInPartner(t)
	opened := harness.openTogether(t, host)
	harness.joinByLinkAs(t, host, guest, opened.Body.SessionID)
	reads := []string{"/items", "/home", "/libraries", "/genres?kind=film&limit=10", "/search?query=film&limit=10"}
	for _, path := range reads {
		wantError(t, harness.do(t, http.MethodGet, path, guest, nil), http.StatusForbidden, api.CodeBrowsingMasked)
		if read := harness.do(t, http.MethodGet, path, host, nil); read.status != http.StatusOK {
			t.Errorf("the host's GET %s = %d %s; want it read", path, read.status, read.body)
		}
	}
	// Refused before what they name is looked up: none need exist.
	named := []string{
		"/items/1", "/items/1/groups/1?limit=10", "/items/1/not-in-order?limit=10", "/libraries/1/folders?sort=name",
	}
	for _, path := range named {
		wantError(t, harness.do(t, http.MethodGet, path, guest, nil), http.StatusForbidden, api.CodeBrowsingMasked)
	}
	if _, body := harness.started(t, guest, "/"); firstReadOf(t, body).Screen != nil {
		t.Errorf("the guest's start at / carried a screen, %s; want none", body.FirstRead)
	}
	if rights, libraries := harness.rightsAndLibraries(t, guest); slices.Contains(rights, api.RightBrowse) ||
		!slices.Contains(rights, api.RightSignOut) || len(libraries) != 0 {
		t.Errorf("the guest's rights are %v and shell's libraries %+v; want signOut without browse, and none",
			rights, libraries)
	}
	if rights, _ := harness.rightsAndLibraries(t, host); !slices.Contains(rights, api.RightBrowse) {
		t.Errorf("the host's rights are %v; want browse among them", rights)
	}
	ended := harness.do(t, http.MethodDelete, fmt.Sprintf("/together/%d", opened.Body.SessionID), host, nil)
	if ended.status != http.StatusNoContent {
		t.Fatalf("DELETE /together/%d = %d %s", opened.Body.SessionID, ended.status, ended.body)
	}
	if read := harness.do(t, http.MethodGet, "/items", guest, nil); read.status != http.StatusOK {
		t.Errorf("after the session ended, the guest's GET /items = %d %s; want it read", read.status, read.body)
	}
	if rights, libraries := harness.rightsAndLibraries(t, guest); !slices.Contains(rights, api.RightBrowse) ||
		len(libraries) == 0 {
		t.Errorf("after the session ended, the guest's rights are %v and libraries %+v; want browse, and some",
			rights, libraries)
	}
}

// Administering is a right of an admin's alone (D871 §12): the admin's list has it, the partner's not.
func TestRights_AdministeringIsAnAdminsRight(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	partner := harness.signInPartner(t)
	if rights, _ := harness.rightsAndLibraries(t, admin); !slices.Contains(rights, api.RightAdminister) {
		t.Errorf("the admin's rights are %v; want administer among them", rights)
	}
	if rights, _ := harness.rightsAndLibraries(t, partner); slices.Contains(rights, api.RightAdminister) {
		t.Errorf("the partner's rights are %v; want no administer", rights)
	}
}

// rightsAndLibraries are the rights and the shell's libraries GET /me?shell=true says for token.
func (harness testHarness) rightsAndLibraries(t *testing.T, token string) ([]string, []api.LibraryReachedBody) {
	t.Helper()
	var answer struct {
		Rights []string      `json:"rights"`
		Shell  api.ShellBody `json:"shell"`
	}
	harness.readJSON(t, "/me?shell=true", token, &answer)
	return answer.Rights, answer.Shell.Libraries
}
