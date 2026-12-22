// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A root whose last scan ended complete but left part of it for a follow-up is listed as partial,
// not complete (D669 §4).
func TestLibraries_ARootWhoseLastScanWasPartialIsListedAsPartial(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/m")
	librarytest.LibraryOn(t, harness.database, 1,
		librarytest.Library{Name: "Films", Kind: "movie", MetadataSource: "nfo", Root: "/m"})
	storetest.ExecRaw(t, harness.databasePath,
		`INSERT INTO root_state (node_id, root_path, last_scan_outcome, last_scan_at_ms, is_last_scan_partial)
		 VALUES (1, '/m', 'complete', 5, 1)`)
	listed := harness.do(t, http.MethodGet, "/libraries", admin, nil)
	if !strings.Contains(listed.body, `"rootPath":"/m","lastScanOutcome":"partial","lastScanAtMs":5`) {
		t.Fatalf("GET /libraries = %d %s; want the root's last scan listed as partial", listed.status, listed.body)
	}
}
