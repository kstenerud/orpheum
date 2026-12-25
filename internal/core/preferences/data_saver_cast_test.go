// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"errors"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A device on a network the core cannot name is on an unlimited one until its person says otherwise,
// and the word is that device's alone (D850 §3).
func TestUnnamedNetworkLimited_IsKeptForTheDeviceItWasSaidOf(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC)))
	userID := storetest.InsertUser(t, database, "alice", "admin")
	const television, phone = 7, 8
	isLimited := func(deviceID int64) bool {
		t.Helper()
		got, err := service.IsUnnamedNetworkLimited(t.Context(), userID, deviceID)
		if err != nil {
			t.Fatal(err)
		}
		return got
	}
	if isLimited(television) {
		t.Error("before a word: limited; want unlimited")
	}
	for _, said := range []bool{true, false, true} {
		if err := service.SetUnnamedNetworkLimited(t.Context(), userID, television, said); err != nil {
			t.Fatal(err)
		}
		if got := isLimited(television); got != said {
			t.Errorf("said %t: read back %t", said, got)
		}
	}
	if isLimited(phone) {
		t.Error("the other device is limited; want its own, unlimited")
	}
	if err := service.SetUnnamedNetworkLimited(t.Context(), userID, 0, true); !errors.Is(err, ErrNoDevice) {
		t.Errorf("no device: %v; want ErrNoDevice", err)
	}
}

// A Google Cast device's data saver is kept by the person casting and the device's name: their next
// cast's receiver, a new device, starts at it; another person's cast to a device of that name, and
// their own to a device of another name, start at the default (D850 §5).
func TestCastDataSaver_IsKeptByThePersonAndTheCastDevicesName(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC)))
	alice := storetest.InsertUser(t, database, "alice", "admin")
	bob := storetest.InsertUser(t, database, "bob", "user")
	type saver struct {
		kbps      int64
		isLimited bool
	}
	saverOf := func(userID, deviceID int64) saver {
		t.Helper()
		kbps, err := service.LimitedNetworkCapKbps(t.Context(), userID, deviceID)
		if err != nil {
			t.Fatal(err)
		}
		isLimited, err := service.IsUnnamedNetworkLimited(t.Context(), userID, deviceID)
		if err != nil {
			t.Fatal(err)
		}
		return saver{kbps, isLimited}
	}
	start := func(userID, deviceID int64, name string) saver {
		t.Helper()
		if err := service.StartCastAtItsDataSaver(t.Context(), userID, deviceID, name); err != nil {
			t.Fatal(err)
		}
		return saverOf(userID, deviceID)
	}
	untouched := saver{DefaultLimitedNetworkCapKbps, false}
	if got := start(alice, 11, "Living room TV"); got != untouched {
		t.Errorf("a first cast starts at %+v; want the default", got)
	}
	if err := service.SetCastLimitedNetworkCapKbps(t.Context(), alice, 11, "Living room TV", 2500); err != nil {
		t.Fatal(err)
	}
	if err := service.SetCastUnnamedNetworkLimited(t.Context(), alice, 11, "Living room TV", true); err != nil {
		t.Fatal(err)
	}
	chosen := saver{2500, true}
	if got := saverOf(alice, 11); got != chosen {
		t.Errorf("the cast's own device has %+v; want %+v", got, chosen)
	}
	if got := start(alice, 12, "Living room TV"); got != chosen {
		t.Errorf("the next cast to the same name starts at %+v; want %+v", got, chosen)
	}
	if got := start(alice, 13, "Kitchen TV"); got != untouched {
		t.Errorf("a cast to another name starts at %+v; want the default", got)
	}
	if got := start(bob, 14, "Living room TV"); got != untouched {
		t.Errorf("another person's cast to the same name starts at %+v; want the default", got)
	}
	if err := service.SetCastLimitedNetworkCapKbps(t.Context(), alice, 15, "Kitchen TV", -1); !errors.Is(
		err, ErrNoLimitedQuality) {
		t.Errorf("a quality below 0: %v; want ErrNoLimitedQuality", err)
	}
}
