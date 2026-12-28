// SPDX-License-Identifier: AGPL-3.0-or-later

package live

import (
	"slices"
)

// The devices of a person the registry holds: which are connected, in front and receiving, and the
// devices message that lists them.

// isGrantedGuestConnected is whether deviceID is a guest receiver a traded grant made, a Google Cast
// device's receiver (D465 §1), with a live connection open: one another sender took has closed its
// connection at the takeover (D686 §1).
func (owner *person) isGrantedGuestConnected(deviceID int64) bool {
	receiving := owner.guests[deviceID]
	return receiving != nil && !receiving.isByCode && owner.isConnected(deviceID)
}

// isConnected is whether any connection of deviceID is open.
func (owner *person) isConnected(deviceID int64) bool {
	for _, each := range owner.connections {
		if each.deviceID == deviceID {
			return true
		}
	}
	return false
}

// isInFront is whether any connection of deviceID has its tab in front.
func (owner *person) isInFront(deviceID int64) bool {
	return owner.frontOf(deviceID) != nil
}

// frontOf is deviceID's connection whose tab came to the front last, of those in front now; nil for
// none (D338 §2).
func (owner *person) frontOf(deviceID int64) *connection {
	var front *connection
	for _, each := range owner.connections {
		if each.deviceID == deviceID && each.frontSince != 0 && (front == nil || each.frontSince > front.frontSince) {
			front = each
		}
	}
	return front
}

// connectedDevices is the person's devices with a connection open, by id, in order, guest receivers
// left out, as no device of theirs to show (D465 §1).
func (owner *person) connectedDevices() []int64 {
	devices := map[int64]bool{}
	for _, each := range owner.connections {
		devices[each.deviceID] = owner.guests[each.deviceID] == nil
	}
	return listed(devices)
}

// devicesInFront is the person's devices with a tab in front, by id, in order, guest receivers left
// out.
func (owner *person) devicesInFront() []int64 {
	devices := map[int64]bool{}
	for _, each := range owner.connections {
		if each.frontSince != 0 {
			devices[each.deviceID] = owner.guests[each.deviceID] == nil
		}
	}
	return listed(devices)
}

// devicesReceiving is the person's devices that receive a cast now, by id, in order, guest
// receivers left out.
func (owner *person) devicesReceiving() []int64 {
	devices := map[int64]bool{}
	for deviceID := range owner.casts {
		devices[deviceID] = owner.guests[deviceID] == nil
	}
	return listed(devices)
}

// listed is the devices marked true, by id, in order.
func listed(devices map[int64]bool) []int64 {
	ids := []int64{}
	for deviceID, isListed := range devices {
		if isListed {
			ids = append(ids, deviceID)
		}
	}
	slices.Sort(ids)
	return ids
}

// devicesMessage is the devices message of the person's connected devices now, those in front, and
// those receiving a cast.
func (owner *person) devicesMessage() Outbound {
	return Outbound{
		Type: MessageDevices, DeviceIDs: owner.connectedDevices(), InFrontDeviceIDs: owner.devicesInFront(),
		ReceivingDeviceIDs: owner.devicesReceiving(),
	}
}

// tellDevices tells every connection of the person their connected devices now, those in front and
// those receiving.
func (owner *person) tellDevices() {
	message := owner.devicesMessage()
	for _, each := range owner.connections {
		each.send(message)
	}
}
