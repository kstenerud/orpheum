// SPDX-License-Identifier: AGPL-3.0-or-later

package store_test

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A person's setting for administering from away from home is one of never and always, and a row
// that names neither is at never (D302, step 0042).
func TestUser_AdministersFromAwayOnlyWhenSetAlways(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	storetest.ExecRaw(t, database.Path(),
		"INSERT INTO role (id, name, capabilities) VALUES (9, 'admins', 'administer')",
		"INSERT INTO user (id, name, role_id, created_at_ms) VALUES (1, 'owner', 9, 1)")
	ctx := t.Context()
	user, err := database.Read().GetLiveUserByID(ctx, 1)
	if err != nil || user.AdminAway != "never" {
		t.Fatalf("admin_away of a row that names none = %q, %v; want never", user.AdminAway, err)
	}
	set := func(value string) error {
		return database.Write(ctx, func(queries *sqlcgen.Queries) error {
			return queries.SetAdminAway(ctx, sqlcgen.SetAdminAwayParams{AdminAway: value, ID: 1})
		})
	}
	if err = set("always"); err != nil {
		t.Fatal(err)
	}
	if user, err = database.Read().GetLiveUserByID(ctx, 1); err != nil || user.AdminAway != "always" {
		t.Errorf("after setting always: %q, %v", user.AdminAway, err)
	}
	if err = set("sometimes"); err == nil {
		t.Error("admin_away took sometimes; want only never and always")
	}
}

// A person is made allowed to administer from away from home (D606), whatever the column's default.
func TestUser_IsMadeAdministeringFromAway(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	id := storetest.InsertUser(t, database, "owner", "admin")
	user, err := database.Read().GetLiveUserByID(t.Context(), id)
	if err != nil || user.AdminAway != "always" {
		t.Errorf("a new person's admin_away = %q, %v; want always", user.AdminAway, err)
	}
}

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
