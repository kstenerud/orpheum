// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/platform/randbytes"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Every signed-in device with a registered id runs a play session of its own, which it plays alone
// through (D771 §1, D829 §1–2): found again by that id (D771 §8), so a page loaded again or a
// connection made again has it back, and no party until Start opens it to others (own_open.go, D841
// §1): no place, part or membership of its person's, and no host's management, finds it (isParty).
// Two tabs of one browser are one device and share it (D829 §3). It ends by the idle end alone (D829
// §4).

// ErrNoOwnDevice is OpenOwn asked for a device with no registered id: only a signed-in device has a
// session of its own (D829 §2).
var ErrNoOwnDevice = errors.New("a session of its own is a registered device's alone")

// OpenOwn is deviceID's own session, hosted by owner, with a new credential for the device that
// asks: the one it has while it lasts, else one opened, nothing playing. A device whose session is
// another person's, the device since signed in as someone else, has that one ended and a new one
// opened. Opening it is something its member does: it is not idle (D346). ErrOwnSuspended while the
// device takes part in another's session (D842 §2).
func (hub *Hub) OpenOwn(ctx context.Context, owner Person, deviceID int64) (Opened, error) {
	if deviceID == 0 {
		return Opened{}, ErrNoOwnDevice
	}
	credential, err := randbytes.Base64URLSecret(hub.random, secretBytes)
	if err != nil {
		return Opened{}, fmt.Errorf("make an own session's credential: %w", err)
	}
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	if held, found := hub.sessions[hub.own[deviceID]]; found && hub.isSuspended(held) {
		return Opened{}, ErrOwnSuspended
	}
	own := hub.ownSessionOf(owner, deviceID)
	for _, each := range own.members {
		if each.isHost {
			each.addCredential(madeCredential{credential: credential})
		}
	}
	own.touch(hub.clock.Now())
	return Opened{SessionID: own.id, MembershipCredential: credential}, nil
}

// ownSessionOf is deviceID's own session, owner's: the one it has, else one opened. The caller holds
// the mutex.
func (hub *Hub) ownSessionOf(owner Person, deviceID int64) *session {
	if held, found := hub.sessions[hub.own[deviceID]]; found && held.ownDevice == deviceID {
		if held.hostUserID == owner.UserID {
			return held
		}
		held.logger.Info("own session: ended, its device signed in as another",
			slogx.EventKey, "ownSessionEndedOtherPerson", sessionIDAttribute, held.id)
		hub.endSession(held, "ended")
	}
	hub.lastID++
	now := hub.clock.Now()
	opened := &session{
		id: hub.lastID, hostUserID: owner.UserID, ownDevice: deviceID, links: map[int64]*link{},
		members: map[int64]*member{}, group: group{state: GroupIdle, rate: 1, at: now},
		logger:          hub.logger.With("ownSession", true), // D829 §10
		snapSeeksBeyond: StartingSnapSeeksBeyond, lastActiveAt: now,
	}
	hub.lastID++
	ownerPerson := owner
	opened.admit(&member{
		id: hub.lastID, name: owner.Name, isHost: true, person: &ownerPerson, devices: map[int64]*device{},
	}, opened.nextJoinOrder())
	hub.sessions[opened.id] = opened
	hub.own[deviceID] = opened.id
	opened.logger.Info("own session: opened", slogx.EventKey, "ownSessionOpened",
		sessionIDAttribute, opened.id)
	return opened
}

// forgetOwn lets go of ended's device's hold on it, if it is a device's own. The caller holds the
// mutex.
func (hub *Hub) forgetOwn(ended *session) {
	if ended.ownDevice != 0 && hub.own[ended.ownDevice] == ended.id {
		delete(hub.own, ended.ownDevice)
	}
}
