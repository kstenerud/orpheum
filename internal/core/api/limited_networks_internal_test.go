// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import "testing"

// A person's limited networks are kept by the network the core saw them on (D769): an IPv4 address
// whole, an IPv6 one by its /64, so a phone's changing suffix keeps its network; the house's from
// home; and none through a relay, whose address is not the person's, nor where the address cannot
// be read.
func TestLimitedNetworkOf_IsTheAddressTheCoreSawOrHomeAndNoneThroughARelay(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, remote      string
		isHome, isRelayed bool
		want              string
	}{
		{"an IPv4 address whole", "198.51.100.7:40000", false, false, "198.51.100.7"},
		{"an IPv6 address by its /64", "[2001:db8:1:2:aaaa:bbbb:cccc:dddd]:40000", false, false, "2001:db8:1:2::/64"},
		{"another suffix in the same /64", "[2001:db8:1:2::9]:1", false, false, "2001:db8:1:2::/64"},
		{"a host without its port", "198.51.100.7", false, false, "198.51.100.7"},
		{"from home", "192.168.1.20:40000", true, false, homeNetwork},
		{"through a relay", "198.51.100.7:40000", false, true, ""},
		{"through a relay from home", "192.168.1.20:40000", true, true, ""},
		{"an address that cannot be read", "not an address", false, false, ""},
	}
	for _, tc := range cases {
		if got := limitedNetworkOf(tc.remote, tc.isHome, tc.isRelayed); got != tc.want {
			t.Errorf("%s: limitedNetworkOf(%q, home %v, relayed %v) = %q; want %q",
				tc.name, tc.remote, tc.isHome, tc.isRelayed, got, tc.want)
		}
	}
}
