// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"errors"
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
	rangeOf := func(deviceID int64) SoundRange {
		t.Helper()
		soundRange, err := service.SoundRangeOf(t.Context(), database.Read(), userID, deviceID)
		if err != nil {
			t.Fatal(err)
		}
		return soundRange
	}
	if got := rangeOf(television); got != SoundRangeFull {
		t.Errorf("before any choice: the range is %q; want the full range", got)
	}
	for _, chosen := range []SoundRange{SoundRangeNight, SoundRangeLight, SoundRangeFull, SoundRangeNight} {
		if err := service.SetSoundRange(t.Context(), userID, television, chosen); err != nil {
			t.Fatal(err)
		}
		if got := rangeOf(television); got != chosen {
			t.Errorf("chose %q: read back %q", chosen, got)
		}
	}
	if got := rangeOf(phone); got != SoundRangeFull {
		t.Errorf("the other device's range is %q; want its own, the full range", got)
	}
}

// A range no menu offers, or one chosen by a session with no device, is refused and keeps nothing.
func TestSetSoundRange_RefusesAnUnknownRangeAndASessionWithNoDevice(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)))
	userID := storetest.InsertUser(t, database, "alice", "admin")
	if err := service.SetSoundRange(t.Context(), userID, 7, "loud"); !errors.Is(err, ErrNoSoundRange) {
		t.Errorf("an unknown range: %v; want ErrNoSoundRange", err)
	}
	if err := service.SetSoundRange(t.Context(), userID, 0, SoundRangeNight); !errors.Is(err, ErrNoDevice) {
		t.Errorf("no device: %v; want ErrNoDevice", err)
	}
	if got, err := service.SoundRangeOf(t.Context(), database.Read(), userID, 7); err != nil || got != SoundRangeFull {
		t.Errorf("after the refusals: %q, %v; want the full range", got, err)
	}
}
