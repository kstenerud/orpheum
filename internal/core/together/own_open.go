// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Watch Together is a device's own session opened to others (D841 §1, §3): Start opens the one of
// the device it is pressed on, what it plays playing on, and End closes it again (own_close.go), its
// device playing on alone. While open it is a party (isParty): its places, parts, links and host's
// management are found as any session's.

// openOwn opens deviceID's own session, host's, to others, with credential for the page that
// started it, which closing it takes back (credential.opened): the device's own stay. The caller
// holds the mutex.
func (hub *Hub) openOwn(ctx context.Context, host Person, deviceID int64, credential string) Opened {
	own := hub.ownSessionOf(ctx, host, deviceID)
	own.isOpen = true
	for _, each := range own.members {
		if each.isHost {
			each.addCredential(madeCredential{credential: credential, opened: true})
		}
	}
	own.touch(hub.clock.Now())
	own.logger.InfoContext(ctx, "own session: opened to others", slogx.EventKey, "ownSessionOpenedToOthers",
		sessionIDAttribute, own.id)
	return Opened{SessionID: own.id, MembershipCredential: credential}
}
