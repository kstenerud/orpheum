// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"net/netip"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/ownrelay"
)

// A playback's route says plainly how its bytes go: through the household's own relay when the relay
// its connection goes through is the one paired, through the paid relay when another, else straight,
// from home or across the internet (D761 §6).
func TestRouteFrom_SaysTheRouteAPlaybacksBytesTake(t *testing.T) {
	t.Parallel()
	paired := ownrelay.Standing{IsPaired: true, Address: "203.0.113.5:5349"}
	own, other := netip.MustParseAddr("203.0.113.5"), netip.MustParseAddr("198.51.100.9")
	cases := []struct {
		name      string
		relay     netip.Addr
		isRelayed bool
		isHome    bool
		standing  ownrelay.Standing
		want      Route
	}{
		{"straight from home", netip.Addr{}, false, true, paired, RouteDirectHome},
		{"straight across the internet", netip.Addr{}, false, false, paired, RouteDirectInternet},
		{"through the paired relay", own, true, false, paired, RouteHouseholdRelay},
		{"through the paired relay, from home", own, true, true, paired, RouteHouseholdRelay},
		{"through another relay", other, true, false, paired, RoutePaidRelay},
		{"through a relay, none paired", own, true, false, ownrelay.Standing{}, RoutePaidRelay},
	}
	for _, each := range cases {
		if got := routeFrom(each.relay, each.isRelayed, each.isHome, each.standing); got != each.want {
			t.Errorf("%s: the route is %q; want %q", each.name, got, each.want)
		}
	}
}
