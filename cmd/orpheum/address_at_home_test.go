// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"log/slog"
	"net/netip"
	"path/filepath"
	"slices"
	"sync/atomic"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/deployment"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// The core keeps its address at home over its settings and hands it to the home rule: the config's
// seed reaches the rule as set, and once the settings keep one, one learned reaches the rule at once
// (D452 §3, D462 §10.6).
func TestKeepAddressAtHome_TheSeedElseTheLearnedOneReachesTheRule(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	opened := openedServices{database: database, settings: settingstest.Seeded(t, database)}
	var config Config
	config.Discovery.AddressAtHomeSeed = "192.168.1.5"
	server, rule := newAPIServer(config, slog.New(slog.DiscardHandler))
	keeper, err := keepAddressAtHome(t.Context(), config, server, opened, slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	got := keeper.Known()
	if got.Origin != home.OriginSet || rule.AddressAtHome() != netip.MustParseAddr("192.168.1.5") {
		t.Errorf("with a seed, the address at home is %+v, the rule's %v; want the seed, set", got,
			rule.AddressAtHome())
	}
	fresh := storetest.OpenMigrated(t)
	opened = openedServices{database: fresh, settings: settingstest.Seeded(t, fresh)}
	config.Discovery.AddressAtHomeSeed = ""
	server, rule = newAPIServer(config, slog.New(slog.DiscardHandler))
	if keeper, err = keepAddressAtHome(t.Context(), config, server, opened, slog.New(slog.DiscardHandler)); err != nil {
		t.Fatal(err)
	}
	keeper.Learn(t.Context(), netip.MustParseAddr("192.168.1.20"), "device")
	if rule.AddressAtHome() != netip.MustParseAddr("192.168.1.20") || server.Home() != rule {
		t.Errorf("with none configured, the rule holds %v after learning; want 192.168.1.20", rule.AddressAtHome())
	}
}

// A request naming the server's address teaches it on the plain listener's and HTTPS's ports and the
// ones a Host naming no port means, never another (D452 §3).
func TestTeachingPorts_AreThePlainAndHTTPSPorts(t *testing.T) {
	t.Parallel()
	var config Config
	config.Server.Listen, config.HTTPS.Listen, config.Server.ThisMachineListen = "0.0.0.0:8440", ":8443", "0.0.0.0:8441"
	got := teachingPorts(config)
	if want := []uint16{80, 443, 8440, 8443}; !slices.Equal(got, want) {
		t.Errorf("the teaching ports are %v; want %v", got, want)
	}
}

// A core sharing the host's network learns only an address one of its interfaces holds, so a device
// at home naming another private address in its Host does not repoint the server (D452 §3).
func TestKeepAddressAtHome_ACoreOnTheHostsNetworkLearnsNoAddressItDoesNotHold(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	opened := openedServices{database: database, settings: settingstest.Seeded(t, database)}
	var config Config
	config.Server.AddressAtHomeFromDefaultRoute = true
	server, _ := newAPIServer(config, slog.New(slog.DiscardHandler))
	keeper, err := keepAddressAtHome(t.Context(), config, server, opened, slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	// No machine running the tests holds this one: it is the last host of a /8 no lab hands out.
	keeper.Learn(t.Context(), netip.MustParseAddr("10.255.255.254"), "a guest's phone")
	if got := keeper.Known(); got.Origin == home.OriginLearned {
		t.Errorf("on the host's network, an address no interface holds was learned: %+v", got)
	}
}

// A Mac's compose file's core, in Docker's VM, learns the address a request at home names though no
// interface holds it: the Mac's, which the VM never holds; every other route still refuses it (D592).
func TestKeepAddressAtHome_OnAMacTheAddressARequestAtHomeNamesIsLearned(t *testing.T) {
	t.Parallel()
	for _, each := range []struct {
		route   deployment.InstallRoute
		learned bool
	}{
		{deployment.ByMac, true},
		{deployment.ByWindows, true},
		{deployment.ByDocker, false},
		{deployment.ByInstallScript, false},
	} {
		database := storetest.OpenMigrated(t)
		opened := openedServices{database: database, settings: settingstest.Seeded(t, database)}
		var config Config
		config.Server.AddressAtHomeFromDefaultRoute, config.Server.InstallRoute = true, string(each.route)
		server, _ := newAPIServer(config, slog.New(slog.DiscardHandler))
		keeper, err := keepAddressAtHome(t.Context(), config, server, opened, slog.New(slog.DiscardHandler))
		if err != nil {
			t.Fatal(err)
		}
		// No machine running the tests holds this one: it is the last host of a /8 no lab hands out.
		keeper.Learn(t.Context(), netip.MustParseAddr("10.255.255.254"), "Safari on a Mac")
		if got := keeper.Known(); (got.Origin == home.OriginLearned) != each.learned {
			t.Errorf("on the %q route, after a request named an address no interface holds, the address at home is "+
				"%+v; want it learned %v", each.route, got, each.learned)
		}
	}
}

// Releasing what the server opened waits for a lookup the address at home's keeper still runs, whose
// answer is kept in the database: the database closes after it, and holds the answer (the audit of
// 2026-12-02).
func TestRelease_WaitsForTheKeepersLookupBeforeTheDatabaseCloses(t *testing.T) {
	t.Parallel()
	directories, err := instancedir.Open(instancedir.PathsIn(t.TempDir()))
	if err != nil {
		t.Fatal(err)
	}
	lock, err := directories.LockInstance()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "persistent.db")
	storetest.WriteMigrated(t, path)
	database, err := store.Open(t.Context(), path, storetest.OpenOptions())
	if err != nil {
		t.Fatal(err)
	}
	cache, err := store.OpenCache(t.Context(), filepath.Join(t.TempDir(), "cache.db"), storetest.OpenOptions())
	if err != nil {
		t.Fatal(err)
	}
	started, release := make(chan struct{}), make(chan struct{})
	var kept atomic.Pointer[netip.Addr]
	keeper, err := home.NewAddressAtHome(t.Context(), home.AddressParts{
		Rule: home.NewRule(home.Networks{}), Settings: settingstest.Seeded(t, database), Database: database,
		Logger: slog.New(slog.DiscardHandler),
		Resolve: func(ctx context.Context, _ string) ([]netip.Addr, error) {
			close(started)
			select {
			case <-release:
			case <-ctx.Done():
			}
			return []netip.Addr{netip.MustParseAddr("192.168.1.20")}, nil
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	keeper.OnChange(func(address netip.Addr) { kept.Store(&address) })
	keeper.LearnNameInBackground(t.Context(), "nas.local", "device")
	testutil.Receive(t, started, "the lookup to start")
	opened := openedServices{lock: lock, database: database, cache: cache, addressAtHome: keeper}
	released := make(chan error, 1)
	go func() { released <- opened.release() }()
	select {
	case err := <-released:
		t.Fatalf("release returned (%v) while the keeper's lookup ran", err)
	case <-time.After(20 * time.Millisecond):
	}
	close(release)
	if err := testutil.Receive(t, released, "release to return once the lookup ended"); err != nil {
		t.Errorf("release = %v; want nil", err)
	}
	if got := kept.Load(); got == nil || *got != netip.MustParseAddr("192.168.1.20") {
		t.Errorf("the address kept before the database closed is %v; want the lookup's answer", got)
	}
}
