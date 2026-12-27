// SPDX-License-Identifier: AGPL-3.0-or-later

package live

// TellTogetherChanged tells every connection of userID that their part in a Watch Together session
// changed (MessageTogether): the hub's OnPartChanged, whatever path changed it.
func (registry *Registry) TellTogetherChanged(userID int64) {
	registry.tellEveryConnection(userID, MessageTogether)
}

// TellPlayingChanged tells every connection of userID that what a device of theirs plays changed
// (MessagePlaying): the hub's OnPlayingChanged, whatever path changed it (D872 §1).
func (registry *Registry) TellPlayingChanged(userID int64) {
	registry.tellEveryConnection(userID, MessagePlaying)
}

// TellDevicesChanged tells every connection of userID that a device of theirs changed
// (MessageDevicesChanged): the API's change of a device, whichever device asked it.
func (registry *Registry) TellDevicesChanged(userID int64) {
	registry.tellEveryConnection(userID, MessageDevicesChanged)
}

// tellEveryConnection sends every connection of userID a bare message of kind.
func (registry *Registry) tellEveryConnection(userID int64, kind MessageType) {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	if owner == nil {
		return
	}
	for _, each := range owner.connections {
		each.send(Outbound{Type: kind})
	}
}
