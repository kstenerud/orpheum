// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// D893 §2: a request that needs an administrator reads the database, not memory, so an administrator
// demoted by a write from outside the server is refused at their very next such request, an admin
// route's and an activation for someone else alike, with no wait for the server to look again.
func TestRequireAdmin_RefusesAnAdministratorDemotedOutsideTheServerAtOnce(t *testing.T) {
	t.Parallel()
	harness, second, partnerID := demotedOutsideTheServer(t)
	wantError(t, harness.do(t, http.MethodGet, "/users?limit=50", second, nil), http.StatusForbidden, api.CodeForbidden)
	wantActivationForAnotherRefused(t, harness, second, partnerID)
}

// D893 §2: an activation for someone else, the demoted administrator's first request after the write
// from outside, is refused by the database's role. No request before it has read the database, so
// memory's copy still names them an administrator.
func TestEnterPairingCode_RefusesAnAdministratorDemotedOutsideTheServerAtOnce(t *testing.T) {
	t.Parallel()
	harness, second, partnerID := demotedOutsideTheServer(t)
	wantActivationForAnotherRefused(t, harness, second, partnerID)
}

// demotedOutsideTheServer is a server with a second administrator, signed in and seen as one, whom a
// write from outside the server has since made a user, and a partner to activate a device for. It
// returns the harness, the second administrator's session and the partner's id.
func demotedOutsideTheServer(t *testing.T) (testHarness, string, int64) {
	t.Helper()
	harness := newHarness(t)
	harness.createAdminAndSignIn(t)
	secondID, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "second", Password: "second-password", Role: auth.RoleAdmin})
	if err != nil {
		t.Fatal(err)
	}
	partnerID, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser})
	if err != nil {
		t.Fatal(err)
	}
	second := harness.signIn(t, "second", "second-password")
	if listed := harness.do(t, http.MethodGet, "/users?limit=50", second, nil); listed.status != http.StatusOK {
		t.Fatalf("GET /users as the second administrator = %d %s", listed.status, listed.body)
	}
	storetest.ExecRaw(t, harness.databasePath, fmt.Sprintf(
		`UPDATE user SET role_id = (SELECT id FROM role WHERE name = 'user') WHERE id = %d`, secondID))
	return harness, second, partnerID
}

// wantActivationForAnotherRefused checks the session may not enter a device's pairing code for the
// partner, as only an administrator may.
func wantActivationForAnotherRefused(t *testing.T, harness testHarness, session string, partnerID int64) {
	t.Helper()
	asked := harness.do(t, http.MethodPost, "/pairings", "", map[string]any{"platform": "web"})
	var pairing api.PairingOutput
	if err := json.Unmarshal([]byte(asked.body), &pairing.Body); err != nil {
		t.Fatal(err)
	}
	wantError(t, harness.do(t, http.MethodPost, "/pairings/code", session,
		map[string]any{"code": pairing.Body.Code, "deviceName": "TV", "userId": partnerID}),
		http.StatusForbidden, api.CodeForbidden)
}

// D893 §2: an administrator's session ended by a write from outside the server is refused at its very
// next request that needs an administrator.
func TestRequireAdmin_RefusesASessionEndedOutsideTheServerAtOnce(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	if listed := harness.do(t, http.MethodGet, "/users?limit=50", admin, nil); listed.status != http.StatusOK {
		t.Fatalf("GET /users as the administrator = %d %s", listed.status, listed.body)
	}
	storetest.ExecRaw(t, harness.databasePath, `UPDATE "grant" SET revoked_at_ms = 1 WHERE kind = 'session'`)
	listed := harness.do(t, http.MethodGet, "/users?limit=50", admin, nil)
	if listed.status != http.StatusUnauthorized {
		t.Errorf("GET /users with the session ended outside = %d %s, want 401", listed.status, listed.body)
	}
}
