// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"context"
	"errors"
	"fmt"
	"strconv"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// A person plays at one quality on a limited network, on every device they use (D769): a rate,
// kbit/s, a picture's average with its sound's, which a film on such a network is kept under. A
// network is limited where its player says so: mobile data, which a browser that says the kind of
// network knows, a network the person said is limited, which the core keeps for them by the public
// address it saw them at, or, where that address names no network, the switch the device keeps.
// An unlimited network plays with no cap.

// axisLimitedNetworkCapKbps is a person's own axis: their cap on a limited network, kbit/s; 0 is no
// limit (D780 §4).
const axisLimitedNetworkCapKbps = "limited_network_cap_kbps"

// DefaultLimitedNetworkCapKbps is a person's quality for limited networks until they choose one: the
// default ladder's 480p rung with its sound, 1200 and 96 kbit/s, about 0.6 GB an hour (D488 §1), so
// an hour on mobile data costs what a person would expect of a data saver.
const DefaultLimitedNetworkCapKbps int64 = 1296

// ErrNoLimitedQuality is a quality for limited networks below 0.
var ErrNoLimitedQuality = errors.New("a quality for limited networks is 0, for no limit, or more")

// LimitedNetworkCapKbps is userID's quality for limited networks (LimitedNetworkCapKbpsOf).
func (service *Service) LimitedNetworkCapKbps(ctx context.Context, userID int64) (int64, error) {
	return service.LimitedNetworkCapKbpsOf(ctx, service.database.Read(), userID)
}

// LimitedNetworkCapKbpsOf is userID's quality for limited networks, read through queries:
// DefaultLimitedNetworkCapKbps until they choose one, and 0 where they chose no limit. A kept value
// this build cannot read is the default.
func (service *Service) LimitedNetworkCapKbpsOf(
	ctx context.Context, queries *sqlcgen.Queries, userID int64,
) (int64, error) {
	personal, err := queries.ListPreferencesAtScope(ctx, sqlcgen.ListPreferencesAtScopeParams{
		UserID: userID, Scope: scopeUser, ScopeID: 0,
	})
	if err != nil {
		return 0, fmt.Errorf("read user %d's preferences: %w", userID, err)
	}
	for _, preference := range personal {
		if preference.Axis != axisLimitedNetworkCapKbps {
			continue
		}
		if kbps, err := strconv.ParseInt(preference.ValueJSON, 10, 64); err == nil && kbps >= 0 {
			return kbps, nil
		}
	}
	return DefaultLimitedNetworkCapKbps, nil
}

// SetLimitedNetworkCapKbps keeps userID's quality for limited networks, kbit/s; 0 is no limit.
func (service *Service) SetLimitedNetworkCapKbps(ctx context.Context, userID, kbps int64) error {
	if kbps < 0 {
		return ErrNoLimitedQuality
	}
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		where := place{userID: userID, scope: scopeUser, axis: axisLimitedNetworkCapKbps}
		return service.setRaw(ctx, queries, replacing, where, strconv.FormatInt(kbps, 10))
	})
	if err != nil {
		return fmt.Errorf("keep user %d's quality for limited networks: %w", userID, err)
	}
	return nil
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
