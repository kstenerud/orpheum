// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"context"
	"encoding/hex"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/events"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// TellsSessionsEndedTo has every change that ends sessions tell topic which, once it is committed:
// a removed device, a sign-out here or elsewhere, a changed or reset password, a reset of the admin
// and a removed person alike (D621). Set at assembly; without it, nothing is told.
func (service *Service) TellsSessionsEndedTo(topic *events.Topic[events.SessionsEnded]) {
	service.sessionsEnded = topic
}

// tellSessionsEnded tells the sessions-ended topic of ended, made in the committed change's own
// transaction (sessionsEndedOf), so nothing it says can fail once the change is made: a sign-out or a
// new password that went through is never answered as one that did not. A value naming no session
// and no device tells nothing. The caller holds no lock.
func (service *Service) tellSessionsEnded(ctx context.Context, ended events.SessionsEnded) {
	if len(ended.SessionKeys) == 0 && len(ended.DevicesSignedOut) == 0 {
		return
	}
	service.sessionsEnded.Publish(ctx, ended)
}

// sessionsEndedOf is what to tell of userID's sessions whose grants' hashes are ended, read by
// queries in the change's transaction once they are revoked: the sessions named by their keys, and the
// devices signed out (events.SessionsEnded.DevicesSignedOut), removed, gone with them, and each device
// of the person's still listed that holds no live session (D879). None ended and none removed is
// nothing to tell, and reads nothing.
func (service *Service) sessionsEndedOf(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, ended [][]byte, removed ...int64,
) (events.SessionsEnded, error) {
	if len(ended) == 0 && len(removed) == 0 {
		return events.SessionsEnded{}, nil
	}
	signedOut, err := service.listedDevices(ctx, queries, userID, true)
	if err != nil {
		return events.SessionsEnded{}, err
	}
	return sessionsEndedNaming(userID, ended, append(removed, signedOut...)), nil
}

// sessionsEndedNaming is the value telling of userID's sessions whose grants' hashes are ended, by
// their keys, and of the devices signed out.
func sessionsEndedNaming(userID int64, ended [][]byte, devices []int64) events.SessionsEnded {
	keys := make([]string, 0, len(ended))
	for _, hash := range ended {
		keys = append(keys, hex.EncodeToString(hash))
	}
	return events.SessionsEnded{UserID: userID, SessionKeys: keys, DevicesSignedOut: devices}
}

// listedDevices are userID's devices still listed, by id, as queries reads them; isSignedOutOnly, only
// those holding no live session: signed out by a sign-out elsewhere, a changed password or a reset,
// or never signed in again (D879).
func (service *Service) listedDevices(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, isSignedOutOnly bool,
) ([]int64, error) {
	rows, err := queries.ListLiveDevicesOfUser(ctx, sqlcgen.ListLiveDevicesOfUserParams{
		UserID: &userID, Now: new(service.clock.Now().UnixMilli()),
	})
	if err != nil {
		return nil, fmt.Errorf("list user %d's devices: %w", userID, err)
	}
	var ids []int64
	for _, row := range rows {
		if !isSignedOutOnly || row.IsSignedIn == 0 {
			ids = append(ids, row.ID)
		}
	}
	return ids, nil
}
