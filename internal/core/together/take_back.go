// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"crypto/sha256"
	"slices"
)

// TakeBack moves a guest's place back to the device it moved away from, the one that says hello with
// credential, which the move cut off (cutOff): any device a place was taken from may take it back,
// signed in or not, and whoever holds it now (D870, amending D867 §13 and §14). As a link's move
// does (moveHere), it keeps the place's name and the control the host gave it, makes it signedIn's
// account's, or no account's where signedIn is nil, and tells the device it leaves that it moved
// away, which may take it back in turn. A person in another session is refused as a join is
// (InAnotherSessionError); a credential no place was taken from, a host's, or one of a session gone is
// ErrNoMember. The casts of signedIn's account in following follow the place here (D867 §7).
func (hub *Hub) TakeBack(
	ctx context.Context, credential string, signedIn *SignedIn, following []int64,
) (Joined, error) {
	person, deviceID := signedIn.personAndDevice()
	made, err := newCredential(hub.random)
	if err != nil {
		return Joined{}, err
	}
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	hash := sha256.Sum256([]byte(credential))
	place, taken := hub.takenFromBy(hash)
	if taken == nil {
		return Joined{}, ErrNoMember
	}
	if others := hub.placesOf(person, "", place.id); len(others) > 0 {
		return Joined{}, refusalFor(others[0])
	}
	place.touch(hub.clock.Now())
	ended, followed := hub.moveHere(place, taken, made, person, deviceID, following)
	taken.takenFrom = slices.DeleteFunc(taken.takenFrom, func(each [sha256.Size]byte) bool { return each == hash })
	moved := hub.castsGoAlong(deviceID)
	place.sendRoster()
	hub.linksChanged()
	return Joined{
		SessionID: place.id, MemberID: taken.id, MembershipCredential: made.credential, Locator: made.locator,
		CastsMoved: moved, CastsEnded: ended, CastsFollowed: followed,
	}, nil
}

// takenFromBy is the session and guest whose place moved away from the device whose credential's hash
// is hash, in a session still going; nil for none. The caller holds the mutex.
func (hub *Hub) takenFromBy(hash [sha256.Size]byte) (*session, *member) {
	for _, each := range hub.sessions {
		if !each.isParty() {
			continue
		}
		for _, candidate := range each.members {
			if !candidate.isHost && slices.Contains(candidate.takenFrom, hash) {
				return each, candidate
			}
		}
	}
	return nil, nil
}
