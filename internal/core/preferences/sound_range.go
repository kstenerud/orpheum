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

// SoundRangeMode is the range a device's sound is made at.
type SoundRangeMode string

// The ranges: the film's own, light compression, and night mode, the narrowest.
const (
	SoundRangeModeFull  SoundRangeMode = "full"
	SoundRangeModeLight SoundRangeMode = "light"
	SoundRangeModeNight SoundRangeMode = "night"
)

// IsKnown is whether soundRangeMode is one of the ranges a person can choose.
func (soundRangeMode SoundRangeMode) IsKnown() bool {
	switch soundRangeMode {
	case SoundRangeModeFull, SoundRangeModeLight, SoundRangeModeNight:
		return true
	}
	return false
}

// ErrNoDevice is a choice kept for a device, made by a session that has none.
var ErrNoDevice = errors.New("the session has no device to keep a choice for")

// ErrNoSoundRangeMode is a range that is not one a person can choose (IsKnown).
var ErrNoSoundRangeMode = errors.New("no such sound range")

// SoundRangeMode is the range a person's device makes its sound at (SoundRangeModeOf).
func (service *Service) SoundRangeMode(ctx context.Context, userID, deviceID int64) (SoundRangeMode, error) {
	return service.SoundRangeModeOf(ctx, service.database.Read(), userID, deviceID)
}

// SoundRangeModeOf is the range a person's device makes its sound at, read through queries: the full
// range until they choose another on it, and for a session with no device (deviceID 0). A kept range
// this build does not know reads as the full one.
func (service *Service) SoundRangeModeOf(
	ctx context.Context, queries *sqlcgen.Queries, userID, deviceID int64,
) (SoundRangeMode, error) {
	if deviceID == 0 {
		return SoundRangeModeFull, nil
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
		var soundRangeMode SoundRangeMode
		if strictjson.Unmarshal([]byte(preference.ValueJSON), &soundRangeMode) == nil && soundRangeMode.IsKnown() {
			return soundRangeMode, nil
		}
	}
	return SoundRangeModeFull, nil
}

// SetSoundRangeMode keeps the range a person's device makes its sound at, for every film it plays.
func (service *Service) SetSoundRangeMode(
	ctx context.Context, userID, deviceID int64, soundRangeMode SoundRangeMode,
) error {
	if deviceID == 0 {
		return ErrNoDevice
	}
	if !soundRangeMode.IsKnown() {
		return fmt.Errorf("%w: %q", ErrNoSoundRangeMode, soundRangeMode)
	}
	return service.setOnDevice(ctx,
		place{userID: userID, scope: scopeDevice, scopeID: deviceID, axis: axisSoundRangeMode}, soundRangeMode)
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

// SetCastSoundRangeMode keeps the range a person's guest receiver deviceID, the Google Cast device named
// name, makes its sound at (SetSoundRangeMode), and keeps it for their next cast to a Cast device of that
// name (StartCastAtItsSoundRangeMode).
func (service *Service) SetCastSoundRangeMode(
	ctx context.Context, userID, deviceID int64, name string, soundRangeMode SoundRangeMode,
) error {
	if deviceID == 0 {
		return ErrNoDevice
	}
	if !soundRangeMode.IsKnown() {
		return fmt.Errorf("%w: %q", ErrNoSoundRangeMode, soundRangeMode)
	}
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		onDevice := place{userID: userID, scope: scopeDevice, scopeID: deviceID, axis: axisSoundRangeMode}
		if err := service.set(ctx, queries, replacing, onDevice, soundRangeMode); err != nil {
			return err
		}
		byName, err := castSoundRangeModeByDevice(ctx, queries, userID)
		if err != nil {
			return err
		}
		byName[name] = soundRangeMode
		return service.set(ctx, queries, replacing,
			place{userID: userID, scope: scopeUser, axis: axisCastSoundRangeModeByDevice}, byName)
	})
	if err != nil {
		return fmt.Errorf("keep the sound range of user %d's Cast device %d: %w", userID, deviceID, err)
	}
	return nil
}

// StartCastAtItsSoundRangeMode gives a person's guest receiver deviceID, the Google Cast device named
// name, as its grant is traded, the range their last cast to a Cast device of that name was left at;
// it keeps nothing where none was, so the device plays at the full range.
func (service *Service) StartCastAtItsSoundRangeMode(ctx context.Context, userID, deviceID int64, name string) error {
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		byName, err := castSoundRangeModeByDevice(ctx, queries, userID)
		if err != nil {
			return err
		}
		soundRangeMode, isKept := byName[name]
		if !isKept || !soundRangeMode.IsKnown() {
			return nil
		}
		onDevice := place{userID: userID, scope: scopeDevice, scopeID: deviceID, axis: axisSoundRangeMode}
		return service.set(ctx, queries, replacing, onDevice, soundRangeMode)
	})
	if err != nil {
		return fmt.Errorf("give user %d's Cast device %d its kept sound range: %w", userID, deviceID, err)
	}
	return nil
}

// castSoundRangeModeByDevice are the ranges a person's casts to Google Cast devices were left at, by the
// device's name: none until they choose one on a cast, and none where what is kept cannot be read.
func castSoundRangeModeByDevice(
	ctx context.Context, queries *sqlcgen.Queries, userID int64,
) (map[string]SoundRangeMode, error) {
	return byCastDeviceName[SoundRangeMode](ctx, queries, userID, axisCastSoundRangeModeByDevice)
}

// byCastDeviceName is what userID keeps at axis, a user-scope axis holding a choice of type Choice
// for each Google Cast device they cast to by its name (D602 §1, D850 §5): none until a choice is
// made on a cast, and none where what is kept cannot be read.
func byCastDeviceName[Choice any](
	ctx context.Context, queries *sqlcgen.Queries, userID int64, axis string,
) (map[string]Choice, error) {
	personal, err := queries.ListPreferencesAtScope(ctx, sqlcgen.ListPreferencesAtScopeParams{
		UserID: userID, Scope: scopeUser, ScopeID: 0,
	})
	if err != nil {
		return nil, fmt.Errorf("read user %d's preferences: %w", userID, err)
	}
	for _, preference := range personal {
		if preference.Axis != axis {
			continue
		}
		byName := map[string]Choice{}
		if strictjson.Unmarshal([]byte(preference.ValueJSON), &byName) == nil {
			return byName, nil
		}
	}
	return map[string]Choice{}, nil
}
