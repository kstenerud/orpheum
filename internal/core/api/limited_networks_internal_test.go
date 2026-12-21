// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"net/netip"
	"testing"
)

// A person's limited networks are kept by the network the core saw them on (D769): an IPv4 address
// whole, an IPv6 one by its /64, so a phone's changing suffix keeps its network; the house's from
// home; through a relay, whose address is not the person's, the one the client's own server-reflexive
// candidates named, its IPv6 network first, and none where it named none or two of one family (D770);
// none where the address cannot be read.
func TestLimitedNetworkOf_IsTheAddressTheCoreSawOrHomeAndTheClientsOwnThroughARelay(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, remote      string
		isHome, isRelayed bool
		reflexive         []string
		want              string
	}{
		{"an IPv4 address whole", "198.51.100.7:40000", false, false, nil, "198.51.100.7"},
		{
			"an IPv6 address by its /64", "[2001:db8:1:2:aaaa:bbbb:cccc:dddd]:40000", false, false, nil,
			"2001:db8:1:2::/64",
		},
		{"another suffix in the same /64", "[2001:db8:1:2::9]:1", false, false, nil, "2001:db8:1:2::/64"},
		{"a host without its port", "198.51.100.7", false, false, nil, "198.51.100.7"},
		{"from home", "192.168.1.20:40000", true, false, nil, homeNetwork},
		{"through a relay, the client naming no address of its own", "198.51.100.7:40000", false, true, nil, ""},
		{"through a relay from home", "192.168.1.20:40000", true, true, nil, ""},
		{"an address that cannot be read", "not an address", false, false, nil, ""},
		{
			"through a relay, by the client's own address", "203.0.113.5:40000", false, true,
			[]string{"198.51.100.7"},
			"198.51.100.7",
		},
		{
			"through a relay, its IPv6 network before its IPv4 address", "203.0.113.5:40000", false, true,
			[]string{"198.51.100.7", "2001:db8:1:2::9"},
			"2001:db8:1:2::/64",
		},
		{
			"through a relay, two of one family", "203.0.113.5:40000", false, true,
			[]string{"198.51.100.7", "198.51.100.8"},
			"",
		},
		{
			"through a relay, two addresses in one /64", "203.0.113.5:40000", false, true,
			[]string{"2001:db8:1:2::9", "2001:db8:1:2::10"},
			"2001:db8:1:2::/64",
		},
	}
	for _, tc := range cases {
		reflexive := make([]netip.Addr, 0, len(tc.reflexive))
		for _, address := range tc.reflexive {
			reflexive = append(reflexive, netip.MustParseAddr(address))
		}
		if got := limitedNetworkOf(tc.remote, tc.isHome, tc.isRelayed, reflexive); got != tc.want {
			t.Errorf("%s: limitedNetworkOf(%q, home %v, relayed %v, reflexive %v) = %q; want %q",
				tc.name, tc.remote, tc.isHome, tc.isRelayed, tc.reflexive, got, tc.want)
		}
	}
}
