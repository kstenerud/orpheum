// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import "slices"

// HostedHere is what Host here made: the asking device's credential, the casts it ended as the
// session moved to that device, and the casts it took along as the device was admitted instead.
type HostedHere struct {
	Credential string
	Ended      []EndedCast
	CastsMoved []int64
}

// admitHere admits the host's device deviceID into opened, their device's own session opened to
// others, beside the devices already in it (D842 §1): a person has one open session, so Host here
// on another device of theirs joins it, and moves nothing; no device of theirs is cut off and no cast
// ends. The device takes part here (member.fromDevices), its own session suspended meanwhile, and
// its casts at home come along, as at a join (castsGoAlong). It returns the casts moved. The caller
// holds the mutex.
func (hub *Hub) admitHere(opened *session, host *member, made madeCredential, deviceID int64) []int64 {
	host.addCredential(made)
	if deviceID != 0 && deviceID != opened.ownDevice && !slices.Contains(host.fromDevices, deviceID) {
		host.fromDevices = append(host.fromDevices, deviceID)
	}
	moved := hub.castsGoAlong(deviceID)
	opened.touch(hub.clock.Now())
	opened.sendRoster()
	return moved
}

// admittedGoHome ends the parts of the devices Host here admitted into closed, as it closes
// (closeOwn): each takes part in its own session again, and each cast sent from one goes home to it,
// playing on (moveCastHome), as a guest's does at a leave. The caller holds the mutex.
func (hub *Hub) admittedGoHome(closed *session, host *member) {
	admitted := host.fromDevices
	host.fromDevices = nil
	for _, each := range hub.casts {
		if each.sessionID == closed.id && each.memberID == host.id && slices.Contains(admitted, each.senderDevice) {
			hub.moveCastHome(each)
		}
	}
}
