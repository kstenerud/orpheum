// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/netip"
	"slices"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/clientnet"
	"github.com/kstenerud/orpheum/internal/core/preferences"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// A person's limited networks are kept by the core, by the network it sees them on (D769), so a
// network they said is limited is limited on every device they bring to it, and the Quality page
// says "Remembered for this network · Forget". The quality each device plays at on one is its own
// (D850 §1).

// limitedNetworkKey is the context key of the network a request came from, as a person's limited
// networks are kept by (limitedNetworkOf); absent where the request names none.
type limitedNetworkKey struct{}

// homeNetwork is the network a request from home is on: the house's, whatever private address a
// device there has, so a network said limited at home is limited for every device of the person's
// there.
const homeNetwork = "home"

// limitedNetworkOf names the network a request came from, as a person's limited networks are kept
// by (D769): "home" from home; else the public address the core saw, an IPv4 address whole and an
// IPv6 one by its /64 (clientnet.Of). Through a relay, whose address is the relay's and not the
// person's, it is the network the client's own server-reflexive candidates named (D770,
// reflexiveNetworkOf). "" where it names none: a relayed client that named no such address, or
// where the address cannot be read. The remote is the request's "host:port", or its host alone.
func limitedNetworkOf(remote string, isHome, isRelayed bool, reflexive []netip.Addr) string {
	switch {
	case isRelayed:
		return reflexiveNetworkOf(reflexive)
	case isHome:
		return homeNetwork
	}
	host, _, err := net.SplitHostPort(remote)
	if err != nil {
		host = remote
	}
	return clientnet.Of(host)
}

// reflexiveNetworkOf is the network a relayed client's server-reflexive addresses name (D770): its
// IPv6 network where it named one, as most of its direct connections go over IPv6 (production,
// 2026-12-14 to 21: 196 of 273), else its IPv4 address; "" where it named none, or two networks of
// one family, which leave the network it is on a guess.
func reflexiveNetworkOf(reflexive []netip.Addr) string {
	var ipv4, ipv6 []string
	for _, address := range reflexive {
		network := clientnet.Of(address.String())
		switch {
		case network == "":
		case address.Unmap().Is4() && !slices.Contains(ipv4, network):
			ipv4 = append(ipv4, network)
		case !address.Unmap().Is4() && !slices.Contains(ipv6, network):
			ipv6 = append(ipv6, network)
		}
	}
	switch {
	case len(ipv4) > 1 || len(ipv6) > 1:
		return ""
	case len(ipv6) == 1:
		return ipv6[0]
	case len(ipv4) == 1:
		return ipv4[0]
	}
	return ""
}

// seenNetworks are the networks one request names its device on (D874 §2): names, and isWhole where
// they are all the device is on, as a WebRTC connection's candidates name, rather than the one
// address family a direct request came by.
type seenNetworks struct {
	names   []string
	isWhole bool
}

// seenNetworksKey is the context key of the networks a request names its device on.
type seenNetworksKey struct{}

// seenNetworksOf names the networks a request names its device on (D874 §2): from home, "home";
// directly from away, the network of the address it came from (clientnet.Of); over WebRTC, every
// network its connection's addresses name, the client's own unless relayed and each of its
// server-reflexive ones, both address families, "home" among them where one is the house's
// (isHomeAddress, which counts the core's own IPv6 networks).
func seenNetworksOf(
	remote string, isHome, isOverWebRTC, isRelayed bool, reflexive []netip.Addr, isHomeAddress func(string) bool,
) seenNetworks {
	if isHome {
		return seenNetworks{names: []string{homeNetwork}, isWhole: true}
	}
	host, _, err := net.SplitHostPort(remote)
	if err != nil {
		host = remote
	}
	var names []string
	if !isRelayed {
		names = appendNetwork(names, clientnet.Of(host))
	}
	if !isOverWebRTC {
		return seenNetworks{names: names}
	}
	for _, address := range reflexive {
		network := clientnet.Of(address.String())
		if isHomeAddress(address.String()) {
			network = homeNetwork
		}
		names = appendNetwork(names, network)
	}
	return seenNetworks{names: names, isWhole: true}
}

