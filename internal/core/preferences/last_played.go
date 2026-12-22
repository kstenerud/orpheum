// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"context"
	"fmt"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// axisLastPlayedHidden is a person's axis at the user scope: whether they hid their last thing played
// by the bar's ×, "true" until a playback of theirs first plays (D766 §5).
const axisLastPlayedHidden = "isLastPlayedHidden"

// hiddenValue is axisLastPlayedHidden's value while it is hidden; any other is shown.
const hiddenValue = "true"

// IsLastPlayedHidden is whether userID hid their last thing played and has played nothing since.
func (service *Service) IsLastPlayedHidden(ctx context.Context, userID int64) (bool, error) {
	personal, err := service.database.Read().ListPreferencesAtScope(ctx, sqlcgen.ListPreferencesAtScopeParams{
		UserID: userID, Scope: scopeUser, ScopeID: 0,
	})
	if err != nil {
		return false, fmt.Errorf("read user %d's preferences: %w", userID, err)
	}
	for _, preference := range personal {
		if preference.Axis == axisLastPlayedHidden {
			return preference.ValueJSON == hiddenValue, nil
		}
	}
	return false, nil
}

// HideLastPlayed keeps that userID hid their last thing played, on every device, until a playback of
// theirs first plays (ShowLastPlayed): a position the film they closed reports late does not bring it
// back, its playback having played before the hide (D766 §5).
func (service *Service) HideLastPlayed(ctx context.Context, userID int64) error {
	return service.keepLastPlayedHidden(ctx, userID, hiddenValue)
}

// ShowLastPlayed shows userID's last thing played again, as a playback of theirs first plays, and
// says whether it was hidden: only then is anything written, and their devices told.
func (service *Service) ShowLastPlayed(ctx context.Context, userID int64) (wasHidden bool, err error) {
	wasHidden, err = service.IsLastPlayedHidden(ctx, userID)
	if err != nil || !wasHidden {
		return false, err
	}
	return true, service.keepLastPlayedHidden(ctx, userID, "false")
}

// keepLastPlayedHidden keeps value as userID's axisLastPlayedHidden.
func (service *Service) keepLastPlayedHidden(ctx context.Context, userID int64, value string) error {
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return service.setRaw(ctx, queries, replacing,
			place{userID: userID, scope: scopeUser, axis: axisLastPlayedHidden}, value)
	})
	if err != nil {
		return fmt.Errorf("keep user %d's %s: %w", userID, axisLastPlayedHidden, err)
	}
	return nil
}
