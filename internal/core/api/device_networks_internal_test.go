// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"net/netip"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
)

// The networks below are documentation ones (RFC 3849, RFC 5737), none a real one.
var (
	sharedAt   = time.Date(2026, 12, 27, 22, 0, 0, 0, time.UTC)
	hotelIPv6  = seenNetworks{names: []string{"2001:db8:1::/64"}}
	hotelIPv4  = seenNetworks{names: []string{"198.51.100.4"}}
	mobileIPv6 = seenNetworks{names: []string{"2001:db8:9::/64"}}
)

// notLive is a judge of live connections that finds none.
func notLive(int64) bool { return false }

// devicesOf is a principal of person 1's on device.
func devicesOf(device int64) auth.Principal {
	return auth.Principal{UserID: 1, DeviceID: device}
}

// The owner's case (D874 §2): the old device on the network's IPv6 alone, the receiver on both, the
// new device on its IPv4 alone; the two are on one network through the receiver. A device on another
// network, and one never seen, are on none of theirs.
func TestDeviceNetworks_TwoDevicesShareANetworkThroughAThirdOnBothFamilies(t *testing.T) {
	t.Parallel()
	const oldDevice, receiver, newDevice, phoneOnMobile, unseen = 1, 2, 3, 4, 5
	var networks deviceNetworks
	networks.note(devicesOf(oldDevice), "", hotelIPv6, sharedAt)
	networks.note(devicesOf(receiver), "", hotelIPv4, sharedAt)
	networks.note(devicesOf(receiver), "", hotelIPv6, sharedAt.Add(time.Second)) // the other family's kept
	networks.note(devicesOf(newDevice), "", hotelIPv4, sharedAt)
	networks.note(devicesOf(phoneOnMobile), "", mobileIPv6, sharedAt)
	shares := networks.sharingWith(1, newDevice, sharedAt.Add(time.Minute), notLive)
	if !shares(oldDevice) || !shares(receiver) {
		t.Errorf("the new device shares a network with the old one %v and the receiver %v; want both",
			shares(oldDevice), shares(receiver))
	}
	if shares(phoneOnMobile) || shares(unseen) {
		t.Errorf("the new device shares a network with the phone on mobile data %v, or one unseen %v; want neither",
			shares(phoneOnMobile), shares(unseen))
	}
}

// A device bridges two others' networks only while it was seen lately: one that left the network
// long since joins none to it, and its other family's network is let go once it is not seen on it.
func TestDeviceNetworks_ADeviceLongGoneBridgesNoNetworks(t *testing.T) {
	t.Parallel()
	const oldDevice, receiver, newDevice = 1, 2, 3
	var networks deviceNetworks
	networks.note(devicesOf(receiver), "", hotelIPv4, sharedAt)
	networks.note(devicesOf(receiver), "", hotelIPv6, sharedAt)
	later := sharedAt.Add(otherFamilyKept + time.Minute)
	networks.note(devicesOf(oldDevice), "", hotelIPv6, later)
	networks.note(devicesOf(newDevice), "", hotelIPv4, later)
	if networks.sharingWith(1, newDevice, later, notLive)(oldDevice) {
		t.Error("the new device shares a network with the old one through a receiver gone a while; want not")
	}
	networks.note(devicesOf(receiver), "", hotelIPv6, later)
	if networks.sharingWith(1, newDevice, later, notLive)(receiver) {
		t.Error("the receiver back on IPv6 alone is still on the IPv4 network it left long since; want not")
	}
}

// A phone that leaves home for mobile data is on mobile data alone, no longer home, and one back home
// is home alone, so Take over stops listing the house's devices as the phone leaves (D874 §1).
func TestDeviceNetworks_ADeviceLeavingHomeIsNoLongerHome(t *testing.T) {
	t.Parallel()
	const phone, television = 1, 2
	home := seenNetworks{names: []string{homeNetwork}, isWhole: true}
	var networks deviceNetworks
	networks.note(devicesOf(television), "", home, sharedAt)
	networks.note(devicesOf(phone), "", home, sharedAt)
	networks.note(devicesOf(phone), "", mobileIPv6, sharedAt.Add(time.Second))
	if networks.sharingWith(1, phone, sharedAt.Add(time.Second), notLive)(television) {
		t.Error("the phone on mobile data shares the television's home network; want not")
	}
	networks.note(devicesOf(phone), "", home, sharedAt.Add(2*time.Second))
	if !networks.sharingWith(1, phone, sharedAt.Add(2*time.Second), notLive)(television) {
		t.Error("the phone back home shares no network with the television; want home")
	}
}

