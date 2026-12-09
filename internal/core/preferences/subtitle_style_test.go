// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"errors"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A style no menu offers, or a device's default chosen by a session with no device, is refused and
// keeps nothing; a kept value this build does not know reads as none, so the next in D658 §4's order
// holds rather than the playback failing.
func TestSubtitleStyle_RefusesAnUnknownStyleAndReadsAnUnknownKeptOneAsNone(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)))
	userID := storetest.InsertUser(t, database, "alice", "admin")
	if err := service.SetDeviceSubtitleStyle(t.Context(), userID, 7, "sparkly"); !errors.Is(err, ErrNoSubtitleStyle) {
		t.Errorf("an unknown style: %v; want ErrNoSubtitleStyle", err)
	}
	err := service.SetDeviceSubtitleStyle(t.Context(), userID, 0, SubtitleStyleSimple)
	if !errors.Is(err, ErrNoDevice) {
		t.Errorf("no device: %v; want ErrNoDevice", err)
	}
	if got, err := service.DeviceSubtitleStyle(t.Context(), userID, 7); err != nil || got != SubtitleStyleNone {
		t.Errorf("after the refusals: %q, %v; want none", got, err)
	}
	if got, err := service.DeviceSubtitleStyle(t.Context(), userID, 0); err != nil || got != SubtitleStyleNone {
		t.Errorf("a session with no device: %q, %v; want none", got, err)
	}
	for _, kept := range []string{`"sparkly"`, `""`, `7`, `not json`} {
		if got := storedSubtitleStyle(kept); got != SubtitleStyleNone {
			t.Errorf("kept %s reads as %q; want none", kept, got)
		}
	}
	if got := storedSubtitleStyle(`"full"`); got != SubtitleStyleFull {
		t.Errorf(`kept "full" reads as %q; want full`, got)
	}
}
