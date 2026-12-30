// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"database/sql"
	"testing"
)

// D893 §1: DataVersion moves at another connection's commit and never at the writer's own, so a
// server that watches it reads again only what was written beside it.
func TestDataVersion_MovesAtAnotherConnectionsCommitAlone(t *testing.T) {
	t.Parallel()
	database := openMigrated(t)
	ctx := t.Context()
	version := func() int64 {
		t.Helper()
		value, err := database.DataVersion(ctx)
		if err != nil {
			t.Fatalf("DataVersion: %v", err)
		}
		return value
	}
	before := version()
	setSetting(ctx, t, database, `"the server's own"`)
	if after := version(); after != before {
		t.Errorf("the writer's own commit moved data_version from %d to %d", before, after)
	}
	outside, err := sql.Open("sqlite", database.Path())
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := outside.Close(); err != nil {
			t.Error(err)
		}
	}()
	if _, err := outside.ExecContext(ctx,
		`INSERT INTO setting (key, value_json, set_at_ms) VALUES ('outside', '"x"', 1)`); err != nil {
		t.Fatal(err)
	}
	if after := version(); after == before {
		t.Errorf("another connection's commit left data_version at %d", before)
	}
}
