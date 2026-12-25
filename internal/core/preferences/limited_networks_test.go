// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"errors"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A device's quality for limited networks is Data saver's until one is chosen for it, 0 where no
// limit was chosen, and below 0 refused; a kept value this build cannot read is the default. It is
// that device's alone: the person's other device keeps its own (D850 §1).
func TestLimitedNetworkCapKbps_IsEachDevicesOwnTheDefaultUntilChosen(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 12, 21, 12, 0, 0, 0, time.UTC)))
	userID := storetest.InsertUser(t, database, "alice", "admin")
	const television, phone = 7, 8
	capOf := func(deviceID int64) int64 {
		t.Helper()
		kbps, err := service.LimitedNetworkCapKbps(t.Context(), userID, deviceID)
		if err != nil {
			t.Fatal(err)
		}
		return kbps
	}
	if got := capOf(television); got != DefaultLimitedNetworkCapKbps {
		t.Errorf("before a choice: %d; want %d", got, DefaultLimitedNetworkCapKbps)
	}
	for _, kbps := range []int64{2500, 0} {
		if err := service.SetLimitedNetworkCapKbps(t.Context(), userID, television, kbps); err != nil {
			t.Fatal(err)
		}
		if got := capOf(television); got != kbps {
			t.Errorf("after %d was chosen: %d", kbps, got)
		}
	}
	if got := capOf(phone); got != DefaultLimitedNetworkCapKbps {
		t.Errorf("the other device's quality is %d; want its own, the default", got)
	}
	err := service.SetLimitedNetworkCapKbps(t.Context(), userID, television, -1)
	if !errors.Is(err, ErrNoLimitedQuality) {
		t.Errorf("a quality below 0: %v; want ErrNoLimitedQuality", err)
	}
	if err := service.SetLimitedNetworkCapKbps(t.Context(), userID, 0, 2500); !errors.Is(err, ErrNoDevice) {
		t.Errorf("no device: %v; want ErrNoDevice", err)
	}
	storetest.ExecRaw(t, database.Path(),
		`UPDATE preference SET value_json = '"fast"' WHERE axis = 'limitedNetworkCapKbps'`)
	if got := capOf(television); got != DefaultLimitedNetworkCapKbps {
		t.Errorf("a kept value this build cannot read: %d; want the default", got)
	}
}

// A network a person said is limited is theirs alone until they say it is not, and goes with them
// when they are removed (D769, D173 §4.6).
func TestSetNetworkLimited_IsKeptForThePersonUntilForgottenOrRemoved(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 12, 21, 12, 0, 0, 0, time.UTC)))
	alice := storetest.InsertUser(t, database, "alice", "admin")
	bob := storetest.InsertUser(t, database, "bob", "admin")
	isLimited := func(userID int64, network string) bool {
		t.Helper()
		limited, err := service.IsNetworkLimited(t.Context(), userID, network)
		if err != nil {
			t.Fatal(err)
		}
		return limited
	}
	for range 2 { // said twice, it is kept once
		if err := service.SetNetworkLimited(t.Context(), alice, "2001:db8:1:2::/64", true); err != nil {
			t.Fatal(err)
		}
	}
	if !isLimited(alice, "2001:db8:1:2::/64") || isLimited(bob, "2001:db8:1:2::/64") || isLimited(alice, "home") {
		t.Error("a network said limited is not alice's alone, on that network alone")
	}
	if err := service.SetNetworkLimited(t.Context(), alice, "2001:db8:1:2::/64", false); err != nil {
		t.Fatal(err)
	}
	if isLimited(alice, "2001:db8:1:2::/64") {
		t.Error("a network forgotten is still limited")
	}
	if err := service.SetNetworkLimited(t.Context(), alice, "home", true); err != nil {
		t.Fatal(err)
	}
	err := database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return ForgetPreferencesOf(t.Context(), queries, alice)
	})
	if err != nil {
		t.Fatal(err)
	}
	if isLimited(alice, "home") {
		t.Error("a removed person's limited network outlived them")
	}
}
