// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A device plays at the full range until its person chooses another on it, and the choice is that
// device's alone: the person's other device keeps its own (D336 §2, §5; D103).
func TestSoundRange_IsKeptForTheDeviceItWasChosenOn(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)))
	userID := storetest.InsertUser(t, database, "alice", "admin")
	const television, phone = 7, 8
	rangeOf := func(deviceID int64) SoundRangeMode {
		t.Helper()
		soundRangeMode, err := service.SoundRangeModeOf(t.Context(), database.Read(), userID, deviceID)
		if err != nil {
			t.Fatal(err)
		}
		return soundRangeMode
	}
	if got := rangeOf(television); got != SoundRangeModeFull {
		t.Errorf("before any choice: the range is %q; want the full range", got)
	}
	for _, chosen := range []SoundRangeMode{
		SoundRangeModeNight, SoundRangeModeLight, SoundRangeModeFull, SoundRangeModeNight,
	} {
		if err := service.SetSoundRangeMode(t.Context(), userID, television, chosen); err != nil {
			t.Fatal(err)
		}
		if got := rangeOf(television); got != chosen {
			t.Errorf("chose %q: read back %q", chosen, got)
		}
	}
	if got := rangeOf(phone); got != SoundRangeModeFull {
		t.Errorf("the other device's range is %q; want its own, the full range", got)
	}
}

// A range no menu offers, or one chosen by a session with no device, is refused and keeps nothing.
func TestSetSoundRange_RefusesAnUnknownRangeAndASessionWithNoDevice(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)))
	userID := storetest.InsertUser(t, database, "alice", "admin")
	if err := service.SetSoundRangeMode(t.Context(), userID, 7, "loud"); !errors.Is(err, ErrNoSoundRangeMode) {
		t.Errorf("an unknown range: %v; want ErrNoSoundRangeMode", err)
	}
	if err := service.SetSoundRangeMode(t.Context(), userID, 0, SoundRangeModeNight); !errors.Is(err, ErrNoDevice) {
		t.Errorf("no device: %v; want ErrNoDevice", err)
	}
	got, err := service.SoundRangeModeOf(t.Context(), database.Read(), userID, 7)
	if err != nil || got != SoundRangeModeFull {
		t.Errorf("after the refusals: %q, %v; want the full range", got, err)
	}
}

// A Google Cast device's range is kept by the person casting and the device's name: their next
// cast's receiver, a new device, starts at it; another person's cast to a device of that name, and
// their own to a device of another name, start at the full range (D602 §1).
func TestCastSoundRange_IsKeptByThePersonAndTheCastDevicesName(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)))
	alice := storetest.InsertUser(t, database, "alice", "admin")
	bob := storetest.InsertUser(t, database, "bob", "user")
	rangeOf := func(userID, deviceID int64) SoundRangeMode {
		t.Helper()
		soundRangeMode, err := service.SoundRangeModeOf(t.Context(), database.Read(), userID, deviceID)
		if err != nil {
			t.Fatal(err)
		}
		return soundRangeMode
	}
	start := func(userID, deviceID int64, name string) SoundRangeMode {
		t.Helper()
		if err := service.StartCastAtItsSoundRangeMode(t.Context(), userID, deviceID, name); err != nil {
			t.Fatal(err)
		}
		return rangeOf(userID, deviceID)
	}
	choose := func(userID, deviceID int64, name string, soundRangeMode SoundRangeMode) {
		t.Helper()
		if err := service.SetCastSoundRangeMode(t.Context(), userID, deviceID, name, soundRangeMode); err != nil {
			t.Fatal(err)
		}
	}
	if got := start(alice, 11, "Living room TV"); got != SoundRangeModeFull {
		t.Errorf("a first cast starts at %q; want the full range", got)
	}
	choose(alice, 11, "Living room TV", SoundRangeModeNight)
	if got := rangeOf(alice, 11); got != SoundRangeModeNight {
		t.Errorf("the cast's own device plays at %q; want night", got)
	}
	if got := start(alice, 12, "Living room TV"); got != SoundRangeModeNight {
		t.Errorf("the next cast to the same name starts at %q; want night", got)
	}
	if got := start(alice, 13, "Kitchen TV"); got != SoundRangeModeFull {
		t.Errorf("a cast to another name starts at %q; want the full range", got)
	}
	if got := start(bob, 14, "Living room TV"); got != SoundRangeModeFull {
		t.Errorf("another person's cast to the same name starts at %q; want their own, the full range", got)
	}
	choose(alice, 12, "Living room TV", SoundRangeModeLight)
	choose(alice, 13, "Kitchen TV", SoundRangeModeNight)
	if got := start(alice, 15, "Living room TV"); got != SoundRangeModeLight {
		t.Errorf("after another name's choice, the same name starts at %q; want light, as it was left", got)
	}
	err := service.SetCastSoundRangeMode(t.Context(), alice, 16, "Kitchen TV", "loud")
	if !errors.Is(err, ErrNoSoundRangeMode) {
		t.Errorf("an unknown range: %v; want ErrNoSoundRangeMode", err)
	}
}

// A range per Cast device is read from the axis migrations keep it under, so a range a person chose
// before step 0126 renamed the axis starts their next cast to that device (D784 §5).
func TestCastSoundRange_IsReadFromTheAxisStep0126Names(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)))
	alice := storetest.InsertUser(t, database, "alice", "admin")
	storetest.ExecRaw(t, database.Path(), fmt.Sprintf(`INSERT INTO preference (user_id, scope, scope_id, axis,
		value_json, set_at_ms) VALUES (%d, 'user', 0, 'castSoundRangeModeByDevice', '{"Living room TV":"night"}', 1)`,
		alice))
	if err := service.StartCastAtItsSoundRangeMode(t.Context(), alice, 11, "Living room TV"); err != nil {
		t.Fatal(err)
	}
	got, err := service.SoundRangeModeOf(t.Context(), database.Read(), alice, 11)
	if err != nil || got != SoundRangeModeNight {
		t.Errorf("stored as castSoundRangeModeByDevice: the cast starts at %q, %v; want night", got, err)
	}
}