// appendNetwork is names with network, where it names one and names lacks it.
func appendNetwork(names []string, network string) []string {
	if network == "" || slices.Contains(names, network) {
		return names
	}
	return append(names, network)
}

// withSeenNetworks is ctx noting the networks its request names its device on.
func withSeenNetworks(ctx context.Context, seen seenNetworks) context.Context {
	return context.WithValue(ctx, seenNetworksKey{}, seen)
}

// requestsSeenNetworks are the networks the request whose context ctx is names its device on, as
// markingHome noted them; none where it noted none.
func requestsSeenNetworks(ctx context.Context) seenNetworks {
	seen, isNoted := ctx.Value(seenNetworksKey{}).(seenNetworks)
	if !isNoted {
		return seenNetworks{}
	}
	return seen
}

// withLimitedNetwork is ctx noting network, the network its request came from, where it names one.
func withLimitedNetwork(ctx context.Context, network string) context.Context {
	if network == "" {
		return ctx
	}
	return context.WithValue(ctx, limitedNetworkKey{}, network)
}

// requestsNetwork is the network the request whose context ctx is came from, as markingHome noted
// it (limitedNetworkOf); "" where it names none.
func requestsNetwork(ctx context.Context) string {
	network, isNoted := ctx.Value(limitedNetworkKey{}).(string)
	if !isNoted {
		return ""
	}
	return network
}

// isNetworkLimitedOf is whether principal said the network the request whose context ctx is came
// from is limited: nil where the request names no network, so the device keeps its own switch.
func (server *Server) isNetworkLimitedOf(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal,
) (*bool, error) {
	network := requestsNetwork(ctx)
	if network == "" {
		return nil, nil //nolint:nilnil // no network named is no answer, and no failure
	}
	isLimited, err := dependencies.Preferences.IsNetworkLimited(ctx, principal.UserID, network)
	if err != nil {
		return nil, server.playbackError(ctx, "read whether a person's network is limited", err)
	}
	return &isLimited, nil
}

// setNetworkLimited keeps whether the network the request came from is one of principal's limited
// ones, when it is given: refused where the request names no network, which its device keeps
// itself.
func (server *Server) setNetworkLimited(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, isLimited *bool,
) error {
	if isLimited == nil {
		return nil
	}
	network := requestsNetwork(ctx)
	if network == "" {
		return invalidRequestAt(http.StatusBadRequest, "body.isNetworkLimited",
			"this request names no network to keep it for: its device keeps it")
	}
	if err := dependencies.Preferences.SetNetworkLimited(ctx, principal.UserID, network, *isLimited); err != nil {
		return server.playbackError(ctx, "keep whether a person's network is limited", err)
	}
	// The network is the person's address, which the log already says of each request; it is not
	// said again here.
	server.logger.InfoContext(ctx, "a person said whether their network is limited",
		slogx.EventKey, "networkLimitedSet", "userId", principal.UserID, "deviceId", principal.DeviceID,
		"isNetworkLimited", *isLimited, "isHome", network == homeNetwork)
	return nil
}

// setLimitedNetworkCapKbps keeps the quality for limited networks of principal's own device, when it is
// given (D850 §1), refused to a session with no device to keep it for, and applies it to the device's
// playbacks in progress (D850 §4).
func (server *Server) setLimitedNetworkCapKbps(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, kbps *int64,
) error {
	if kbps == nil {
		return nil
	}
	err := dependencies.Preferences.SetLimitedNetworkCapKbps(ctx, principal.UserID, principal.DeviceID, *kbps)
	if errors.Is(err, preferences.ErrNoDevice) {
		return invalidRequestAt(http.StatusBadRequest, "body.limitedNetworkCapKbps",
			"this session has no device to keep it for")
	}
	if err == nil {
		err = dependencies.Playback.ChangeDataCap(ctx, principal.UserID, principal.DeviceID, nil)
	}
	if err != nil {
		return server.playbackError(ctx, "keep a device's quality for limited networks", err)
	}
	server.logger.InfoContext(ctx, "a device's quality for limited networks was chosen",
		slogx.EventKey, "limitedQualityChosen", "userId", principal.UserID, "deviceId", principal.DeviceID,
		"limitedNetworkCapKbps", *kbps, "fromDeviceId", principal.DeviceID)
	return nil
}
