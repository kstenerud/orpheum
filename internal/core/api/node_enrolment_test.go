// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	corenodes "github.com/kstenerud/orpheum/internal/core/nodes"
)

// MakePairingCode makes the fake's one code for name, as nodes.Service does (D894 §1).
func (nodes *fakeNodes) MakePairingCode(_ context.Context, name string) (string, time.Time, error) {
	nodes.pairingCodesFor = append(nodes.pairingCodesFor, name)
	return "abcd-efgh", time.UnixMilli(1790003600000), nil
}

// RefusedAttempts are the refusals the test set.
func (nodes *fakeNodes) RefusedAttempts() []corenodes.RefusedAttempt { return nodes.refused }

func TestNodeEnrolment_AnAdminMakesANodesPairingCode(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	got := harness.do(t, http.MethodPost, "/nodes/den/pairing-code", admin, nil)
	if got.status != http.StatusOK || !strings.Contains(got.body, `"code":"abcd-efgh","expiresAtMs":1790003600000`) {
		t.Errorf("POST /nodes/den/pairing-code = %d %s; want the code and when it expires", got.status, got.body)
	}
	if made := harness.nodes.pairingCodesFor; len(made) != 1 || made[0] != "den" {
		t.Errorf("codes were made for %v; want den's", made)
	}
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	wantError(t, harness.do(t, http.MethodPost, "/nodes/den/pairing-code",
		harness.signIn(t, "partner", "partner-password"), nil), http.StatusForbidden, api.CodeForbidden)
}

func TestNodeEnrolment_ThisMachineShowsTheRefusedNodeRequests(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.nodes.refused = []corenodes.RefusedAttempt{{
		NodeName: "den", Why: corenodes.RefusedUnknownCode, Path: "/node/v1/hello", Count: 3,
		FirstAt: time.UnixMilli(1790000000000), LastAt: time.UnixMilli(1790000060000),
	}}
	got := harness.do(t, http.MethodGet, "/system", admin, nil)
	if !strings.Contains(got.body, `"refusedNodes":[{"nodeName":"den","why":"unknownCode",`+
		`"path":"/node/v1/hello","count":3,"firstAtMs":1790000000000,"lastAtMs":1790000060000}]`) {
		t.Errorf("GET /system = %d %s; want den's refused hellos", got.status, got.body)
	}
}
