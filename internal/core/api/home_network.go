// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/netip"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// homeKey is the context key of whether a request came from one of the house's networks.
type homeKey struct{}

// adminKeptHomeKey is the context key of whether, as the server's config stood when the request came,
// an admin's session administers from home alone (SetAdminFromAway).
type adminKeptHomeKey struct{}

// SetHome names the rule of where an admin administers from: a request made directly to the core from
// an address it holds carries an admin's rights; over WebRTC, rtcapi judges it, by the same rule
// (rtcapi.IsDirectlyFromHome, D439). One from anywhere else does not (D297 §6, D452 §1, §2). With no
// rule, no request administers.
func (server *Server) SetHome(rule *home.Rule) {
	server.homeRule.Store(rule)
}

// SetAdminFromAway names whether an admin's session administers from away from home, the config's
// admin_from_away for the whole server (D856 §1): true, as the server starts, from any network; false,
// from home alone, as D302 §2 has it, judged at every request.
func (server *Server) SetAdminFromAway(isAllowed bool) {
	server.isAdminKeptHome.Store(!isAllowed)
}

// AllowsAdminFromAway is whether an admin's session administers from away from home, as
// SetAdminFromAway named.
func (server *Server) AllowsAdminFromAway() bool {
	return !server.isAdminKeptHome.Load()
}

// SetThisMachinePort names the port only the server's own machine reaches: the deployment publishes it
// on the host's loopback alone, so a request on it is from that machine, and so from home, though
// Docker hands it the core from its gateway, as every request the machine makes to its own published
// ports (D334 §4). 0 names none.
func (server *Server) SetThisMachinePort(port int) {
	server.thisMachinePort.Store(int32(port)) //nolint:gosec // G115: a port, which int32 holds
}

// thisMachineHint is what the refusal of an admin away from home adds when the server has a port for
// its own machine: on that machine, the browser opened the house's address and arrived from Docker's
// gateway, and this is the address that administers.
func (server *Server) thisMachineHint() string {
	port := server.thisMachinePort.Load()
	if port == 0 {
		return ""
	}
	return fmt.Sprintf("; on the server's own computer, open http://localhost:%d", port)
}

// SetAwayPort names the HTTPS port meant for the internet alone, which the house's router forwards
// to: a request on it is away whatever address it came from, as in Docker's VM on a Mac, which hands
// the core every request from its gateway, the house's and the internet's alike (D593 §2). 0 names
// none.
func (server *Server) SetAwayPort(port int) {
	server.awayPort.Store(int32(port)) //nolint:gosec // G115: a port, which int32 holds
}

// markingHome notes in each request's context whether it came from a home network, or through the
// port only the server's own machine reaches, and not through the port meant for the internet alone,
// which is away whatever its address (D593 §2); while the house's HTTPS port answers the internet,
// no address is home, this machine's port alone (D593 §5); for a request over WebRTC, rtcapi's
// judgement of its connection's pair, which counts a direct pair from home alone (D439). It notes
// whether the server keeps administering to home (SetAdminFromAway; D856 §1), and the network the
// request came from too, as a person's limited networks are kept by (D769, D770). A direct request
// from home teaches the address at home on the way (D452 §3).
func (server *Server) markingHome(next http.Handler) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		isHomeAddress := server.isHomeAddress(request.RemoteAddr) && !server.homePortExposed.Load()
		isHome := (isHomeAddress || server.isOnThisMachinesPort(request.Context())) &&
			!server.isOnTheAwayPort(request.Context())
		if rtcapi.IsOverWebRTC(request.Context()) {
			isHome = rtcapi.IsDirectlyFromHome(request.Context())
		}
		ctx := context.WithValue(request.Context(), homeKey{}, isHome)
		ctx = context.WithValue(ctx, adminKeptHomeKey{}, server.isAdminKeptHome.Load())
		_, isRelayed := rtcapi.RelayedVia(ctx)
		network := limitedNetworkOf(request.RemoteAddr, isHome, isRelayed, rtcapi.ClientReflexive(ctx))
		ctx = withLimitedNetwork(ctx, network)
		if named := server.learnAddressAtHome(request, isHome); named.IsValid() {
			ctx = context.WithValue(ctx, namedAtHomeKey{}, named)
		}
		next.ServeHTTP(writer, request.WithContext(ctx))
	})
}

