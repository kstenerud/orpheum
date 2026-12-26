// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"slices"
)

// A signed-in guest in a session holds one seat on the server: the one device they take part from
// (member.fromDevices), as their part is on it (D867 §14). Another of their signed-in devices takes the
// seat by GuestHere, or by a link's join whose one question, moving the place here or leaving the
// session it is in, the person answered (D869). Starting a session (Open), and a join that would keep
// the seat elsewhere, are refused with ErrSeatElsewhere. The client's seat screen is the block for
// everything else; casting with the session and leaving it need the part's credential, which a device
// off the seat does not hold. A receiver of their cast is not a device here, and hosts and anyone out
// of a session are untouched.

// ErrSeatElsewhere is Watch Together asked of a signed-in guest's device other than the one their
// part is on, their seat, which it takes first (GuestHere, D867 §14).
var ErrSeatElsewhere = errors.New("your place in Watch Together is on another of your devices; use it here first")

// isSeatedElsewhere is whether person, signed in, is a guest whose part is on a device of theirs other
// than deviceID; false for nobody, and for a device not registered, 0, which no seat can be. The
// caller holds the mutex.
func (hub *Hub) isSeatedElsewhere(person *Person, deviceID int64) bool {
	if person == nil || deviceID == 0 {
		return false
	}
	return slices.ContainsFunc(hub.placesOf(person, "", 0), func(held place) bool {
		return held.as.isSeatedOtherThan(deviceID)
	})
}

// isSeatKeptElsewhere is whether a join into joining from deviceID would leave person's seat on
// another device: their part seated elsewhere is neither the place the link moves here, moving, nor
// in another session, which the join has been told to leave (D869). The caller holds the mutex.
func (hub *Hub) isSeatKeptElsewhere(person *Person, deviceID int64, joining *session, moving *member) bool {
	if person == nil || deviceID == 0 {
		return false
	}
	return slices.ContainsFunc(hub.placesOf(person, "", 0), func(held place) bool {
		return held.in == joining && held.as != moving && held.as.isSeatedOtherThan(deviceID)
	})
}

// isSeatedOtherThan is whether the member is a guest whose part is on a device of theirs, its seat, and
// that device is not deviceID.
func (each *member) isSeatedOtherThan(deviceID int64) bool {
	return !each.isHost && each.holdsOwnCredential() && len(each.fromDevices) > 0 &&
		!slices.Contains(each.fromDevices, deviceID)
}
