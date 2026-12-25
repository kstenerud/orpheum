// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"context"
	"errors"
	"fmt"
	"strconv"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// Each device plays at its own quality on a limited network (D850 §1): a rate, kbit/s, a picture's
// average with its sound's, which a film on such a network is kept under, kept at the device's scope
// (D103) as its sound's range is, so a phone on mobile data and a television on a metered hotspot keep
// apart. A network is limited where its player says so, mobile data, which a browser that says the
// kind of network knows, or where its person said it is: a network the core keeps for the person by
// the public address it saw them at, the same for every device of theirs (D769, D850 §2), or, where
// that address names no network, the switch the device keeps, or the core keeps for it (D850 §3). An
// unlimited network plays with no cap.

// axisLimitedNetworkCapKbps is a device's axis: its cap on a limited network, kbit/s; 0 is no limit
// (D780 §4, D850 §1).
const axisLimitedNetworkCapKbps = "limitedNetworkCapKbps"

// DefaultLimitedNetworkCapKbps is a device's quality for limited networks until one is chosen for it:
// the default ladder's 480p rung with its sound, 1200 and 96 kbit/s, about 0.6 GB an hour (D488 §1), so
// an hour on mobile data costs what a person would expect of a data saver.
const DefaultLimitedNetworkCapKbps int64 = 1296

// ErrNoLimitedQuality is a quality for limited networks below 0.
var ErrNoLimitedQuality = errors.New("a quality for limited networks is 0, for no limit, or more")

// LimitedNetworkCapKbps is the quality for limited networks of userID's device deviceID
// (LimitedNetworkCapKbpsOf).
func (service *Service) LimitedNetworkCapKbps(ctx context.Context, userID, deviceID int64) (int64, error) {
	return service.LimitedNetworkCapKbpsOf(ctx, service.database.Read(), userID, deviceID)
}

// LimitedNetworkCapKbpsOf is the quality for limited networks of userID's device deviceID, read through
// queries: DefaultLimitedNetworkCapKbps until one is chosen for it, and for a session with no device
// (deviceID 0); 0 where no limit was chosen. A kept value this build cannot read is the default.
func (service *Service) LimitedNetworkCapKbpsOf(
	ctx context.Context, queries *sqlcgen.Queries, userID, deviceID int64,
) (int64, error) {
	if deviceID == 0 {
		return DefaultLimitedNetworkCapKbps, nil
	}
	valueJSON, isKept, err := deviceValueOf(ctx, queries, userID, deviceID, axisLimitedNetworkCapKbps)
	if err != nil || !isKept {
		return DefaultLimitedNetworkCapKbps, err
	}
	if kbps, err := strconv.ParseInt(valueJSON, 10, 64); err == nil && kbps >= 0 {
		return kbps, nil
	}
	return DefaultLimitedNetworkCapKbps, nil
}

// SetLimitedNetworkCapKbps keeps the quality for limited networks of userID's device deviceID, kbit/s;
// 0 is no limit. A session with no device keeps none (ErrNoDevice).
func (service *Service) SetLimitedNetworkCapKbps(ctx context.Context, userID, deviceID, kbps int64) error {
	if deviceID == 0 {
		return ErrNoDevice
	}
	if kbps < 0 {
		return ErrNoLimitedQuality
	}
	return service.setOnDevice(ctx, devicePlace(userID, deviceID, axisLimitedNetworkCapKbps), kbps)
}

// devicePlace is where userID's device deviceID keeps its axis.
func devicePlace(userID, deviceID int64, axis string) place {
	return place{userID: userID, scope: scopeDevice, scopeID: deviceID, axis: axis}
}

// deviceValueOf is the JSON userID's device deviceID keeps at axis, and whether it keeps one.
func deviceValueOf(
	ctx context.Context, queries *sqlcgen.Queries, userID, deviceID int64, axis string,
) (string, bool, error) {
	kept, err := queries.ListPreferencesAtScope(ctx, sqlcgen.ListPreferencesAtScopeParams{
		UserID: userID, Scope: scopeDevice, ScopeID: deviceID,
	})
	if err != nil {
		return "", false, fmt.Errorf("read the preferences of user %d's device %d: %w", userID, deviceID, err)
	}
	for _, preference := range kept {
		if preference.Axis == axis {
			return preference.ValueJSON, true, nil
		}
	}
	return "", false, nil
}

// IsNetworkLimited is whether userID said network is limited: a network as clientnet.Of names it,
// or "home".
func (service *Service) IsNetworkLimited(ctx context.Context, userID int64, network string) (bool, error) {
	isLimited, err := service.database.Read().IsNetworkLimited(ctx, sqlcgen.IsNetworkLimitedParams{
		UserID: userID, Network: network,
	})
	if err != nil {
		return false, fmt.Errorf("read whether user %d's network is limited: %w", userID, err)
	}
	return isLimited == 1, nil
}

// SetNetworkLimited keeps whether userID's network is limited: one said to be is kept, and one said
// not to be, or forgotten, is theirs no more, so it plays unlimited again.
func (service *Service) SetNetworkLimited(ctx context.Context, userID int64, network string, isLimited bool) error {
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		if isLimited {
			return queries.MarkNetworkLimited(ctx, sqlcgen.MarkNetworkLimitedParams{
				UserID: userID, Network: network, MarkedAtMs: service.clock.Now().UnixMilli(),
			})
		}
		return queries.ForgetLimitedNetwork(ctx, sqlcgen.ForgetLimitedNetworkParams{UserID: userID, Network: network})
	})
	if err != nil {
		return fmt.Errorf("keep whether user %d's network is limited: %w", userID, err)
	}
	return nil
}
