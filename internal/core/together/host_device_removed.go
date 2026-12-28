// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// DevicesRemoved ends each Watch Together session hosted on one of removed, devices of userID's gone
// from their list, signed out on itself among them: every device in it is told the host ended it, as
// when the host ends it (D877), rather than staying hosted on a device that no longer is. A device's
// own session not opened to others is left to its idle end; one hosted on another device is untouched.
func (hub *Hub) DevicesRemoved(ctx context.Context, userID int64, removed []int64) {
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	for _, deviceID := range removed {
		hosted, found := hub.sessions[hub.own[deviceID]]
		if !found || hosted.ownDevice != deviceID || hosted.hostUserID != userID || !hosted.isParty() {
			continue
		}
		hosted.logger.InfoContext(ctx, "watch together: ended, the device hosting it removed",
			slogx.EventKey, "togetherEndedHostDeviceRemoved", sessionIDAttribute, hosted.id, "deviceId", deviceID)
		hub.endSession(hosted, "hostEnded")
	}
}
