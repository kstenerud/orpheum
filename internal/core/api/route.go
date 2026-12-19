// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/netip"
	"strings"

	"github.com/kstenerud/orpheum/internal/core/ownrelay"
	"github.com/kstenerud/orpheum/internal/core/rtcapi"
)

// Route is the way a playback's bytes go between the core and its player, as its start's line says
// it plainly (D761 §6): straight from a home network, straight across the internet, through the
// household's own relay, or through the paid relay.
type Route string

// The routes a playback takes.
const (
	RouteDirectHome     Route = "directHome"
	RouteDirectInternet Route = "directInternet"
	RouteHouseholdRelay Route = "householdRelay"
	RoutePaidRelay      Route = "paidRelay"
)

// routeOf is the route of the request whose context ctx is: through a relay when its WebRTC
// connection goes through one, the household's when that relay's address is the one own's paired
// relay was dialled at, else the paid one's; otherwise straight, from home or from away. The own
// relay is nil on a core that keeps none.
func routeOf(ctx context.Context, own *ownrelay.Service) Route {
	var standing ownrelay.Standing
	if own != nil {
		standing = own.Standing()
	}
	relay, isRelayed := rtcapi.RelayedVia(ctx)
	// Asked of the path the log names, which grants nothing (TestArch_HomeIsNeverACredential).
	return routeFrom(relay, isRelayed, strings.HasSuffix(pathOf(ctx), " from home"), standing)
}

// routeFrom is the route of a request through relay, when isRelayed, else straight from home or not,
// standing being the household's own relay's.
func routeFrom(relay netip.Addr, isRelayed, isHome bool, standing ownrelay.Standing) Route {
	switch {
	case isRelayed && isOwnRelay(standing, relay):
		return RouteHouseholdRelay
	case isRelayed:
		return RoutePaidRelay
	case isHome:
		return RouteDirectHome
	default:
		return RouteDirectInternet
	}
}

// isOwnRelay is whether relay is the address of the relay standing says is paired.
func isOwnRelay(standing ownrelay.Standing, relay netip.Addr) bool {
	if !standing.IsPaired {
		return false
	}
	paired, err := netip.ParseAddrPort(standing.Address)
	return err == nil && paired.Addr().Unmap() == relay.Unmap()
}
