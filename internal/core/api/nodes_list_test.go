// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
)

// Each node is listed with its configured roots, those it opened and then those it could not, its
// system folder marked, and the user it reads them as; a node not connected names none; only an
// admin sees them (D107, file-picker.md §4).
func TestNodes_AnAdminSeesEachNodeAndTheRootsItConfigured(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.nodes.systemFolder, harness.nodes.unopened = "/media/shows", []string{"/mnt/usb"}
	harness.connectNode(t, "/media/films", "/media/shows")
	librarytest.Node(t, harness.database, "attic")
	listed := harness.do(t, http.MethodGet, "/nodes", admin, nil)
	want := `{"nodes":[{"name":"attic","isConnected":false,"rootPaths":[],"roots":[]},` +
		`{"name":"local","isConnected":true,"rootPaths":["/media/films","/media/shows"],"roots":[` +
		`{"path":"/media/films","isOpen":true,"isSystem":false},` +
		`{"path":"/media/shows","isOpen":true,"isSystem":true},` +
		`{"path":"/mnt/usb","isOpen":false,"isSystem":false}],"uid":1000,"gid":1000}]}`
	if listed.status != http.StatusOK || !strings.Contains(listed.body, want) {
		t.Errorf("GET /nodes = %d %s", listed.status, listed.body)
	}
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	wantError(t, harness.do(t, http.MethodGet, "/nodes", harness.signIn(t, "partner", "partner-password"), nil),
		http.StatusForbidden, api.CodeForbidden)
}
