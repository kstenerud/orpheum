// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// DevicesSignedOut ends each Watch Together session hosted on one of signedOut, devices of userID's
// holding no sign-in any more, however it ended (auth's events.SessionsEnded): every device in it is
// told the host ended it, as when the host ends it (D877, D879), rather than staying hosted on a
// device that can no longer lead it. A device's own session not opened to others is left to its idle
// end; one hosted on another device is untouched.
func (hub *Hub) DevicesSignedOut(ctx context.Context, userID int64, signedOut []int64) {
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	for _, deviceID := range signedOut {
		hosted, found := hub.sessions[hub.own[deviceID]]
		if !found || hosted.ownDevice != deviceID || hosted.hostUserID != userID || !hosted.isParty() {
			continue
		}
		hosted.logger.InfoContext(ctx, "watch together: ended, the device hosting it signed out",
			slogx.EventKey, "togetherEndedHostDeviceSignedOut", sessionIDAttribute, hosted.id, "deviceId", deviceID)
		hub.endSession(hosted, "hostEnded")
	}
}
