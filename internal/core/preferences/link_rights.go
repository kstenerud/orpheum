// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"context"
	"fmt"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// The rights a host last gave a Watch Together link are kept for their account, each right on its
// own axis at the user scope, and the next link they make starts with them: none until they make one
// (D740 §3). Each right is kept apart so that one an invite could not offer leaves the kept one as it
// was.

// The person's axes at the user scope: whether the last link they made gave each right.
const (
	axisLinkCanPlayPause = "link_can_play_pause"
	axisLinkCanSeek      = "link_can_seek"
	axisLinkCanNext      = "link_can_next"
)

// LinkRights are what a Watch Together link lets its guest do to playback: play and pause, change
// the position, and put on the next or previous episode. As a mask, each is whether an invite
// offered the host that right to give or withhold.
type LinkRights struct {
	CanPlayPause bool
	CanSeek      bool
	CanNext      bool
}

// LinkRights are the rights the last link userID made gave, which their next starts with: each off
// until a link they made was offered it (D740 §3).
func (service *Service) LinkRights(ctx context.Context, userID int64) (LinkRights, error) {
	kept, err := service.database.Read().ListPreferencesAtScope(ctx, sqlcgen.ListPreferencesAtScopeParams{
		UserID: userID, Scope: scopeUser, ScopeID: 0,
	})
	if err != nil {
		return LinkRights{}, fmt.Errorf("read the link rights user %d last gave: %w", userID, err)
	}
	var rights LinkRights
	for _, preference := range kept {
		switch preference.Axis {
		case axisLinkCanPlayPause:
			rights.CanPlayPause = preference.ValueJSON == valueTrue
		case axisLinkCanSeek:
			rights.CanSeek = preference.ValueJSON == valueTrue
		case axisLinkCanNext:
			rights.CanNext = preference.ValueJSON == valueTrue
		}
	}
	return rights, nil
}

// KeepLinkRights keeps, for userID's next link, the rights a link they made gave: each right its
// invite offered, as it was given; one it did not offer stays as it was kept (D740 §3).
func (service *Service) KeepLinkRights(ctx context.Context, userID int64, given, offered LinkRights) error {
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		for _, right := range []struct {
			axis               string
			isOffered, isGiven bool
		}{
			{axisLinkCanPlayPause, offered.CanPlayPause, given.CanPlayPause},
			{axisLinkCanSeek, offered.CanSeek, given.CanSeek},
			{axisLinkCanNext, offered.CanNext, given.CanNext},
		} {
			if !right.isOffered {
				continue
			}
			value := valueFalse
			if right.isGiven {
				value = valueTrue
			}
			at := place{userID: userID, scope: scopeUser, axis: right.axis}
			if err := service.setRaw(ctx, queries, replacing, at, value); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("keep the link rights user %d gave: %w", userID, err)
	}
	return nil
}
