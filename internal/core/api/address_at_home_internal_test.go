// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"crypto/tls"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// learningServer is a server whose address at home is learned on the house's ports 80, 443 and 8440,
// with this machine's port 8441, over a fresh database.
func learningServer(t *testing.T, parts home.AddressParts) (*Server, *home.AddressAtHome) {
	t.Helper()
	database := storetest.OpenMigrated(t)
	if parts.Rule == nil {
		parts.Rule = home.NewRule(home.Networks{})
	}
	parts.Settings, parts.Database = settingstest.Seeded(t, database), database
	parts.Logger = slog.New(slog.DiscardHandler)
	keeper, err := home.NewAddressAtHome(t.Context(), parts)
	if err != nil {
		t.Fatal(err)
	}
	server := NewServer(slog.New(slog.DiscardHandler))
	server.SetHome(parts.Rule)
	server.SetThisMachinePort(8441)
	server.SetAddressAtHome(keeper, 80, 443, 8440)
	return server, keeper
}

// requestTo is a direct request from remote naming host, arriving on the core's port local.
func requestTo(t *testing.T, remote, host string, local uint16, isTLS bool) *http.Request {
	t.Helper()
	request := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", http.NoBody)
	request.RemoteAddr, request.Host = remote, host
	if isTLS {
		request.TLS = &tls.ConnectionState{}
	}
	localAddress := net.TCPAddrFromAddrPort(netip.AddrPortFrom(netip.MustParseAddr("192.168.1.20"), local))
	return request.WithContext(context.WithValue(request.Context(), http.LocalAddrContextKey, localAddress))
}

// A direct request from home naming the server by its private IPv4 address on the house's plain or
// HTTPS port teaches it, with the device's user agent; loopback, this machine's port, a request from
// away, another port and a public name teach nothing (D452 §3).
func TestMarkingHome_ARequestFromHomeNamingTheServersAddressTeachesIt(t *testing.T) {
	t.Parallel()
	for _, each := range []struct {
		name, remote, host string
		local              uint16
		isTLS              bool
		want               string
	}{
		{"the plain port", "192.168.1.30:40000", "192.168.1.20", 8440, false, "192.168.1.20"},
		{"HTTPS", "192.168.1.30:40000", "192.168.1.20", 8443, true, "192.168.1.20"},
		{"a named port", "192.168.1.30:40000", "192.168.1.20:8440", 8440, false, "192.168.1.20"},
		{"loopback", "127.0.0.1:40000", "192.168.1.20", 8440, false, ""},
		{"this machine's port", "172.19.0.1:40000", "192.168.1.20:8441", 8441, false, ""},
		{"away", "203.0.113.9:40000", "192.168.1.20", 8440, false, ""},
		{"another port", "192.168.1.30:40000", "192.168.1.20:9000", 9000, false, ""},
		{"a public address", "192.168.1.30:40000", "203.0.113.5", 8440, false, ""},
	} {
		server, keeper := learningServer(t, home.AddressParts{})
		request := requestTo(t, each.remote, each.host, each.local, each.isTLS)
		request.Header.Set("User-Agent", "Firefox on Linux")
		server.markingHome(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {})).
			ServeHTTP(httptest.NewRecorder(), request)
		got := keeper.Known()
		if gotText := map[bool]string{true: got.Address.String(), false: ""}[got.Address.IsValid()]; gotText !=
			each.want {
			t.Errorf("by %s, the address at home is %q; want %q", each.name, gotText, each.want)
		}
		if each.want != "" && got.Device != "Firefox on Linux" {
			t.Errorf("by %s, the address was learned from %q; want the user agent", each.name, got.Device)
		}
	}
}

// The Network page is told the address at home and where it came from; an admin's set reaches it, and
// one that is no private IPv4 address is refused (D452 §4).
func TestHomeAddress_TheSystemPageShowsItAndAnAdminSetsIt(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	adminID := storetest.InsertUser(t, database, "owner", "admin")
	keeper, err := home.NewAddressAtHome(t.Context(), home.AddressParts{
		Rule: home.NewRule(home.Networks{}), Settings: settingstest.Seeded(t, database), Database: database,
		Logger: slog.New(slog.DiscardHandler),
	})
	if err != nil {
		t.Fatal(err)
	}
	server := NewServer(slog.New(slog.DiscardHandler))
	server.SetAddressAtHome(keeper, 80)
	if body := server.addressAtHomeBody(); body.Address != "" || body.Origin != "" {
		t.Errorf("with none known, the body is %+v; want empty", body)
	}
	if err := keeper.Set(t.Context(), netip.MustParseAddr("192.168.1.40"), adminID); err != nil {
		t.Fatal(err)
	}
	if body := server.addressAtHomeBody(); body.Address != "192.168.1.40" || body.Origin != "set" ||
		body.SetByName != "owner" || body.LearnedOrSetAtMs == 0 {
		t.Errorf("after an admin's set, the body is %+v; want 192.168.1.40 set by owner, with when", body)
	}
}

