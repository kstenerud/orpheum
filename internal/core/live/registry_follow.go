// SPDX-License-Identifier: AGPL-3.0-or-later

package live

import "slices"

// A Watch Together part moved to another device takes along each cast of its account to an Orpheum
// receiver, which goes on from the device it moved to; a Google Cast cast, which another browser's
// page cannot work, ends (D867 §7). The registry says which may follow, and moves the ones that did.

// FollowingCastsOf is the casts of userID's that may follow a part of theirs moved to toDevice, by
// id, in order (D867 §7): each to an Orpheum receiver, not a Google Cast guest receiver, and not to
// toDevice itself, and only where isLocal says its receiver is on toDevice's network: a seat moved to a
// device elsewhere leaves a cast at home behind (D871 §5). None where toDevice sends a cast already: a
// device sends one cast at most (D337 §6).
func (registry *Registry) FollowingCastsOf(userID, toDevice int64, isLocal func(receiver int64) bool) []int64 {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	following := []int64{}
	owner := registry.people[userID]
	if owner == nil || owner.sentBy(toDevice) != nil {
		return following
	}
	for receiver, held := range owner.casts {
		if owner.guests[receiver] == nil && receiver != toDevice && isLocal(receiver) {
			following = append(following, held.ID)
		}
	}
	slices.Sort(following)
	return following
}

// SentFrom makes toDevice the sender of each of userID's casts in followed, which followed a part of
// theirs moved there (D867 §7): the device each was sent from is told it sends nothing now, and
// toDevice the cast it sends.
func (registry *Registry) SentFrom(userID, toDevice int64, followed []int64) {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	if owner == nil {
		return
	}
	for _, held := range owner.casts {
		if !slices.Contains(followed, held.ID) || held.SenderDeviceID == toDevice {
			continue
		}
		from := held.SenderDeviceID
		held.SenderDeviceID = toDevice
		registry.tellSending(owner, from)
	}
	registry.tellSending(owner, toDevice)
}
