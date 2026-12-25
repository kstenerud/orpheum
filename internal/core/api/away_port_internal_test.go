// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/home"
)

// Docker's VM on a Mac hands the core every request from its gateway, the house's and the internet's
// alike, so the address says nothing there: a request on the port the router forwards to is away
// whatever address it came from, and administers nothing, while one from the same address on the
// home HTTPS port is judged by the address as before (D593 §2). The server keeps administering to
// home, as a server whose settings are not yet read does, as with shouldAdministerFromAway off (D860 §1).
func TestMarkingHome_TheAwayPortIsAwayFromAnyAddress(t *testing.T) {
	t.Parallel()
	server := NewServer(slog.New(slog.DiscardHandler))
	server.SetHome(home.Listed(netip.MustParsePrefix("192.168.1.0/24")))
	server.SetThisMachinePort(8441)
	admin := auth.Principal{Capabilities: []string{"administer"}}
	judged := func(remote string, local uint16) (isHome, administers bool, path string) {
		handler := server.markingHome(http.HandlerFunc(func(_ http.ResponseWriter, request *http.Request) {
			isHome = isFromHome(request.Context())
			administers = server.administersHere(request.Context(), admin)
			path = pathOf(request.Context())
		}))
		handler.ServeHTTP(httptest.NewRecorder(), requestTo(t, remote, "orpheum.example.com", local, true))
		return isHome, administers, path
	}
	if isHome, _, _ := judged("192.168.1.30:40000", 8445); !isHome {
		t.Error("with no away port named, a request from home on 8445 is away; want home, by its address")
	}
	server.SetAwayPort(8445)
	for _, each := range []struct {
		remote string
		local  uint16
		want   bool
	}{
		{"192.168.1.30:40000", 8445, false},
		{"172.19.0.1:40000", 8441, true},
		{"192.168.1.30:40000", 8443, true},
		{"203.0.113.9:40000", 8443, false},
	} {
		isHome, administers, path := judged(each.remote, each.local)
		if isHome != each.want || administers != each.want {
			t.Errorf("a request from %s on %d is home %v, administers %v; want %v", each.remote, each.local, isHome,
				administers, each.want)
		}
		wantPath := map[bool]string{true: "direct from home", false: "direct from away"}[each.want]
		if path != wantPath {
			t.Errorf("a request from %s on %d is logged as %q; want %q", each.remote, each.local, path, wantPath)
		}
	}
}

// A request on the away port, being away, never teaches the address at home, though its address is
// the house's and its Host names the server's address on a teaching port (D593 §2, D452 §3).
func TestMarkingHome_TheAwayPortNeverTeachesTheAddressAtHome(t *testing.T) {
	t.Parallel()
	for awayPort, want := range map[int]bool{0: true, 8445: false} {
		server, keeper := learningServer(t, home.AddressParts{})
		server.SetAwayPort(awayPort)
		request := requestTo(t, "192.168.1.30:40000", "192.168.1.20:443", 8445, true)
		server.markingHome(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {})).
			ServeHTTP(httptest.NewRecorder(), request)
		if learned := keeper.Known().Address.IsValid(); learned != want {
			t.Errorf("with away port %d, a request on 8445 taught the address at home: %v; want %v", awayPort,
				learned, want)
		}
	}
}