// The setup page is offered the guess while setup is required, to a request from home alone (D452 §4).
func TestHomeAddress_TheSetupPageIsOfferedTheGuessFromHome(t *testing.T) {
	t.Parallel()
	interfaces := func() []home.Interface {
		return []home.Interface{{Name: "eth0", Addresses: []netip.Addr{netip.MustParseAddr("192.168.1.20")}}}
	}
	server, keeper := learningServer(t, home.AddressParts{Interfaces: interfaces})
	offered := func(remote string) (address string, isKnown bool) {
		server.markingHome(http.HandlerFunc(func(_ http.ResponseWriter, request *http.Request) {
			address, isKnown = server.setupAddressAtHome(request.Context())
		})).ServeHTTP(httptest.NewRecorder(), requestTo(t, remote, "orpheum.example.com", 8440, false))
		return address, isKnown
	}
	for remote, want := range map[string]string{"192.168.1.30:40000": "192.168.1.20", "203.0.113.9:40000": ""} {
		if address, isKnown := offered(remote); address != want || isKnown {
			t.Errorf("from %s, setup offers %q (known %v); want %q, a guess", remote, address, isKnown, want)
		}
	}
	keeper.Learn(t.Context(), netip.MustParseAddr("192.168.1.25"), "device")
	if address, isKnown := offered("192.168.1.30:40000"); address != "192.168.1.25" || !isKnown {
		t.Errorf("once one is learned, setup offers %q (known %v); want 192.168.1.25, known", address, isKnown)
	}
}

// A core that cannot hold the address a browser reached it at to its own interfaces (Docker in a VM,
// its default route the VM's) offers the setup page that address, not its guess, and learns nothing
// from it; a request naming no address is offered the guess (D588 §1).
func TestHomeAddress_TheSetupPageIsOfferedTheAddressTheBrowserReachedItAt(t *testing.T) {
	t.Parallel()
	vmAddress := netip.MustParseAddr("192.168.139.2")
	interfaces := func() []home.Interface {
		return []home.Interface{{Name: "eth0", Addresses: []netip.Addr{vmAddress}}}
	}
	server, keeper := learningServer(t, home.AddressParts{
		Interfaces: interfaces, DefaultRoute: func() netip.Addr { return vmAddress }, LearnsOnlyHeld: true,
	})
	offered := func(host string) (address string, isKnown bool) {
		server.markingHome(http.HandlerFunc(func(_ http.ResponseWriter, request *http.Request) {
			address, isKnown = server.setupAddressAtHome(request.Context())
		})).ServeHTTP(httptest.NewRecorder(), requestTo(t, "192.168.111.30:40000", host, 8440, false))
		return address, isKnown
	}
	for host, want := range map[string]string{
		"192.168.111.18:8440": "192.168.111.18", "mac.example.com:8440": "192.168.139.2",
		"192.168.111.18:9000": "192.168.139.2",
	} {
		if address, isKnown := offered(host); address != want || isKnown {
			t.Errorf("opened at %s, setup offers %q (known %v); want %q, not known", host, address, isKnown, want)
		}
	}
	if known := keeper.Known(); known.Address != vmAddress || known.Origin != home.OriginGuessed {
		t.Errorf("after the requests, the address at home is %v (%s); want the guess kept, nothing learned",
			known.Address, known.Origin)
	}
}

// The Network page is told a guessed address may be wrong once a direct request from home has named
// the server by a private address no interface of it holds, as a browser does on a Mac whose Docker
// runs in a VM (D588 §2); before it, the guess is shown undoubted.
func TestHomeAddress_TheSystemPageIsToldTheGuessMayBeWrong(t *testing.T) {
	t.Parallel()
	vmAddress := netip.MustParseAddr("192.168.139.2")
	interfaces := func() []home.Interface {
		return []home.Interface{{Name: "eth0", Addresses: []netip.Addr{vmAddress}}}
	}
	server, _ := learningServer(t, home.AddressParts{
		Interfaces: interfaces, DefaultRoute: func() netip.Addr { return vmAddress }, LearnsOnlyHeld: true,
	})
	if body := server.addressAtHomeBody(); body.Origin != "guessed" || body.IsGuessDoubted {
		t.Errorf("before any request, the Network page's address at home is %+v; want the guess, not doubted", body)
	}
	server.markingHome(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {})).ServeHTTP(
		httptest.NewRecorder(), requestTo(t, "192.168.111.30:40000", "192.168.111.18:8440", 8440, false))
	if body := server.addressAtHomeBody(); body.Address != "192.168.139.2" || !body.IsGuessDoubted {
		t.Errorf("after a request named the Mac's address, the Network page's address at home is %+v; "+
			"want the guess, which may be wrong", body)
	}
}

// A request from home naming the server by a name has it looked up on a lookup the keeper owns, which
// the keeper's Wait waits for: a goroutine of the request's own would outlive the database its answer
// is kept in (the audit of 2026-12-02).
func TestMarkingHome_ANamesLookupIsOneTheKeeperWaitsFor(t *testing.T) {
	t.Parallel()
	started, release := make(chan struct{}), make(chan struct{})
	resolve := func(ctx context.Context, _ string) ([]netip.Addr, error) {
		close(started)
		select {
		case <-release:
		case <-ctx.Done():
		}
		return []netip.Addr{netip.MustParseAddr("192.168.1.20")}, nil
	}
	server, keeper := learningServer(t, home.AddressParts{Resolve: resolve})
	server.markingHome(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {})).ServeHTTP(
		httptest.NewRecorder(), requestTo(t, "192.168.1.30:40000", "nas.local:8440", 8440, false))
	testutil.Receive(t, started, "the name's lookup to start")
	waited := make(chan struct{})
	go func() {
		keeper.Wait()
		close(waited)
	}()
	select {
	case <-waited:
		t.Fatal("the keeper's Wait returned while the request's lookup ran")
	case <-time.After(20 * time.Millisecond):
	}
	close(release)
	testutil.Receive(t, waited, "Wait to return once the lookup ended")
	if got := keeper.Address(); got != netip.MustParseAddr("192.168.1.20") {
		t.Errorf("the address at home is %v; want the lookup's answer", got)
	}
}
