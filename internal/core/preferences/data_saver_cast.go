// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"context"
	"fmt"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// A device whose network the core cannot name, one reached through a relay with no address of its
// own (D770), cannot be found on a limited network by its person's networks (D769 §3), so the core
// keeps for it whether it is on one: a cast's receiver has no switch of its own to keep (D850 §3).

// axisIsUnnamedNetworkLimited is a device's axis: whether the network it is on, one the core cannot
// name, is limited (D850 §3).
const axisIsUnnamedNetworkLimited = "isUnnamedNetworkLimited"

// IsUnnamedNetworkLimited is whether userID said their device deviceID, on a network the core cannot
// name, is on a limited one: not until they say so, and never for a session with no device.
func (service *Service) IsUnnamedNetworkLimited(ctx context.Context, userID, deviceID int64) (bool, error) {
	if deviceID == 0 {
		return false, nil
	}
	valueJSON, isKept, err := deviceValueOf(ctx, service.database.Read(), userID, deviceID, axisIsUnnamedNetworkLimited)
	if err != nil || !isKept {
		return false, err
	}
	var isLimited bool
	return strictjson.Unmarshal([]byte(valueJSON), &isLimited) == nil && isLimited, nil
}

// SetUnnamedNetworkLimited keeps whether userID's device deviceID, on a network the core cannot name,
// is on a limited one. A session with no device keeps none (ErrNoDevice).
func (service *Service) SetUnnamedNetworkLimited(ctx context.Context, userID, deviceID int64, isLimited bool) error {
	if deviceID == 0 {
		return ErrNoDevice
	}
	return service.setOnDevice(ctx, devicePlace(userID, deviceID, axisIsUnnamedNetworkLimited), isLimited)
}

// A Google Cast device's data saver is kept by its person and its name as its sound's range is
// (D850 §5, D602 §1): its receiver is a device the core makes for one cast and removes as the cast
// ends (D465 §1), so a quality kept as that device's alone was gone at the next cast.

// axisCastDataSaverByDevice is a person's axis at the user scope: the data saver each Google Cast
// device they cast to was last left at, by the device's name as their sender's Cast menu showed it.
const axisCastDataSaverByDevice = "castDataSaverByDevice"

// castDataSaver is what a person chose of a Google Cast device's data saver; a choice not made is
// absent, so the device plays at the default.
type castDataSaver struct {
	LimitedNetworkCapKbps   *int64 `json:"limitedNetworkCapKbps,omitempty"`
	IsUnnamedNetworkLimited *bool  `json:"isUnnamedNetworkLimited,omitempty"`
}

// SetCastLimitedNetworkCapKbps keeps the quality for limited networks of a person's guest receiver
// deviceID, the Google Cast device named name (SetLimitedNetworkCapKbps), and keeps it for their next
// cast to a Cast device of that name (StartCastAtItsDataSaver).
func (service *Service) SetCastLimitedNetworkCapKbps(
	ctx context.Context, userID, deviceID int64, name string, kbps int64,
) error {
	if deviceID == 0 {
		return ErrNoDevice
	}
	if kbps < 0 {
		return ErrNoLimitedQuality
	}
	return service.setCastDataSaver(ctx, devicePlace(userID, deviceID, axisLimitedNetworkCapKbps), name, kbps,
		func(kept *castDataSaver) { kept.LimitedNetworkCapKbps = &kbps })
}

// SetCastUnnamedNetworkLimited keeps whether a person's guest receiver deviceID, the Google Cast device
// named name, is on a limited network the core cannot name (SetUnnamedNetworkLimited), and keeps it for
// their next cast to a Cast device of that name (StartCastAtItsDataSaver).
func (service *Service) SetCastUnnamedNetworkLimited(
	ctx context.Context, userID, deviceID int64, name string, isLimited bool,
) error {
	if deviceID == 0 {
		return ErrNoDevice
	}
	return service.setCastDataSaver(ctx, devicePlace(userID, deviceID, axisIsUnnamedNetworkLimited), name,
		isLimited, func(kept *castDataSaver) { kept.IsUnnamedNetworkLimited = &isLimited })
}

// setCastDataSaver keeps value at onDevice, a place of a person's guest receiver, and, changed by
// choose, what is kept for the Cast device named name, in one write.
func (service *Service) setCastDataSaver(
	ctx context.Context, onDevice place, name string, value any, choose func(*castDataSaver),
) error {
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		if err := service.set(ctx, queries, replacing, onDevice, value); err != nil {
			return err
		}
		byName, err := castDataSaverByDevice(ctx, queries, onDevice.userID)
		if err != nil {
			return err
		}
		kept := byName[name]
		choose(&kept)
		byName[name] = kept
		return service.set(ctx, queries, replacing,
			place{userID: onDevice.userID, scope: scopeUser, axis: axisCastDataSaverByDevice}, byName)
	})
	if err != nil {
		return fmt.Errorf("keep the %s of user %d's Cast device %d: %w", onDevice.axis, onDevice.userID,
			onDevice.scopeID, err)
	}
	return nil
}

// StartCastAtItsDataSaver gives a person's guest receiver deviceID, the Google Cast device named name,
// as its grant is traded, the data saver their last cast to a Cast device of that name was left at; it
// keeps nothing where none was, so the device plays at the default.
func (service *Service) StartCastAtItsDataSaver(ctx context.Context, userID, deviceID int64, name string) error {
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		byName, err := castDataSaverByDevice(ctx, queries, userID)
		if err != nil {
			return err
		}
		kept := byName[name]
		if kbps := kept.LimitedNetworkCapKbps; kbps != nil && *kbps >= 0 {
			err = service.set(ctx, queries, replacing, devicePlace(userID, deviceID, axisLimitedNetworkCapKbps), *kbps)
		}
		if isLimited := kept.IsUnnamedNetworkLimited; err == nil && isLimited != nil {
			err = service.set(ctx, queries, replacing,
				devicePlace(userID, deviceID, axisIsUnnamedNetworkLimited), *isLimited)
		}
		return err
	})
	if err != nil {
		return fmt.Errorf("give user %d's Cast device %d its kept data saver: %w", userID, deviceID, err)
	}
	return nil
}

// castDataSaverByDevice are the data savers a person's casts to Google Cast devices were left at, by
// the device's name: none until they choose one on a cast, and none where what is kept cannot be read.
func castDataSaverByDevice(
	ctx context.Context, queries *sqlcgen.Queries, userID int64,
) (map[string]castDataSaver, error) {
	return byCastDeviceName[castDataSaver](ctx, queries, userID, axisCastDataSaverByDevice)
}
