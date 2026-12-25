// SPDX-License-Identifier: AGPL-3.0-or-later

package store_test

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// Step 0105 moves every person who administers from home alone to always, and tells readers of the
// person's row that it changed (D606).
func TestStep0105_AllowsEveryoneToAdministerFromAway(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	step, err := os.ReadFile(filepath.Join("migrations", "0105_admin_away_allowed.sql"))
	if err != nil {
		t.Fatal(err)
	}
	storetest.ExecRaw(t, database.Path(),
		"INSERT INTO role (id, name, capabilities) VALUES (9, 'admins', 'administer')",
		"INSERT INTO user (id, name, role_id, created_at_ms, admin_away, revision)"+
			" VALUES (1, 'owner', 9, 1, 'never', 4), (2, 'partner', 9, 1, 'always', 4)",
		string(step))
	got := storetest.QueryRaw(t, database.Path(), "SELECT id, admin_away, revision FROM user ORDER BY id")
	if want := []string{"1|always|5", "2|always|4"}; !slices.Equal(got, want) {
		t.Errorf("after step 0105 the people are %v; want %v", got, want)
	}
}
