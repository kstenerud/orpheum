// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"slices"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// closeOwn closes closed, a device's own session opened to others, rather than ending it (D841 §1):
// every member but its host is taken out, told the host ended it, their casts let go; every link
// ends; each device that came by a credential its opening gave is told the host ended it, and those
// credentials admit nothing more; and the parts are told it is no longer Watch Together. The host's
// devices by the device's own credentials, and their casts, play on in it alone. It never ends the
// session. The caller holds the mutex.
func (hub *Hub) closeOwn(ctx context.Context, closed *session) {
	now := hub.clock.Now()
	hub.partsEnded = append(hub.partsEnded, closed.partsGone()...)
	for _, each := range closed.members {
		if each.isHost {
			each.takeOpenedBack()
			hub.admittedGoHome(closed, each)
			continue
		}
		hub.castsLeave(closed, each, CastSessionEnded)
		closed.remove(now, each, "hostEnded")
	}
	for id := range closed.links {
		closed.endLink(id)
	}
	closed.isOpen, closed.toldParts = false, nil
	closed.touch(now)
	closed.leaderStillHere(now, false, goneRemoved)
	closed.sendRoster()
	closed.logger.InfoContext(ctx, "own session: closed to others", slogx.EventKey, "ownSessionClosedToOthers",
		sessionIDAttribute, closed.id)
}

// takeOpenedBack takes back the host's credentials an own session's opening gave (credential.isFromOpening),
// each device that said hello by one told the host ended it.
func (each *member) takeOpenedBack() {
	opened := map[[32]byte]bool{}
	for _, held := range each.credentials {
		if held.isFromOpening {
			opened[held.hash] = true
		}
	}
	for id, attached := range each.devices {
		if opened[attached.credentialHash] {
			attached.send(Outbound{Type: MessageEnded, Reason: "hostEnded"})
			delete(each.devices, id)
		}
	}
	each.credentials = slices.DeleteFunc(each.credentials, func(held credential) bool { return held.isFromOpening })
}
