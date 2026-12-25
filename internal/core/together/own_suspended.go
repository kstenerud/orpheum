// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"crypto/sha256"
	"errors"
	"slices"
)

// A device takes part in one session at a time (D771 §2, §3): its own, or another's it joined from
// it, its own suspended meanwhile (D842 §2): not ended by its idle end, and not handed to the
// device's tabs, whose film plays alone until it is back. Nothing records the suspension: an own
// session is suspended while a Watch Together session holds a member that joined from its device
// (member.fromDevices), so every way a part ends (a leave, an eject, a session's end or close, a place
// taken over) clears it with the member. The device's casts at home go along with it at the join
// (castsGoAlong), and come home as its part ends (castsLeave). Showing its film paused where it stood
// as the device comes back is D771's step 4.

// ErrOwnSuspended is OpenOwn asked for a device that takes part in another's Watch Together session
// now, its own suspended (D842 §2).
var ErrOwnSuspended = errors.New("the device's own session is suspended while it takes part in another's")

// isSuspended is whether own, a device's own session, is suspended: its device takes part in another
// Watch Together session, joined from it. The caller holds the mutex.
func (hub *Hub) isSuspended(own *session) bool {
	if own.ownDevice == 0 {
		return false
	}
	for _, each := range hub.sessions {
		if each.id == own.id || !each.isParty() {
			continue
		}
		for _, candidate := range each.members {
			if slices.Contains(candidate.fromDevices, own.ownDevice) {
				return true
			}
		}
	}
	return false
}

// isFrom is whether deviceID takes part in the session as candidate: the host's, its own device's
// session, or a guest's joined from it (D771 §2). The caller holds the mutex.
func (current *session) isFrom(candidate *member, deviceID int64) bool {
	if deviceID == 0 {
		return false
	}
	return (candidate.isHost && current.ownDevice == deviceID) || slices.Contains(candidate.fromDevices, deviceID)
}

// partOfCast is the part the cast is to play in: for a guest's page, the part the membership it
// holds names (held, D555 §2); else the Watch Together part its sender device takes part in, its own
// session opened or another's joined from it (D771 §2); else a party the person hosts, opened from no
// device. None at home, not opened. The caller holds the mutex.
func (hub *Hub) partOfCast(into *casting) (place, bool) {
	places := hub.placesOf(&Person{UserID: into.userID}, into.held, 0)
	if into.held != "" {
		heldHash := sha256.Sum256([]byte(into.held))
		for _, each := range places {
			if each.as.admits(heldHash) {
				return each, true
			}
		}
	}
	for _, each := range places {
		if each.in.isFrom(each.as, into.senderDevice) {
			return each, true
		}
	}
	// A session opened from no registered device has no device to match: its host's casts play in
	// it, as before a device had a session of its own.
	for _, each := range places {
		if each.as.isHost && each.in.ownDevice == 0 {
			return each, true
		}
	}
	return place{}, false
}

// castsGoAlong moves each cast at home sent from deviceID into the part the device takes in the Watch
// Together session it joined, as it joins (D771 §2): the castee goes where its device goes, at the
// join, not once a page of theirs comes back; a cast from another device of the person's stays home.
// It returns the casts moved. The caller holds the mutex.
func (hub *Hub) castsGoAlong(deviceID int64) []int64 {
	var moved []int64
	for _, each := range hub.casts {
		if deviceID != 0 && each.senderDevice == deviceID && each.isInOwnSession && hub.moveIntoPart(each) {
			moved = append(moved, each.id)
		}
	}
	// One moved home as its device left another session for this one is in this one now: the join
	// hands it, and nothing weighs its film as a cast at home.
	hub.movedToTell = slices.DeleteFunc(hub.movedToTell, func(told EndedCast) bool {
		return slices.Contains(moved, told.CastID)
	})
	slices.Sort(moved)
	return moved
}

// devicesOf is the one device deviceID as a member's fromDevices; none for 0, no registered device.
func devicesOf(deviceID int64) []int64 {
	if deviceID == 0 {
		return nil
	}
	return []int64{deviceID}
}

// personAndDevice is the person signed in and their device; nil and 0 for no sign-in.
func (signedIn *SignedIn) personAndDevice() (*Person, int64) {
	if signedIn == nil {
		return nil, 0
	}
	person := signedIn.Person
	return &person, signedIn.DeviceID
}
