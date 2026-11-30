// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"context"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// A sound's range (D336 §2, §5; audio-presentation.md §3) is how far the loud passages of every film
// a device plays stand above its dialogue: the film's own, or narrowed for a quiet room. It is the
// device's, kept at the device's scope (D103): a television in a living room and a phone at night
// want it apart. It is never the server's (D83).

// axisSoundRange is a device's axis: the range its sound is made at, by the range's name.
const axisSoundRange = "sound_range"

// SoundRange is the range a device's sound is made at.
type SoundRange string

// The ranges: the film's own, light compression, and night mode, the narrowest.
const (
	SoundRangeFull  SoundRange = "full"
	SoundRangeLight SoundRange = "light"
	SoundRangeNight SoundRange = "night"
)

// IsKnown is whether soundRange is one of the ranges a person can choose.
func (soundRange SoundRange) IsKnown() bool {
	switch soundRange {
	case SoundRangeFull, SoundRangeLight, SoundRangeNight:
		return true
	}
	return false
}

// ErrNoDevice is a choice kept for a device, made by a session that has none.
var ErrNoDevice = errors.New("the session has no device to keep a choice for")

// ErrNoSoundRange is a range that is not one a person can choose (IsKnown).
var ErrNoSoundRange = errors.New("no such sound range")

// SoundRange is the range a person's device makes its sound at (SoundRangeOf).
func (service *Service) SoundRange(ctx context.Context, userID, deviceID int64) (SoundRange, error) {
	return service.SoundRangeOf(ctx, service.database.Read(), userID, deviceID)
}

// SoundRangeOf is the range a person's device makes its sound at, read through queries: the full
// range until they choose another on it, and for a session with no device (deviceID 0). A kept range
// this build does not know reads as the full one.
func (service *Service) SoundRangeOf(
	ctx context.Context, queries *sqlcgen.Queries, userID, deviceID int64,
) (SoundRange, error) {
	if deviceID == 0 {
		return SoundRangeFull, nil
	}
	kept, err := queries.ListPreferencesAtScope(ctx, sqlcgen.ListPreferencesAtScopeParams{
		UserID: userID, Scope: scopeDevice, ScopeID: deviceID,
	})
	if err != nil {
		return "", fmt.Errorf("read the preferences of user %d's device %d: %w", userID, deviceID, err)
	}
	for _, preference := range kept {
		if preference.Axis != axisSoundRange {
			continue
		}
		var soundRange SoundRange
		if strictjson.Unmarshal([]byte(preference.ValueJSON), &soundRange) == nil && soundRange.IsKnown() {
			return soundRange, nil
		}
	}
	return SoundRangeFull, nil
}

// SetSoundRange keeps the range a person's device makes its sound at, for every film it plays.
func (service *Service) SetSoundRange(ctx context.Context, userID, deviceID int64, soundRange SoundRange) error {
	if deviceID == 0 {
		return ErrNoDevice
	}
	if !soundRange.IsKnown() {
		return fmt.Errorf("%w: %q", ErrNoSoundRange, soundRange)
	}
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		onDevice := place{userID: userID, scope: scopeDevice, scopeID: deviceID, axis: axisSoundRange}
		return service.set(ctx, queries, replacing, onDevice, soundRange)
	})
	if err != nil {
		return fmt.Errorf("keep the sound range of user %d's device %d: %w", userID, deviceID, err)
	}
	return nil
}
