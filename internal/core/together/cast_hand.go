// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"crypto/sha256"
	"crypto/subtle"
	"fmt"
	"slices"

	"github.com/kstenerud/orpheum/internal/platform/randbytes"
)

// CastHand is a credential for a cast's device and the session the cast is in, which it was made
// for or kept in: what the live registry hands a cast's receiver and keeps with the cast it holds.
// Credential is a secret: never logged.
type CastHand struct {
	Credential string
	CastSession
}

// HandCast is what to hand deviceID, a device of the cast castID that userID cast, its receiver come
// back or handed it again, given kept, the hand it was handed last (the zero CastHand for none):
// kept's credential while the cast is still in the session it was made for and the cast still admits
// it as deviceID's, else a new one, deviceID's (D871 §10), each with the session the cast is in now.
// A receiver tells a move by the session, and a credential new at every hand had the hub keep only a
// cast's newest few, its receiver's pushed out by its remote's (the Chromecast on production,
// v0.8.26). A cast alone whose person is now in a Watch Together session moves into their part first,
// its own session let go, its devices to say hello again by the credential handed them (D555 §2), so
// the session is read after any move: a cast joining, leaving or starting a Watch Together session is
// handed a new credential (§7).
func (hub *Hub) HandCast(castID, userID, deviceID int64, kept CastHand) (CastHand, error) {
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
	now := place.session()
	if kept.Credential != "" && kept.SessionID == now.SessionID &&
		place.caster.admitsForCast(sha256.Sum256([]byte(kept.Credential)), castID, deviceID) {
		return CastHand{Credential: kept.Credential, CastSession: now}, nil
	}
	place.caster.addCastPart(made, castID, deviceID)
	return CastHand{Credential: made, CastSession: now}, nil
}

// CastCredential is a new credential for the cast castID that userID cast, as for a page that keeps
// none, on no device known: HandCast with nothing kept.
func (hub *Hub) CastCredential(castID, userID int64) (string, error) {
	hand, err := hub.HandCast(castID, userID, 0, CastHand{})
	return hand.Credential, err
}

// admitsForCast is whether a credential whose hash is hash is one the member keeps for the cast
// castID, handed to deviceID.
func (each *member) admitsForCast(hash [sha256.Size]byte, castID, deviceID int64) bool {
	isAdmitted := false
	for _, kept := range each.credentials {
		isAdmitted = kept.castID == castID && kept.deviceID == deviceID &&
			subtle.ConstantTimeCompare(kept.hash[:], hash[:]) == 1 || isAdmitted
	}
	return isAdmitted
}

// letGoOfCast takes back the credentials of the cast castID handed to fromDevice, as the seat that
// lent it moves to toDevice, and tells each device that said hello by one that its place moved away
// to the device named toName: the device a seat leaves stops controlling the cast it lent, which the
// new holder controls from now (D871 §10), and says which device took it (D872 §5). Nothing where the
// seat stays on fromDevice, or fromDevice is unknown. The caller holds the mutex.
func (each *member) letGoOfCast(castID, fromDevice, toDevice int64, toName string) {
	if fromDevice == 0 || fromDevice == toDevice {
		return
	}
	isLetGo := func(kept credential) bool { return kept.castID == castID && kept.deviceID == fromDevice }
	for id, attached := range each.devices {
		for _, kept := range each.credentials {
			if isLetGo(kept) && attached.credentialHash == kept.hash {
				attached.send(Outbound{Type: MessageEnded, Reason: CastMovedAway, Device: toName})
				delete(each.devices, id)
			}
		}
	}
	each.credentials = slices.DeleteFunc(each.credentials, isLetGo)
}
