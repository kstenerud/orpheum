// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"testing"
)

// Step 0122 drops a device's data caps, one for each kind of network, which a person's one quality
// for limited networks replaced (D769), keeps the device itself, and adds each person's limited
// networks, one row a network, which a removed person cannot leave behind.
func TestMigrate_ADevicesDataCapsGiveWayToAPersonsLimitedNetworksAtStep0122(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	var before []Step
	for _, step := range steps {
		if step.Version < 122 {
			before = append(before, step)
		}
	}
	database := openTemporary(t)
	if err = database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		"INSERT INTO role (id, name, capabilities) VALUES (9, 'viewers', '')",
		"INSERT INTO user (id, name, role_id, created_at) VALUES (1, 'viewer', 9, 1)",
		`INSERT INTO device (id, user_id, name, platform, added_at, last_signed_in_at, sound_offset_ms,
		data_cap_mobile_kbps) VALUES (3, 1, 'phone', 'android', 1, 1, 120, 400)`,
	)
	if err = database.migrate(t.Context(), steps, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	columns := queryRows(t, database, "SELECT name FROM pragma_table_info('device') WHERE name LIKE 'data_cap%'", 1)
	if len(columns) != 0 {
		t.Errorf("after step 0122 the device still has the caps %v", columns)
	}
	devices := queryRows(t, database, "SELECT id, name, sound_offset_ms FROM device", 3)
	if got := fmt.Sprint(devices); got != "[[3 phone 120]]" {
		t.Errorf("after step 0122 the devices are %s; want the phone kept as it was", got)
	}
	execRaw(t, database,
		"INSERT INTO limited_network (user_id, network, marked_at_ms) VALUES (1, '198.51.100.7', 5), "+
			"(1, '2001:db8:1:2::/64', 6)")
	if got := fmt.Sprint(queryRows(t, database,
		"SELECT network FROM limited_network WHERE user_id = 1 ORDER BY marked_at_ms", 1)); got !=
		"[[198.51.100.7] [2001:db8:1:2::/64]]" {
		t.Errorf("the person's limited networks are %s; want both kept", got)
	}
	execRaw(t, database, "DELETE FROM device WHERE user_id = 1")
	if _, err = database.writer.ExecContext(t.Context(), "DELETE FROM user WHERE id = 1"); err == nil {
		t.Error("a person with limited networks was deleted under them; want it refused until they are forgotten")
	}
	if _, err = database.writer.ExecContext(t.Context(),
		"INSERT INTO limited_network (user_id, network, marked_at_ms) VALUES (1, '', 7)"); err == nil {
		t.Error("a limited network with no name was kept; want it refused")
	}
}
