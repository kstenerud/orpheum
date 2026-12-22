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

// axisSoundRangeMode is a device's axis: the range its sound is made at, by the range's name.
const axisSoundRangeMode = "soundRangeMode"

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
		if preference.Axis != axisSoundRangeMode {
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
	return service.setOnDevice(ctx,
		place{userID: userID, scope: scopeDevice, scopeID: deviceID, axis: axisSoundRangeMode}, soundRange)
}

// setOnDevice keeps value at onDevice, a person's device's place, in a write of its own.
func (service *Service) setOnDevice(ctx context.Context, onDevice place, value any) error {
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return service.set(ctx, queries, replacing, onDevice, value)
	})
	if err != nil {
		return fmt.Errorf("keep the %s of user %d's device %d: %w",
			onDevice.axis, onDevice.userID, onDevice.scopeID, err)
	}
	return nil
}

// A Google Cast device's range is kept by its person and its name (D602 §1): its receiver is a
// device the core makes for one cast and removes as the cast ends (D465 §1), so a range kept as that
// device's alone was gone at the next cast. Two Cast devices of one name share their range.

// axisCastSoundRangeModeByDevice is a person's axis at the user scope: the range each Google Cast device they
// cast to was last left at, by the device's name as their sender's Cast menu showed it.
const axisCastSoundRangeModeByDevice = "castSoundRangeModeByDevice"

// SetCastSoundRange keeps the range a person's guest receiver deviceID, the Google Cast device named
// name, makes its sound at (SetSoundRange), and keeps it for their next cast to a Cast device of that
// name (StartCastAtItsSoundRange).
func (service *Service) SetCastSoundRange(
	ctx context.Context, userID, deviceID int64, name string, soundRange SoundRange,
) error {
	if deviceID == 0 {
		return ErrNoDevice
	}
	if !soundRange.IsKnown() {
		return fmt.Errorf("%w: %q", ErrNoSoundRange, soundRange)
	}
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		onDevice := place{userID: userID, scope: scopeDevice, scopeID: deviceID, axis: axisSoundRangeMode}
		if err := service.set(ctx, queries, replacing, onDevice, soundRange); err != nil {
			return err
		}
		byName, err := castSoundRanges(ctx, queries, userID)
		if err != nil {
			return err
		}
		byName[name] = soundRange
		return service.set(ctx, queries, replacing,
			place{userID: userID, scope: scopeUser, axis: axisCastSoundRangeModeByDevice}, byName)
	})
	if err != nil {
		return fmt.Errorf("keep the sound range of user %d's Cast device %d: %w", userID, deviceID, err)
	}
	return nil
}

// StartCastAtItsSoundRange gives a person's guest receiver deviceID, the Google Cast device named
// name, as its grant is traded, the range their last cast to a Cast device of that name was left at;
// it keeps nothing where none was, so the device plays at the full range.
func (service *Service) StartCastAtItsSoundRange(ctx context.Context, userID, deviceID int64, name string) error {
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		byName, err := castSoundRanges(ctx, queries, userID)
		if err != nil {
			return err
		}
		soundRange, isKept := byName[name]
		if !isKept || !soundRange.IsKnown() {
			return nil
		}
		onDevice := place{userID: userID, scope: scopeDevice, scopeID: deviceID, axis: axisSoundRangeMode}
		return service.set(ctx, queries, replacing, onDevice, soundRange)
	})
	if err != nil {
		return fmt.Errorf("give user %d's Cast device %d its kept sound range: %w", userID, deviceID, err)
	}
	return nil
}

// castSoundRanges are the ranges a person's casts to Google Cast devices were left at, by the
// device's name: none until they choose one on a cast, and none where what is kept cannot be read.
func castSoundRanges(ctx context.Context, queries *sqlcgen.Queries, userID int64) (map[string]SoundRange, error) {
	personal, err := queries.ListPreferencesAtScope(ctx, sqlcgen.ListPreferencesAtScopeParams{
		UserID: userID, Scope: scopeUser, ScopeID: 0,
	})
	if err != nil {
		return nil, fmt.Errorf("read user %d's preferences: %w", userID, err)
	}
	for _, preference := range personal {
		if preference.Axis != axisCastSoundRangeModeByDevice {
			continue
		}
		byName := map[string]SoundRange{}
		if strictjson.Unmarshal([]byte(preference.ValueJSON), &byName) == nil {
			return byName, nil
		}
	}
	return map[string]SoundRange{}, nil
}
