// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"context"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// A subtitle style (D616) is chosen for a film, or for a whole series when the file is an episode,
// kept at the work's scope where its subtitle language is (D658 §1); and a device has a default,
// kept at its scope as its sound range is (D658 §2). A playback is drawn in the work's, else the
// device's (the playback's startingChoices), else the client's own default, which only the client can
// say: Simple on a television (D658 §3). Neither is kept per file.

// IsKnown is whether style is one a person can choose: not none.
func (style SubtitleStyle) IsKnown() bool {
	switch style {
	case SubtitleStyleAutomatic, SubtitleStyleSimple, SubtitleStyleFull:
		return true
	case SubtitleStyleNone:
		return false
	}
	return false
}

// ErrNoSubtitleStyle is a style that is not one a person can choose (IsKnown).
var ErrNoSubtitleStyle = errors.New("no such subtitle style")

// storedSubtitleStyle is a kept style, none where what is kept is not one this build knows.
func storedSubtitleStyle(valueJSON string) SubtitleStyle {
	var style SubtitleStyle
	if strictjson.Unmarshal([]byte(valueJSON), &style) == nil && style.IsKnown() {
		return style
	}
	return SubtitleStyleNone
}

// ChooseSubtitleStyle keeps the style a person chose in a file for the file's work, its film or its
// series (D658 §1), which every file of the work is drawn in for them. It writes through queries, the
// caller's transaction, which found the file playable; a file of no work yet keeps nothing.
func (service *Service) ChooseSubtitleStyle(
	ctx context.Context, queries *sqlcgen.Queries, userID, fileID int64, style SubtitleStyle,
) error {
	if !style.IsKnown() {
		return fmt.Errorf("%w: %q", ErrNoSubtitleStyle, style)
	}
	workID, found, err := workOf(ctx, queries, fileID)
	if err != nil || !found {
		return err
	}
	inWork := place{userID: userID, scope: scopeItem, scopeID: workID, axis: axisSubtitleStyle}
	return service.set(ctx, queries, replacing, inWork, style)
}

// DeviceSubtitleStyle is a person's device's default style (DeviceSubtitleStyleOf).
func (service *Service) DeviceSubtitleStyle(ctx context.Context, userID, deviceID int64) (SubtitleStyle, error) {
	return service.DeviceSubtitleStyleOf(ctx, service.database.Read(), userID, deviceID)
}

// DeviceSubtitleStyleOf is the default style a person chose for their device (D658 §2), read through
// queries: none until they choose one on it, and for a session with no device (deviceID 0).
func (service *Service) DeviceSubtitleStyleOf(
	ctx context.Context, queries *sqlcgen.Queries, userID, deviceID int64,
) (SubtitleStyle, error) {
	if deviceID == 0 {
		return SubtitleStyleNone, nil
	}
	kept, err := queries.ListPreferencesAtScope(ctx, sqlcgen.ListPreferencesAtScopeParams{
		UserID: userID, Scope: scopeDevice, ScopeID: deviceID,
	})
	if err != nil {
		return SubtitleStyleNone, fmt.Errorf("read the preferences of user %d's device %d: %w", userID, deviceID, err)
	}
	for _, preference := range kept {
		if preference.Axis == axisSubtitleStyle {
			return storedSubtitleStyle(preference.ValueJSON), nil
		}
	}
	return SubtitleStyleNone, nil
}

// SetDeviceSubtitleStyle keeps a person's device's default style, for every film and series they
// chose none for (D658 §2).
func (service *Service) SetDeviceSubtitleStyle(
	ctx context.Context, userID, deviceID int64, style SubtitleStyle,
) error {
	if deviceID == 0 {
		return ErrNoDevice
	}
	if !style.IsKnown() {
		return fmt.Errorf("%w: %q", ErrNoSubtitleStyle, style)
	}
	onDevice := place{userID: userID, scope: scopeDevice, scopeID: deviceID, axis: axisSubtitleStyle}
	return service.setOnDevice(ctx, onDevice, style)
}
