// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/reachability"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// Only an admin checks the server's reachability, and a server with no public name or relay says
// it checked neither; the echo answers a nonce no check made as nothing (D243 §7).
func TestReachability_AnAdminChecksItAndTheEchoAnswersOnlyItsOwnNonce(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	partner := harness.signIn(t, "partner", "partner-password")
	wantError(t, harness.do(t, http.MethodPost, "/system/reachability", partner, nil), http.StatusForbidden,
		api.CodeForbidden)
	checked := harness.do(t, http.MethodPost, "/system/reachability", admin, nil)
	var report api.ReachabilityOutput
	if err := json.Unmarshal([]byte(checked.body), &report.Body); err != nil || checked.status != http.StatusOK {
		t.Fatalf("POST /system/reachability = %d %s", checked.status, checked.body)
	}
	for hop, result := range map[string]api.ReachabilityResult{
		"https": report.Body.HTTPS, "relayUdp": report.Body.RelayUDP, "relayTcp": report.Body.RelayTCP,
	} {
		if result.Outcome != reachability.NotChecked {
			t.Errorf("%s with no name and no relay = %+v; want not checked", hop, result)
		}
	}
	wantError(t, harness.do(t, http.MethodGet, "/reachability/made-up", "", nil), http.StatusNotFound, api.CodeNotFound)
}

// A check's outcome is logged at info when it changed since the last check, whether the server is
// reached from outside and by which way, and at debug when it repeats (the logging drill of
// 2026-12-01, report 7).
func TestReachability_LogsAChangedOutcomeAtInfoAndARepeatAtDebug(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	for range 2 {
		checked := harness.do(t, http.MethodPost, "/system/reachability", admin, nil)
		if checked.status != http.StatusOK {
			t.Fatalf("POST /system/reachability = %d %s", checked.status, checked.body)
		}
	}
	lines := testutil.LinesWith(harness.logs.String(), "reachabilityChecked")
	if len(lines) != 2 {
		t.Fatalf("%d check lines, want 2:\n%s", len(lines), harness.logs.String())
	}
	for index, level := range []string{`"level":"INFO"`, `"level":"DEBUG"`} {
		for _, want := range []string{
			level, `"isReachable":false`, `"reachedBy":[]`, `"https":"notChecked"`, `"relayUdp":"notChecked"`,
			`"relayTcp":"notChecked"`,
		} {
			if !strings.Contains(lines[index], want) {
				t.Errorf("check %d's line has no %s: %s", index+1, want, lines[index])
			}
		}
	}
}
