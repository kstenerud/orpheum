// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// deviceSettingsNow are the settings the core keeps for the device asking (D493): how far it moves
// its sound from its picture.
type deviceSettingsNow struct {
	soundOffsetMs int64
}

// deviceSettings are a person's device's settings; none when there is no device, as for a Watch
// Together viewer, or none the person has.
func (service *Service) deviceSettings(ctx context.Context, userID, deviceID int64) (deviceSettingsNow, error) {
	if deviceID == 0 {
		return deviceSettingsNow{}, nil
	}
	device, err := store.OrNotFound(service.database.Read().GetLiveDeviceOfUser(ctx, sqlcgen.GetLiveDeviceOfUserParams{
		ID: deviceID, UserID: &userID,
	}))
	if errors.Is(err, store.ErrNotFound) {
		return deviceSettingsNow{}, nil
	}
	if err != nil {
		return deviceSettingsNow{}, fmt.Errorf("read device %d: %w", deviceID, err)
	}
	return deviceSettingsNow{soundOffsetMs: device.SoundOffsetMs}, nil
}

// onDevice is what a start takes from the device it is for, read from the core's own record of it
// (D493): its sound offset, the cap it plays under, which chooses the delivery the request prefers,
// whether it gave the film's own picture up (D266), and the range it plays sound at (D336 §2, §5).
func (service *Service) onDevice(
	ctx context.Context, userID int64, request *Request, probe nodeproto.Probe, fileID int64,
) (Started, bool, error) {
	device, err := service.deviceSettings(ctx, userID, request.DeviceID)
	if err != nil {
		return Started{}, false, err
	}
	soundRangeMode, err := service.preferences.SoundRangeModeOf(ctx, service.database.Read(), userID, request.DeviceID)
	if err != nil {
		return Started{}, false, err
	}
	capKbps, err := service.dataCapOf(ctx, userID, *request)
	if err != nil {
		return Started{}, false, err
	}
	started := Started{
		SoundOffsetMs: device.soundOffsetMs, DataCapKbps: capKbps,
		FileBitRateKbps: probe.Format.BitRateBps / 1000, SoundRangeMode: soundRangeMode,
	}
	request.PreferredDelivery = deliveryUnderCap(request.PreferredDelivery, started.DataCapKbps,
		probe.Format.BitRateBps/1000)
	isOwnPictureUnplayable, err := service.isOwnPictureUnplayable(ctx, *request, fileID)
	if err != nil {
		return Started{}, false, err
	}
	return started, isOwnPictureUnplayable, nil
}

// dataCapOf is the cap a start plays under (D769): its person's quality for limited networks where
// its player says it is on a limited network, 0 for none where they chose no limit, and none on a
// network not limited.
func (service *Service) dataCapOf(ctx context.Context, userID int64, request Request) (int64, error) {
	if !request.IsNetworkLimited {
		return 0, nil
	}
	return service.preferences.LimitedNetworkCapKbpsOf(ctx, service.database.Read(), userID)
}
