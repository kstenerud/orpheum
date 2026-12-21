// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net"
	"net/http"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/clientnet"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// A person's limited networks are kept by the core, by the network it sees them on (D769), so a
// network they said is limited is limited on every device they bring to it, and the Quality page
// says "Remembered for this network · Forget".

// limitedNetworkKey is the context key of the network a request came from, as a person's limited
// networks are kept by (limitedNetworkOf); absent where the request names none.
type limitedNetworkKey struct{}

// homeNetwork is the network a request from home is on: the house's, whatever private address a
// device there has, so a network said limited at home is limited for every device of the person's
// there.
const homeNetwork = "home"

// limitedNetworkOf names the network a request came from, as a person's limited networks are kept
// by (D769): "" where it names none, as through a relay, whose address is the relay's and not the
// person's, and where the address cannot be read; "home" from home; else the public address the core
// saw, an IPv4 address whole and an IPv6 one by its /64 (clientnet.Of). The remote is the
// request's "host:port", or its host alone.
func limitedNetworkOf(remote string, isHome, isRelayed bool) string {
	switch {
	case isRelayed:
		return ""
	case isHome:
		return homeNetwork
	}
	host, _, err := net.SplitHostPort(remote)
	if err != nil {
		host = remote
	}
	return clientnet.Of(host)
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

// setLimitedKbps keeps principal's quality for limited networks, when it is given (D769).
func (server *Server) setLimitedKbps(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, kbps *int64,
) error {
	if kbps == nil {
		return nil
	}
	if err := dependencies.Preferences.SetLimitedKbps(ctx, principal.UserID, *kbps); err != nil {
		return server.playbackError(ctx, "keep a person's quality for limited networks", err)
	}
	server.logger.InfoContext(ctx, "a person's quality for limited networks was chosen",
		slogx.EventKey, "limitedQualityChosen", "userId", principal.UserID, "deviceId", principal.DeviceID,
		"limitedKbps", *kbps)
	return nil
}
