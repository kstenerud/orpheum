// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"errors"
	"log/slog"
	"net"
	"net/netip"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/deployment"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// HTTPS is taken on the away port beside https.listen, one listener as this machine's port is joined
// to the house's, so the same server and certificates answer both and a handler tells them apart by
// the connection's local address (D593 §1).
func TestListenForHTTPS_TakesTheAwayPortBesideTheHTTPSPort(t *testing.T) {
	t.Parallel()
	// The away port is the kernel's choice, read back from the listener that took it: a port found
	// free and then named could be taken by another test between (flakes.md F13).
	listener, err := listenForHTTPS(t.Context(), HTTPSConfig{Listen: "127.0.0.1:0", AwayListen: "127.0.0.1:0"},
		slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = listener.Close() }) //nolint:errcheck // test teardown
	joined, isJoined := listener.(*joinedListener)
	if !isJoined {
		t.Fatalf("HTTPS is listened on by %T; want the HTTPS port and the away port joined as one", listener)
	}
	if len(joined.listeners) != 2 {
		t.Fatalf("HTTPS is listened on at %d ports; want 2, the HTTPS port and the away port", len(joined.listeners))
	}
	away := joined.listeners[1].Addr().String()
	accepted := make(chan net.Conn, 1)
	go func() {
		if conn, acceptErr := listener.Accept(); acceptErr == nil {
			accepted <- conn
		}
	}()
	client, err := (&net.Dialer{}).DialContext(t.Context(), "tcp", away)
	if err != nil {
		t.Fatalf("dialling the away port %s: %v; want the HTTPS listener to take it", away, err)
	}
	t.Cleanup(func() { _ = client.Close() }) //nolint:errcheck // test teardown
	conn := testutil.Receive(t, accepted, "the away port's connection")
	t.Cleanup(func() { _ = conn.Close() }) //nolint:errcheck // test teardown
	if got := conn.LocalAddr().String(); got != away {
		t.Errorf("the connection's local address is %s; want the away port's, %s", got, away)
	}
}

// The router's mapping forwards the HTTPS port outside to the away port at home where the core has
// one, and to the HTTPS port where it has none (D593 §3).
func TestForwardTo_IsTheAwayPortWhereTheCoreHasOne(t *testing.T) {
	t.Parallel()
	atHome := func() netip.Addr { return netip.MustParseAddr("192.168.1.20") }
	for awayListen, want := range map[string]string{":8445": "192.168.1.20:8445", "": "192.168.1.20:8444"} {
		var config Config
		config.HTTPS.Listen, config.HTTPS.AwayListen = ":8444", awayListen
		config.Server.InstallRoute = string(deployment.ByMac)
		forward := forwardTo(config, atHome)
		if forward == nil {
			t.Fatalf("away_listen %q: the router is asked to forward to the VM's own address; want %s", awayListen,
				want)
		}
		if got := forward().String(); got != want {
			t.Errorf("away_listen %q: the router is asked to forward to %s; want %s", awayListen, got, want)
		}
	}
}

// A Mac's core is in Docker's VM, whose default route is the VM's gateway and whose own address no
// device reaches: as in a container's network of its own, port mapping asks the router named, and
// forwards to the address at home, and naming none it says so rather than asking the VM's gateway,
// though the Mac sends its interfaces' addresses as a core sharing the machine's network does (D593 §4).
func TestPortMappingParts_OnAMacAskTheNamedRouterForTheAddressAtHome(t *testing.T) {
	t.Parallel()
	var config Config
	config.Server.InstallRoute = string(deployment.ByMac)
	config.Discovery.SendInterfaceAddresses = true
	config.HTTPS.Listen, config.HTTPS.AwayListen = ":8444", ":8445"
	parts := portMappingParts(config, openedServices{}, func() discovery.Status { return discovery.Status{} },
		slog.New(slog.DiscardHandler))
	if _, err := parts.Gateway(); !errors.Is(err, errRouterUnnamedInTheVM) ||
		!strings.Contains(err.Error(), "the Network page") {
		t.Errorf("on a Mac naming no router, the gateway is %v; want the error saying to name it", err)
	}
	if parts.ForwardTo == nil {
		t.Error("on a Mac, the router is asked to forward to the VM's own address; want the address at home")
	}
	config.Discovery.Router = "192.168.1.1"
	parts = portMappingParts(config, openedServices{}, func() discovery.Status { return discovery.Status{} },
		slog.New(slog.DiscardHandler))
	if router, err := parts.Gateway(); err != nil || router != netip.MustParseAddr("192.168.1.1") {
		t.Errorf("on a Mac, the router asked is %s, %v; want the one named, 192.168.1.1", router, err)
	}
	config.Server.InstallRoute, config.HTTPS.AwayListen = string(deployment.ByDocker), ""
	if parts = portMappingParts(config, openedServices{}, func() discovery.Status { return discovery.Status{} },
		slog.New(slog.DiscardHandler)); parts.ForwardTo != nil {
		t.Error("sharing the machine's network, the router is asked to forward elsewhere; want its own address")
	}
}

// An away port is refused where it names no port, and on a core sharing the machine's network, whose
// router forwards to its own address on the HTTPS port and never to the away port (D593 §3).
func TestConfig_TheAwayPortIsRefusedWhereTheRouterNeverForwardsToIt(t *testing.T) {
	t.Parallel()
	for name, each := range map[string]struct {
		route, awayListen string
		sharesNetwork     bool
		refused           bool
	}{
		"a Mac's":                   {string(deployment.ByMac), ":8445", true, false},
		"Windows's":                 {string(deployment.ByWindows), ":8445", true, false},
		"a container's":             {string(deployment.ByDocker), ":8445", false, false},
		"one sharing the machine's": {string(deployment.ByDocker), ":8445", true, true},
		"none":                      {string(deployment.ByDocker), "", true, false},
		"one naming no port":        {string(deployment.ByMac), "8445", true, true},
	} {
		var config Config
		config.Server.InstallRoute, config.HTTPS.AwayListen = each.route, each.awayListen
		config.Discovery.SendInterfaceAddresses = each.sharesNetwork
		if err := config.checkAwayListen(); (err != nil) != each.refused {
			t.Errorf("%s: %v; want refused %v", name, err, each.refused)
		}
	}
}
