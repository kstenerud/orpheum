// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"slices"
)

// A signed-in guest in a session holds one seat on the server: the one device they take part from
// (member.fromDevices), as their part is on it (D867 §14). Another of their signed-in devices takes the
// seat by GuestHere, and nothing else of Watch Together: starting a session (Open) and joining one by a
// link (Join), which would take the place from the seat or move it by link, are refused with
// ErrSeatElsewhere. The client's seat screen is the block for everything else; casting with the
// session and leaving it need the part's credential, which a device off the seat does not hold. A
// receiver of their cast is not a device here, and hosts and anyone out of a session are untouched.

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

// isSeatedOtherThan is whether the member is a guest whose part is on a device of theirs, its seat, and
// that device is not deviceID.
func (each *member) isSeatedOtherThan(deviceID int64) bool {
	return !each.isHost && each.holdsOwnCredential() && len(each.fromDevices) > 0 &&
		!slices.Contains(each.fromDevices, deviceID)
}
