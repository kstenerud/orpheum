// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
)

// A guest of a Watch Together session finds subtitles for the group's film by their membership,
// whatever their own person reaches, as they read its Up next (D754 §6); one signed in fetches one,
// kept as theirs, and a guest by link, who is no person to keep it as, is refused the fetch alone.
func TestSubtitleCandidates_AGuestOfTheSessionFindsThemForTheGroupsFilm(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.identifyFilm(t)
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	partner := harness.signIn(t, "partner", "partner-password")
	harness.giveRoleLibraries(t, admin, "user") // the partner reaches no library of their own
	opened := harness.openTogether(t, admin)
	made := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/links", opened.Body.SessionID), admin,
		map[string]string{"hostNote": "my partner"})
	var link api.TogetherLinkOutput
	if err := json.Unmarshal([]byte(made.body), &link.Body); err != nil {
		t.Fatal(err)
	}
	joined := harness.do(t, http.MethodPost, "/together/join", partner,
		map[string]any{"secret": link.Body.Secret, "name": "Pat"})
	var signedIn api.JoinTogetherOutput
	if err := json.Unmarshal([]byte(joined.body), &signedIn.Body); err != nil || joined.status != http.StatusOK {
		t.Fatalf("POST /together/join, signed in = %d %s", joined.status, joined.body)
	}
	byLink := harness.joinByLink(t, admin, opened.Body.SessionID, "a neighbour", "Sam").Body.MembershipCredential
	host := harness.dialTogether(t, opened.Body.MembershipCredential)
	host.awaitWelcome()
	viewer := harness.dialTogether(t, byLink)
	viewer.awaitWelcome()
	putOn(host, viewer, 2)

	const candidates = "/files/2/subtitle-candidates?language=de"
	wantError(t, harness.do(t, http.MethodGet, candidates, partner, nil), http.StatusNotFound, api.CodeNotFound)
	for name, credential := range map[string]string{
		"signed in": signedIn.Body.MembershipCredential, "by link": byLink,
	} {
		if offered := offeredCandidates(t, harness.do(t, http.MethodGet, candidates, credential, nil)); len(
			offered.Candidates) != 2 {
			t.Errorf("a guest %s was offered %+v for the group's film, want both candidates", name, offered)
		}
	}
	wantError(t, harness.do(t, http.MethodGet, "/files/1/subtitle-candidates?language=de", byLink, nil),
		http.StatusUnauthorized, api.CodeAuthRequired)
	wantError(t, harness.do(t, http.MethodPost, "/files/2/subtitles", byLink,
		map[string]any{"providerFileId": 7, "language": "de"}), http.StatusForbidden, api.CodeForbidden)
	fetchGerman(t, harness, signedIn.Body.MembershipCredential)
}
