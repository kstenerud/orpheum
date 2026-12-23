// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"testing"
)

// Step 0127 drops a grant's offer key, and clears the locate hash of a link made before D776, which
// kept one, so a discovery still never finds the core by it; a link of D776 on keeps its locate hash,
// and each keeps its sealed link (the owner, 2026-12-23).
func TestMigrate_ALinkOfBeforeD776LocatesNothingAfterStep0127(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before []Step
	for _, step := range steps {
		if step.Version < 127 {
			before = append(before, step)
		}
	}
	database := openTemporary(t)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		`INSERT INTO "grant" (secret_sha256, kind, scope, issued_at_ms, locate_hash, offer_key, link_sealed) VALUES
		(X'01', 'link', 'own', 1, X'0A', X'0C', X'0E'),
		(X'02', 'link', 'own', 1, X'0B', NULL, X'0F')`,
	)
	if err = database.migrate(t.Context(), steps, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	grants := queryRows(t, database,
		`SELECT hex(secret_sha256), iif(locate_hash IS NULL, 'none', hex(locate_hash)), hex(link_sealed) FROM "grant"
		ORDER BY secret_sha256`, 3)
	want := `[[01 none 0E] [02 0B 0F]]`
	if got := fmt.Sprint(grants); got != want {
		t.Errorf("after step 0127 the grants (secret, locate hash, sealed link) are\n%s\nwant\n%s", got, want)
	}
	columns := queryRows(t, database, `SELECT count(*) FROM pragma_table_info('grant') WHERE name = 'offer_key'`, 1)
	if got := fmt.Sprint(columns); got != "[[0]]" {
		t.Errorf("after step 0127 the grant's offer_key columns number %s, want none", got)
	}
}