// A device that goes quiet, with no live connection, is on no network once quietKept has passed since
// it was seen, so one that left the house and said nothing drops out of the lists; one connected live
// stays where its connection was made, however long it is quiet (D875 §7).
func TestDeviceNetworks_AQuietDeviceDropsOutUnlessConnectedLive(t *testing.T) {
	t.Parallel()
	const laptop, phone = 1, 2
	var networks deviceNetworks
	networks.note(devicesOf(laptop), "", hotelIPv4, sharedAt)
	networks.note(devicesOf(phone), "", hotelIPv4, sharedAt)
	later := sharedAt.Add(quietKept + time.Minute)
	networks.note(devicesOf(phone), "", hotelIPv4, later)
	if networks.sharingWith(1, phone, later, notLive)(laptop) {
		t.Error("the phone shares a network with a laptop quiet since long before; want not")
	}
	isLaptopLive := func(device int64) bool { return device == laptop }
	if !networks.sharingWith(1, phone, later, isLaptopLive)(laptop) {
		t.Error("the phone shares no network with a laptop quiet but connected live; want its network")
	}
}

// A device seen at home that names its other networks beside home keeps them, so another device that
// reaches the core by the house's public address shares a network with it; only the networks it was
// seen on before are replaced (D875 §7).
func TestDeviceNetworks_HomeKeepsTheNetworksSeenBesideIt(t *testing.T) {
	t.Parallel()
	const phone, laptop = 1, 2
	var networks deviceNetworks
	networks.note(devicesOf(phone), "", mobileIPv6, sharedAt)
	networks.note(devicesOf(phone), "", seenNetworks{names: []string{homeNetwork, "198.51.100.4"}, isWhole: true},
		sharedAt.Add(time.Second))
	networks.note(devicesOf(laptop), "", hotelIPv4, sharedAt.Add(time.Second))
	shares := networks.sharingWith(1, laptop, sharedAt.Add(2*time.Second), notLive)
	if !shares(phone) {
		t.Error("the laptop at the house's public IPv4 shares no network with the phone at home; want one")
	}
	networks.note(devicesOf(3), "", mobileIPv6, sharedAt.Add(time.Second))
	if networks.sharingWith(1, 3, sharedAt.Add(2*time.Second), notLive)(phone) {
		t.Error("the phone come home is still on the mobile network seen before; want it replaced")
	}
}

// Another person's device is on none of the asker's networks, whatever network it is on.
func TestDeviceNetworks_AnotherPersonsDeviceSharesNone(t *testing.T) {
	t.Parallel()
	var networks deviceNetworks
	networks.note(devicesOf(1), "", hotelIPv4, sharedAt)
	networks.note(auth.Principal{UserID: 2, DeviceID: 2}, "", hotelIPv4, sharedAt)
	if networks.sharingWith(1, 1, sharedAt, notLive)(2) {
		t.Error("another person's device on the same network is judged on the asker's; want not")
	}
}

// Over WebRTC every network a connection's addresses name is the device's, both families, a reflexive
// address in the house's own networks being home; a relay's address is none of the device's, and a
// direct request names the one network it came from.
func TestSeenNetworksOf_AConnectionNamesEveryNetworkOfItsAddresses(t *testing.T) {
	t.Parallel()
	houseIPv6 := netip.MustParseAddr("2001:db8:5::9")
	isHouse := func(address string) bool { return address == houseIPv6.String() }
	reflexive := []netip.Addr{netip.MustParseAddr("198.51.100.4"), netip.MustParseAddr("2001:db8:1::7")}
	relayed := seenNetworksOf("192.0.2.1:3478", false, true, true, reflexive, isHouse)
	want := []string{"198.51.100.4", "2001:db8:1::/64"}
	if !relayed.isWhole || len(relayed.names) != 2 || relayed.names[0] != want[0] || relayed.names[1] != want[1] {
		t.Errorf("a relayed connection names %+v; want %v, whole", relayed, want)
	}
	atHouse := seenNetworksOf("192.0.2.1:3478", false, true, true, []netip.Addr{houseIPv6}, isHouse)
	if len(atHouse.names) != 1 || atHouse.names[0] != homeNetwork {
		t.Errorf("a relayed connection seen at the house's own IPv6 names %+v; want home", atHouse)
	}
	direct := seenNetworksOf("[2001:db8:1::7]:40000", false, false, false, nil, isHouse)
	if direct.isWhole || len(direct.names) != 1 || direct.names[0] != "2001:db8:1::/64" {
		t.Errorf("a direct request names %+v; want its own /64 alone, not whole", direct)
	}
}
