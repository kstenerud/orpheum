// SPDX-License-Identifier: AGPL-3.0-or-later

package localtime

import (
	"errors"
	"testing"
	"time"
)

// A zone is named, never the machine's or none, and its wall clock follows summer time; the
// moment it reads converts back to the same UTC one (D246 §7, D204).
func TestZone_ReadsTheWallClockOfANamedZoneAndConvertsBack(t *testing.T) {
	t.Parallel()
	for _, refused := range []string{"", "Local", "Europe/Berln", "../etc/passwd"} {
		if _, err := Named(refused); !errors.Is(err, ErrNotAZone) {
			t.Errorf("Named(%q) = %v; want ErrNotAZone", refused, err)
		}
	}
	berlin, err := Named("Europe/Berlin")
	if err != nil {
		t.Fatal(err)
	}
	summer := time.Date(2026, 10, 5, 2, 0, 0, 0, time.UTC)
	winter := time.Date(2026, 11, 5, 2, 0, 0, 0, time.UTC)
	if hour := berlin.Of(summer).Hour(); hour != 4 {
		t.Errorf("02:00 UTC in October = %d:00 in Berlin; want 4, summer time", hour)
	}
	if hour := berlin.Of(winter).Hour(); hour != 3 {
		t.Errorf("02:00 UTC in November = %d:00 in Berlin; want 3", hour)
	}
	if back := berlin.Of(summer).UTC(); !back.Equal(summer) || back.Location() != time.UTC {
		t.Errorf("back from Berlin = %v; want %v in UTC", back, summer)
	}
	if name := (Zone{}).Name(); name != "UTC" || UTC().Name() != "UTC" {
		t.Errorf("the zero zone and UTC are named %q and %q; want UTC", name, UTC().Name())
	}
}

// A wall clock written by a layout reads back, in the same zone, as the same moment in UTC; read in
// another zone it is another moment (web-restore.md §5's backup names).
func TestZone_WritesAWallClockAndReadsItBack(t *testing.T) {
	t.Parallel()
	berlin, err := Named("Europe/Berlin")
	if err != nil {
		t.Fatal(err)
	}
	moment := time.Date(2026, 12, 26, 13, 0, 0, 0, time.UTC)
	written := berlin.Of(moment).Format("2006-01-02-1504")
	if written != "2026-12-26-1400" {
		t.Errorf("13:00 UTC written in Berlin = %q; want 2026-12-26-1400", written)
	}
	back, err := berlin.Parse("2006-01-02-1504", written)
	if err != nil || !back.Equal(moment) || back.Location() != time.UTC {
		t.Errorf("read back in Berlin = %v, %v; want %v in UTC", back, err, moment)
	}
	if inUTC, utcErr := UTC().Parse("2006-01-02-1504", written); utcErr != nil || !inUTC.Equal(moment.Add(time.Hour)) {
		t.Errorf("read back in UTC = %v, %v; want %v", inUTC, utcErr, moment.Add(time.Hour))
	}
	if _, err := berlin.Parse("2006-01-02-1504", "not a time"); err == nil {
		t.Error("a value not in the layout read as a time")
	}
}