// isOnThisMachinesPort is whether the request whose context ctx is came in on the port only the
// server's own machine reaches.
func (server *Server) isOnThisMachinesPort(ctx context.Context) bool {
	return isOnPort(ctx, server.thisMachinePort.Load())
}

// isOnTheAwayPort is whether the request whose context ctx is came in on the port meant for the
// internet alone (D593 §2).
func (server *Server) isOnTheAwayPort(ctx context.Context) bool {
	return isOnPort(ctx, server.awayPort.Load())
}

// judgeTheHomePort takes the door the discovery's outside probe came in by, on the request whose
// context ctx is, as the evidence of where the router forwards the internet (D593 §5): on a
// deployment with an away port, a probe on the house's HTTPS or plain port means the house's port
// answers the internet, and one on the away port means it does not. One on this machine's port or
// over WebRTC says nothing of the router, and with no away port nothing is judged. A change either
// way is logged once.
func (server *Server) judgeTheHomePort(ctx context.Context) {
	awayPort := server.awayPort.Load()
	if awayPort == 0 || rtcapi.IsOverWebRTC(ctx) || server.isOnThisMachinesPort(ctx) {
		return
	}
	isExposed := !isOnPort(ctx, awayPort)
	if server.homePortExposed.Swap(isExposed) == isExposed {
		return
	}
	if isExposed {
		server.logger.WarnContext(ctx, "the internet reaches the server at its home HTTPS port: nothing counts "+
			"as at home until the router forwards to the away port instead, or no longer forwards",
			slogx.EventKey, "homePortExposed", "awayPort", awayPort)
		return
	}
	server.logger.InfoContext(ctx, "the internet reaches the server at its away port again: a request "+
		"from home counts as at home", slogx.EventKey, "homePortNoLongerExposed", "awayPort", awayPort)
}

// isOnPort is whether the request whose context ctx is came in on port, by its connection's local
// address; never for 0.
func isOnPort(ctx context.Context, port int32) bool {
	local, isAddress := ctx.Value(http.LocalAddrContextKey).(net.Addr)
	if port == 0 || !isAddress {
		return false
	}
	address, err := netip.ParseAddrPort(local.String())
	return err == nil && int32(address.Port()) == port
}

// isHomeAddress is whether remote, a request's "host:port", is home by the rule SetHome named.
func (server *Server) isHomeAddress(remote string) bool {
	host, _, err := net.SplitHostPort(remote)
	if err != nil {
		host = remote
	}
	address, err := netip.ParseAddr(host)
	return err == nil && server.homeRule.Load().Contains(address)
}

// isFromHome is whether the request whose context ctx is came from a home network.
func isFromHome(ctx context.Context) bool {
	isHome, isMarked := ctx.Value(homeKey{}).(bool)
	return isMarked && isHome
}

// pathOf names the way the request whose context ctx is reached the core, for its log: over WebRTC
// from home or from away, directly from a home network, or directly from anywhere else; the last is a
// page at home that came the long way, through a public name, and so is offered no admin (the owner,
// 2026-10-15).
func pathOf(ctx context.Context) string {
	switch {
	case rtcapi.IsOverWebRTC(ctx) && isFromHome(ctx):
		return "webrtc from home"
	case rtcapi.IsOverWebRTC(ctx):
		return "webrtc"
	case isFromHome(ctx):
		return "direct from home"
	default:
		return "direct from away"
	}
}

// administersHere is whether principal administers on the request whose context ctx is: an admin's
// session from anywhere, or from home alone when the server's config keeps it there (D297 §6, D302 §2,
// D856 §1). The server alone decides it, from where the request came and its config; nothing a page
// sends.
func administersHere(ctx context.Context, principal auth.Principal) bool {
	isKeptHome, isMarked := ctx.Value(adminKeptHomeKey{}).(bool)
	return principal.IsAdmin() && ((isMarked && !isKeptHome) || isFromHome(ctx))
}

// Home is the rule SetHome named; nil for none.
func (server *Server) Home() *home.Rule {
	return server.homeRule.Load()
}
