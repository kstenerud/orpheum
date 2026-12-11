// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

// A refused sign-in and a presented session that is not accepted are each said at info, with a
// closed outcome and never what was typed or presented; a request presenting no session, a
// signed-out page's, is not said (the logging audit of 2026-12-01, A3).
func TestRefusals_ARefusedSignInAndARefusedSessionAreSaidWithoutTheirSecrets(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	signedOut := harness.createAdminAndSignIn(t)
	const typedPassword = "a-wrong-password-typed"
	refused := harness.do(t, http.MethodPost, "/session", "", map[string]any{
		"name": "owner", "password": typedPassword, "device": testDevice,
	})
	if refused.status != http.StatusUnauthorized {
		t.Fatalf("a wrong password: %d %s", refused.status, refused.body)
	}
	if answer := harness.do(t, http.MethodDelete, "/session", signedOut, nil); answer.status >= http.StatusBadRequest {
		t.Fatalf("sign out: %d %s", answer.status, answer.body)
	}
	const unknownToken = "not-a-session-the-core-issued"
	for _, token := range []string{"", signedOut, unknownToken} {
		if answer := harness.do(t, http.MethodGet, "/me", token, nil); answer.status != http.StatusUnauthorized {
			t.Fatalf("/me with %q: %d, want 401", token, answer.status)
		}
	}
	logged := harness.logs.String()
	for _, want := range []string{
		`"msg":"a sign-in was refused","component":"api",` +
			`"logEvent":"signInRefused","action":"sign in","outcome":"badCredentials"`,
		`"msg":"a session was not accepted","component":"api","logEvent":"sessionRefused","outcome":"sessionEnded"`,
		`"msg":"a session was not accepted","component":"api","logEvent":"sessionRefused","outcome":"unknownSession"`,
	} {
		if !strings.Contains(logged, want) {
			t.Errorf("the log does not say %s:\n%s", want, logged)
		}
	}
	if count := strings.Count(logged, `"logEvent":"sessionRefused"`); count != 2 {
		t.Errorf("%d refused sessions said; want 2, none for the request that presented none:\n%s", count, logged)
	}
	for _, secret := range []string{typedPassword, signedOut, unknownToken} {
		if strings.Contains(logged, secret) {
			t.Errorf("the log says a secret presented, %q:\n%s", secret, logged)
		}
	}
}

// A Watch Together guest by link presents their membership credential, which is no session: their
// reports and their reads of the film's bytes are not said as a refused session, as each was beside
// their play state on the phase 3b walk (2026-12-08); a credential that is neither still is.
func TestRefusals_AGuestsOwnRequestsAreNoRefusedSession(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	opened := harness.openTogether(t, admin)
	membership := harness.joinByLink(t, admin, opened.Body.SessionID, "my partner", "Anna")
	host := harness.dialTogether(t, opened.Body.MembershipCredential)
	host.awaitWelcome()
	viewer := harness.dialTogether(t, membership.Body.MembershipCredential)
	viewer.awaitWelcome()
	putOn(host, viewer, 1)
	credential := membership.Body.MembershipCredential
	started := harness.viewerPlayback(t, credential)
	var playing decision
	if err := json.Unmarshal([]byte(started.body), &playing); err != nil || started.status != http.StatusOK {
		t.Fatalf("POST /together/playback = %d %s", started.status, started.body)
	}
	if answer := harness.report(t, credential, playing, reportBody(1, 0, 0)); answer.status != http.StatusOK {
		t.Fatalf("the guest's report: %d %s", answer.status, answer.body)
	}
	if status := harness.viewerBytes(t, playing.URL, credential); status != http.StatusOK {
		t.Fatalf("the guest's read of the film's bytes: %d", status)
	}
	if logged := harness.logs.String(); strings.Contains(logged, `"logEvent":"sessionRefused"`) {
		t.Errorf("a guest's own requests were said as a refused session:\n%s", logged)
	}
	if answer := harness.report(t, "not-a-session-the-core-issued", playing, reportBody(2, 0, 0)); answer.status <
		http.StatusBadRequest {
		t.Fatalf("a report by a credential neither a session nor a viewer's: %d %s", answer.status, answer.body)
	}
	refusal := `"logEvent":"sessionRefused","outcome":"unknownSession"`
	if logged := harness.logs.String(); !strings.Contains(logged, refusal) {
		t.Errorf("a credential neither a session nor a viewer's was not said as refused:\n%s", logged)
	}
}

// A guest's player on the discovery's origin, which no cookie reaches, presents their membership
// credential in Authorization for the film's bytes: a viewer's, no session, so its read is not said
// as a refused session (D465 §2), while a read whose credential is neither a session nor a viewer's
// still is.
func TestRefusals_AGuestsReadOfTheBytesByTheirHeaderIsNoRefusedSession(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	opened := harness.openTogether(t, admin)
	membership := harness.joinByLink(t, admin, opened.Body.SessionID, "my partner", "Anna")
	host := harness.dialTogether(t, opened.Body.MembershipCredential)
	host.awaitWelcome()
	viewer := harness.dialTogether(t, membership.Body.MembershipCredential)
	viewer.awaitWelcome()
	putOn(host, viewer, 1)
	credential := membership.Body.MembershipCredential
	started := harness.viewerPlayback(t, credential)
	var playing decision
	if err := json.Unmarshal([]byte(started.body), &playing); err != nil || started.status != http.StatusOK {
		t.Fatalf("POST /together/playback = %d %s", started.status, started.body)
	}
	if status := harness.viewerBytesByHeader(t, playing.URL, credential, ""); status != http.StatusOK {
		t.Fatalf("the guest's read of the film's bytes by their header: %d", status)
	}
	if logged := harness.logs.String(); strings.Contains(logged, `"logEvent":"sessionRefused"`) {
		t.Errorf("a guest's read of the film's bytes was said as a refused session:\n%s", logged)
	}
	if status := harness.viewerBytesByHeader(t, playing.URL, "not-a-session-the-core-issued", ""); status <
		http.StatusBadRequest {
		t.Fatalf("a read of the film's bytes by a credential neither a session nor a viewer's: %d", status)
	}
	refusal := `"logEvent":"sessionRefused","outcome":"unknownSession"`
	if logged := harness.logs.String(); !strings.Contains(logged, refusal) {
		t.Errorf("a credential neither a session nor a viewer's was not said as refused:\n%s", logged)
	}
}
