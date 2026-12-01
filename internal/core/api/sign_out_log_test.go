// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// A sign-out, a sign-out everywhere else and a device removed are each said at info, with who did
// it, the device and how many sessions ended, and never a token, so a "it signed me out" can be
// traced to what ended the session (the logging drill of 2026-12-01).
func TestSignOuts_EachIsSaidWithWhoAndHowManySessionsEndedButNoToken(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	removedHere := harness.signIn(t, "owner", "owner-password")
	removedByAdmin := harness.signIn(t, "owner", "owner-password")
	elsewhere := harness.signIn(t, "owner", "owner-password")
	adminDevice := harness.thisDevice(t, admin)
	removedHereDevice := harness.thisDevice(t, removedHere)
	removedByAdminDevice := harness.thisDevice(t, removedByAdmin)
	for _, step := range []struct{ method, path string }{
		{http.MethodDelete, fmt.Sprintf("/me/devices/%d", removedHereDevice)},
		{http.MethodDelete, fmt.Sprintf("/users/1/devices/%d", removedByAdminDevice)},
		{http.MethodPost, "/me/devices/sign-out-elsewhere"},
		{http.MethodDelete, "/session"},
	} {
		if answer := harness.do(t, step.method, step.path, admin, nil); answer.status >= http.StatusBadRequest {
			t.Fatalf("%s %s: %d %s", step.method, step.path, answer.status, answer.body)
		}
	}
	logged := harness.logs.String()
	for _, want := range []string{
		fmt.Sprintf(`"msg":"a device was removed","component":"api","logEvent":"deviceRemoved",`+
			`"byUserId":1,"userId":1,"deviceId":%d,"sessionsEnded":1`, removedHereDevice),
		fmt.Sprintf(`"msg":"a device was removed","component":"api","logEvent":"deviceRemoved",`+
			`"byUserId":1,"userId":1,"deviceId":%d,"sessionsEnded":1`, removedByAdminDevice),
		fmt.Sprintf(`"msg":"a person signed out everywhere else","component":"api","logEvent":"signedOutElsewhere",`+
			`"byUserId":1,"deviceId":%d,"sessionsEnded":1`, adminDevice),
		fmt.Sprintf(`"msg":"a person signed out","component":"api","logEvent":"signedOut",`+
			`"byUserId":1,"deviceId":%d,"sessionsEnded":1`, adminDevice),
	} {
		if !strings.Contains(logged, want) {
			t.Errorf("the log does not say %s:\n%s", want, logged)
		}
	}
	for _, token := range []string{admin, removedHere, removedByAdmin, elsewhere} {
		if strings.Contains(logged, token) {
			t.Errorf("the log says a session's token, %q:\n%s", token, logged)
		}
	}
}
