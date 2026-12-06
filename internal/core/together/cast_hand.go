// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"crypto/sha256"
	"crypto/subtle"
	"fmt"

	"github.com/kstenerud/orpheum/internal/platform/randbytes"
)

// CastHand is a credential for a cast's device and the session the cast is in, which it was made
// for or kept in: what the live registry hands a cast's receiver and keeps with the cast it holds.
// Credential is a secret: never logged.
type CastHand struct {
	Credential string
	CastSession
}

// HandCast is what to hand a device of the cast castID that userID cast, its receiver come back or
// handed it again, given kept, the hand it was handed last (the zero CastHand for none): kept's
// credential while the cast is still in the session it was made for and the cast still admits it,
// else a new one, each with the session the cast is in now. A receiver tells a move by the session,
// and a credential new at every hand had the hub keep only a cast's newest few, its receiver's
// pushed out by its remote's (the Chromecast on production, v0.8.26). A cast alone whose person is
// now in a Watch Together session moves into their part first, its own session let go, its devices
// to say hello again by the credential handed them (D555 §2), so the session is read after any move:
// a cast joining, leaving or starting a Watch Together session is handed a new credential (§7).
func (hub *Hub) HandCast(castID, userID int64, kept CastHand) (CastHand, error) {
	made, err := randbytes.Base64URLSecret(hub.random, secretBytes)
	if err != nil {
		return CastHand{}, fmt.Errorf("make a cast's credential: %w", err)
	}
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	place, err := hub.castOf(castID, userID)
	if err != nil {
		return CastHand{}, err
	}
	if place.cast.isOwn && hub.moveIntoPart(place.cast) {
		place.where, place.caster = hub.castersPart(place.cast)
	}
	now := place.session()
	if kept.Credential != "" && kept.SessionID == now.SessionID &&
		place.caster.admitsForCast(sha256.Sum256([]byte(kept.Credential)), castID) {
		return CastHand{Credential: kept.Credential, CastSession: now}, nil
	}
	place.caster.addCastPart(made, castID)
	return CastHand{Credential: made, CastSession: now}, nil
}

// CastCredential is a new credential for the cast castID that userID cast, as for a page that keeps
// none: HandCast with nothing kept.
func (hub *Hub) CastCredential(castID, userID int64) (string, error) {
	hand, err := hub.HandCast(castID, userID, CastHand{})
	return hand.Credential, err
}

// admitsForCast is whether a credential whose hash is hash is one the member keeps for the cast
// castID.
func (each *member) admitsForCast(hash [sha256.Size]byte, castID int64) bool {
	isAdmitted := false
	for _, kept := range each.credentials {
		isAdmitted = kept.castID == castID && subtle.ConstantTimeCompare(kept.hash[:], hash[:]) == 1 || isAdmitted
	}
	return isAdmitted
}
