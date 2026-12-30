// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"fmt"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// grantKinds reads the kinds the grant table's CHECK allows from the schema itself.
func grantKinds(t *testing.T, path string) []string {
	t.Helper()
	rows := storetest.QueryRaw(t, path, `SELECT sql FROM sqlite_schema WHERE type = 'table' AND name = 'grant'`)
	if len(rows) != 1 {
		t.Fatalf("the grant table: %v", rows)
	}
	check := regexp.MustCompile(`(?s)CHECK \(kind IN \(([^)]*)\)\)`).FindStringSubmatch(rows[0])
	if check == nil {
		t.Fatalf("no CHECK of kind in %s", rows[0])
	}
	var kinds []string
	for kind := range strings.SplitSeq(check[1], ",") {
		kinds = append(kinds, strings.Trim(strings.TrimSpace(kind), "'"))
	}
	return kinds
}

// A restore ends every sign-in its backup kept, each ended since the backup was made among them; a
// node's and a relay's grants stay, and so do a person's own link and an invitation (file-picker.md
// §10, D890 §1). Every kind the schema allows is ruled on: a new kind fails here until it is.
func TestEndSignInsAfterRestore_EndsTheSignInsAndKeepsOwnLinksInvitationsNodesAndRelays(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	path := database.Path()
	isEnded := map[string]bool{
		"session": true, "link": false, "cast": true, "join": true, "api_key": true, "adapter": true,
		"issued_secret": true, "node": false, "relay": false,
	}
	kinds := grantKinds(t, path)
	for index, kind := range kinds {
		if _, isRuled := isEnded[kind]; !isRuled {
			t.Errorf("grant kind %q has no ruling on whether a restore ends it", kind)
		}
		storetest.ExecRaw(t, path,
			fmt.Sprintf(`INSERT INTO "grant" (secret_sha256, kind, scope, issued_at_ms) VALUES (X'%02x', '%s', 's', 1)`,
				index, kind),
			fmt.Sprintf(`INSERT INTO locator (session_secret_sha256, hash, issued_at_ms) VALUES (X'%02x', X'%02x', 1)`,
				index, index+100))
	}
	storetest.ExecRaw(t, path, `INSERT INTO "grant" (secret_sha256, kind, scope, issued_at_ms, revoked_at_ms) `+
		`VALUES (X'ff', 'session', 's', 1, 7)`,
		`INSERT INTO "grant" (secret_sha256, kind, scope, issued_at_ms) `+
			`VALUES (X'fe', 'issued_secret', 'invitation', 1)`)
	if err := EndSignInsAfterRestore(t.Context(), database, time.UnixMilli(5000)); err != nil {
		t.Fatal(err)
	}
	for index, kind := range kinds {
		key := fmt.Sprintf("X'%02x'", index)
		revoked := storetest.QueryRaw(t, path,
			`SELECT coalesce(revoked_at_ms, 0) FROM "grant" WHERE secret_sha256 = `+key)
		locators := storetest.QueryRaw(t, path, `SELECT count(*) FROM locator WHERE session_secret_sha256 = `+key)
		wantRevoked, wantLocators := "0", "1"
		if isEnded[kind] {
			wantRevoked, wantLocators = "5000", "0"
		}
		if revoked[0] != wantRevoked || locators[0] != wantLocators {
			t.Errorf("a %s grant: revoked at %s with %s locators, want %s and %s",
				kind, revoked[0], locators[0], wantRevoked, wantLocators)
		}
	}
	kept := storetest.QueryRaw(t, path, `SELECT revoked_at_ms FROM "grant" WHERE secret_sha256 = X'ff'`)
	if kept[0] != "7" {
		t.Errorf("a session revoked before the restore is revoked at %s, want 7 still", kept[0])
	}
	invitation := storetest.QueryRaw(t, path,
		`SELECT coalesce(revoked_at_ms, 0) FROM "grant" WHERE secret_sha256 = X'fe'`)
	if invitation[0] != "0" {
		t.Errorf("an invitation is revoked at %s by the restore, want it kept", invitation[0])
	}
}
