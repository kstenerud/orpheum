// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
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
