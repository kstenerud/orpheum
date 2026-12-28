// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"maps"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
)

// deviceNetworks are the networks the core last saw each device at, by device. Each keeps two
// things: the one network its last signed-in request came from (limitedNetworkOf), as a person's
// limited networks are kept by (D850 §3), "" where it named none; and every network it was seen on
// lately, by which two devices are judged on one network (D874 §2, seenNetworksOf). A device not seen
// since the core started, or since the record was let go, is absent until its next request.
type deviceNetworks struct {
	mutex    sync.Mutex
	byDevice map[int64]seenNetwork // guarded by mutex
}

// seenNetwork is what deviceNetworks keeps of one device: whose it is, the network of its last
// request, every network it was seen on lately with when, and when it was last seen.
type seenNetwork struct {
	userID  int64
	network string
	seen    map[string]time.Time
	lastAt  time.Time
}

// maxSeenDevices bounds deviceNetworks: past it, every record is let go, each device's next request
// noting its own again, so a guest receiver made for each cast (D465 §1) leaves none behind for good.
const maxSeenDevices = 4096

// otherFamilyKept is how long a device's network of one address family is kept as it is seen on the
// other alone: a device on a network that gives both IPv4 and IPv6 reaches the core by either from
// one request to the next, and is on both (D874 §2).
const otherFamilyKept = 10 * time.Minute

// note keeps where principal's device was seen at now: network, as its limited networks are kept by,
// and networks, every network its request names (seenNetworksOf). A request over WebRTC names all its
// connection's, which replace the device's; a direct one names one, which replaces the device's of
// its family and "home", keeping the other family's while it is recent; one naming home replaces
// every network seen before it, keeping the others it names beside home (D875 §7).
// A session with no device keeps none. It returns whether a device already on record moved: whether
// the networks it is on are no longer those it was on, by which the lists of its person's devices
// change (D875 §7 item 1); a device seen first is told to them by its connecting.
func (networks *deviceNetworks) note(
	principal auth.Principal, network string, seen seenNetworks, now time.Time,
) (isMoved bool) {
	if principal.DeviceID == 0 {
		return false
	}
	networks.mutex.Lock()
	defer networks.mutex.Unlock()
	if networks.byDevice == nil || len(networks.byDevice) >= maxSeenDevices {
		networks.byDevice = map[int64]seenNetwork{}
	}
	was := networks.byDevice[principal.DeviceID]
	kept := map[string]time.Time{}
	if was.userID == principal.UserID && !seen.isWhole {
		for each, at := range was.seen {
			if each != homeNetwork && !slices.ContainsFunc(seen.names, func(name string) bool {
				return isIPv6Network(name) == isIPv6Network(each)
			}) && now.Sub(at) < otherFamilyKept {
				kept[each] = at
			}
		}
	}
	if slices.Contains(seen.names, homeNetwork) {
		kept = map[string]time.Time{} // home replaces those seen before, not those seen beside it (D875 §7)
	}
	for _, each := range seen.names {
		kept[each] = now
	}
	networks.byDevice[principal.DeviceID] = seenNetwork{
		userID: principal.UserID, network: network, seen: kept, lastAt: now,
	}
	wasSeen, isSeen := slices.Sorted(maps.Keys(was.seen)), slices.Sorted(maps.Keys(kept))
	return was.userID == principal.UserID && !slices.Equal(wasSeen, isSeen)
}

// noteDeviceSeen keeps where principal's device was seen, by the request whose context ctx is,
// signed in by HTTP or by its live connection: the network its limited networks are kept by (D850
// §3), and those Take over judges it on (D874 §2). Where the device moved from one network to
// another, its person's pages are told, as each lists the devices on its own network (D875 §7 item 1).
func (server *Server) noteDeviceSeen(ctx context.Context, dependencies *Dependencies, principal auth.Principal) {
	now := dependencies.Clock.Now()
	if server.deviceNetworks.note(principal, requestsNetwork(ctx), requestsSeenNetworks(ctx), now) {
		dependencies.Live.TellPlayingChanged(principal.UserID)
	}
}

// isIPv6Network is whether name, a network clientnet.Of names, is an IPv6 one.
func isIPv6Network(name string) bool {
	return strings.Contains(name, ":")
}

// networkOf is the network userID's device deviceID was last seen at, "" where it named none, and
// whether it was seen.
func (networks *deviceNetworks) networkOf(userID, deviceID int64) (string, bool) {
	networks.mutex.Lock()
	defer networks.mutex.Unlock()
	seen, isSeen := networks.byDevice[deviceID]
	if !isSeen || seen.userID != userID {
		return "", false
	}
	return seen.network, true
}

// quietKept is how long a device with no live connection keeps the networks it was last seen on: a
// device connected live is where its connection was made until the connection goes, as a change of
// network breaks it and the device is seen anew as it connects again; one not connected may have left
// long since, so after this it is on no network (D875 §7).
const quietKept = 10 * time.Minute

// sharingWith is a judge of whether each of userID's devices is on one network with device at now
// (D874 §2): the two share a network, or each shares one with a third of userID's, such as a receiver
// on both of a network's address families, and so on through any number. Only a device connected
// live (isLive) or seen within quietKept counts, the asker, a third and the judged alike (D875 §7). A
// device the core has not seen, or that named no network, shares none (D874 §8).
func (networks *deviceNetworks) sharingWith(
	userID, device int64, now time.Time, isLive func(device int64) bool,
) func(other int64) bool {
	networks.mutex.Lock()
	defer networks.mutex.Unlock()
	current := map[int64]seenNetwork{}
	for id, seen := range networks.byDevice {
		if seen.userID == userID && (isLive(id) || now.Sub(seen.lastAt) < quietKept) {
			current[id] = seen
		}
	}
	reached := map[string]bool{}
	for each := range current[device].seen {
		reached[each] = true
	}
	for isGrown := len(reached) > 0; isGrown; {
		isGrown = false
		for _, seen := range current {
			if !sharesAny(seen.seen, reached) {
				continue
			}
			for each := range seen.seen {
				isGrown = isGrown || !reached[each]
				reached[each] = true
			}
		}
	}
	judged := map[int64]bool{}
	for id, seen := range current {
		judged[id] = sharesAny(seen.seen, reached)
	}
	return func(other int64) bool { return judged[other] }
}

// sharingWith is the judge deviceNetworks.sharingWith gives for userID's device, its devices
// connected live now counting however long since they were seen.
func (server *Server) sharingWith(dependencies *Dependencies, userID, device int64) func(other int64) bool {
	connected := dependencies.Live.Connected(userID)
	return server.deviceNetworks.sharingWith(userID, device, dependencies.Clock.Now(),
		func(each int64) bool { return slices.Contains(connected, each) })
}

// sharesAny is whether any network of seen is reached.
func sharesAny(seen map[string]time.Time, reached map[string]bool) bool {
	return slices.ContainsFunc(slices.Collect(maps.Keys(seen)), func(each string) bool { return reached[each] })
}
