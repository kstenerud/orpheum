// SPDX-License-Identifier: AGPL-3.0-or-later

package live

import "slices"

// A Watch Together part moved to another device takes along each cast of its account, which goes on
// from the device it moved to (D867 §7): to an Orpheum receiver, and to a Google Cast device's guest
// receiver, which plays from the core on its own connection and plays on with its sender gone (D871
// §6, D873 §4). The registry says which may follow, and moves the ones that did.

// FollowingCastsOf is the casts of userID's that may follow a part of theirs moved to toDevice, by
// id, in order, as FollowableCastsOf says, but none where toDevice sends a cast already: a device
// sends one cast at most (D337 §6), so a join from a device that casts keeps its own cast alone.
func (registry *Registry) FollowingCastsOf(userID, toDevice int64, isLocal func(receiver int64) bool) []int64 {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	if owner == nil || owner.sentBy(toDevice) != nil {
		return []int64{}
	}
	return owner.followable(toDevice, isLocal)
}

// FollowableCastsOf is the casts of userID's that could follow a part of theirs moved to toDevice
// were toDevice's own casts ended first, by id, in order (D867 §7, D871 §6, D875 §7 items 2 and 7):
// each neither sent from toDevice nor to it, and only where isLocal says its receiver is on
// toDevice's network: a seat moved to a device elsewhere leaves a cast at home behind (D871 §5). A
// take over ends the asking device's casts before the move, so one it sends does not stop another
// from following, nor from reading as one that can.
func (registry *Registry) FollowableCastsOf(userID, toDevice int64, isLocal func(receiver int64) bool) []int64 {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	if owner == nil {
		return []int64{}
	}
	return owner.followable(toDevice, isLocal)
}

// followable is FollowableCastsOf's answer for owner. The caller holds the mutex.
func (owner *person) followable(toDevice int64, isLocal func(receiver int64) bool) []int64 {
	following := []int64{}
	for receiver, held := range owner.casts {
		if receiver != toDevice && held.SenderDeviceID != toDevice && isLocal(receiver) {
			following = append(following, held.ID)
		}
	}
	slices.Sort(following)
	return following
}

// SentFrom makes toDevice the sender of each of userID's casts in followed, which followed a part of
// theirs moved there (D867 §7): the device each was sent from is told it sends nothing now, and that
// the cast went on from another device (MovedOn), so a page holding its Google Cast session leaves it
// without stopping the receiver (D871 §6); and toDevice is told the cast it sends.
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
		left := registry.sendingMessage(owner, from)
		left.MovedOn = &MovedCast{CastID: held.ID}
		registry.tellDevice(owner, from, left)
	}
	registry.tellSending(owner, toDevice)
}
