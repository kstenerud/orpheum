// SPDX-License-Identifier: AGPL-3.0-or-later

package home_test

import (
	"context"
	"errors"
	"log/slog"
	"net/netip"
	"slices"
	"strconv"
	"sync/atomic"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// keeper is a core's address at home over database, as one starting with parts would read it.
type keeper struct {
	*home.AddressAtHome

	settings *settings.Service
}

// keeperOver is the address at home kept in database, as a core starting with parts would read it.
func keeperOver(t *testing.T, database *store.Database, parts home.AddressParts) keeper {
	t.Helper()
	service := settingstest.Seeded(t, database)
	parts.Settings, parts.Database = service, database
	if parts.Rule == nil {
		parts.Rule = home.NewRule(home.Networks{})
	}
	parts.Logger = slog.New(slog.DiscardHandler)
	made, err := home.NewAddressAtHome(t.Context(), parts)
	if err != nil {
		t.Fatal(err)
	}
	return keeper{AddressAtHome: made, settings: service}
}

// entryOf is the setting key as the settings keep it.
func entryOf(t *testing.T, service *settings.Service, key settings.Key) settings.Entry {
	t.Helper()
	entries, err := service.List(t.Context(), false)
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		if entry.Definition.Key == key {
			return entry
		}
	}
	t.Fatalf("no setting %s", key)
	return settings.Entry{}
}

// A request from home that names the server by a private IPv4 address teaches it: the rule and every
// reaction take it at once, and the core started again keeps it, with the device (D452 §3).
func TestHomeAddress_ARequestFromHomeTeachesItAndARestartKeepsIt(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	rule := home.NewRule(home.Networks{})
	running := keeperOver(t, database, home.AddressParts{Rule: rule})
	var told atomic.Pointer[netip.Addr]
	running.OnChange(func(address netip.Addr) { told.Store(&address) })
	if told.Load() != nil {
		t.Fatal("a reaction was told an address before any was known")
	}
	learned := netip.MustParseAddr("192.168.1.20")
	running.Learn(t.Context(), learned, "Firefox on Linux")
	if rule.AddressAtHome() != learned || told.Load() == nil || *told.Load() != learned {
		t.Fatalf("after learning, the rule holds %v and the reaction was told %v; want %v", rule.AddressAtHome(),
			told.Load(), learned)
	}
	restartedRule := home.NewRule(home.Networks{})
	restarted := keeperOver(t, database, home.AddressParts{Rule: restartedRule}).Known()
	if restarted.Address != learned || restarted.Origin != home.OriginLearned ||
		restarted.Device != "Firefox on Linux" || restarted.At.IsZero() || restartedRule.AddressAtHome() != learned {
		t.Errorf("after a restart, the address at home is %+v and the rule holds %v; want %v learned from Firefox",
			restarted, restartedRule.AddressAtHome(), learned)
	}
}

// A request that names the address known writes nothing; a new address is written with its device.
func TestHomeAddress_LearnsOnlyOnChange(t *testing.T) {
	t.Parallel()
	running := keeperOver(t, storetest.OpenMigrated(t), home.AddressParts{})
	running.Learn(t.Context(), netip.MustParseAddr("192.168.1.20"), "first")
	before := entryOf(t, running.settings, settings.AddressAtHomeLearnedFrom)
	running.Learn(t.Context(), netip.MustParseAddr("192.168.1.20"), "second")
	if after := entryOf(t, running.settings, settings.AddressAtHomeLearnedFrom); string(after.Value) != `"first"` ||
		string(before.Value) != `"first"` {
		t.Errorf("the address was learned from %s; want the first device alone", after.Value)
	}
	running.Learn(t.Context(), netip.MustParseAddr("192.168.1.30"), "third")
	if got := running.Known(); got.Address != netip.MustParseAddr("192.168.1.30") || got.Device != "third" {
		t.Errorf("after a new address, the address at home is %+v; want 192.168.1.30 from the third", got)
	}
}

// Loopback, a public address, carrier-grade NAT's and an IPv6 address never teach (D452 §3).
func TestHomeAddress_OnlyAPrivateIPv4AddressTeaches(t *testing.T) {
	t.Parallel()
	running := keeperOver(t, storetest.OpenMigrated(t), home.AddressParts{})
	for _, each := range []string{"127.0.0.1", "203.0.113.5", "fd00::5", "100.64.0.5"} {
		running.Learn(t.Context(), netip.MustParseAddr(each), "device")
	}
	if got := running.Known(); got.Address.IsValid() {
		t.Errorf("the address at home is %+v; want none learned", got)
	}
}

// The deployment's address is kept once as set when none is learned or set, so the core started
// again with another seed keeps the one kept, and an admin may change it (D462 §2, §10.6).
func TestHomeAddress_TheSeedIsKeptOnceAsSetAndTheSettingsWinFromThen(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	seed := netip.MustParseAddr("192.168.1.5")
	rule := home.NewRule(home.Networks{})
	running := keeperOver(t, database, home.AddressParts{Rule: rule, Seed: seed})
	if got := running.Known(); got.Address != seed || got.Origin != home.OriginSet || rule.AddressAtHome() != seed {
		t.Errorf("the address at home is %+v, the rule's %v; want the seed %v, set", got, rule.AddressAtHome(), seed)
	}
	set := netip.MustParseAddr("192.168.1.30")
	if err := running.Set(t.Context(), set, storetest.InsertUser(t, database, "owner", "admin")); err != nil {
		t.Fatalf("an admin's set = %v; want it kept", err)
	}
	again := keeperOver(t, database, home.AddressParts{Seed: seed})
	if got := again.Known(); got.Address != set {
		t.Errorf("started again with the seed, the address at home is %v; want the admin's %v", got.Address, set)
	}
}

// A core in a container's own network cannot check that an address is its own, so a request never
// replaces one set, the seed included; one on the host's network learns one it holds (D452 §3).
func TestHomeAddress_ACoreThatCannotCheckAnAddressKeepsOneSet(t *testing.T) {
	t.Parallel()
	seed := netip.MustParseAddr("192.168.1.5")
	running := keeperOver(t, storetest.OpenMigrated(t), home.AddressParts{Seed: seed})
	running.Learn(t.Context(), netip.MustParseAddr("192.168.1.20"), "device")
	if got := running.Known(); got.Address != seed {
		t.Errorf("a request taught a core in a container %v over the address set; want %v kept", got.Address, seed)
	}
}

// A name is looked up once, while no address is known, and its private IPv4 answer learned (D452 §4).
func TestHomeAddress_ANameIsLookedUpForItsPrivateIPv4Answer(t *testing.T) {
	t.Parallel()
	var lookups atomic.Int32
	resolve := func(_ context.Context, name string) ([]netip.Addr, error) {
		lookups.Add(1)
		if name != "openmediavault.local" {
			return nil, errors.New("no such name")
		}
		return []netip.Addr{netip.MustParseAddr("203.0.113.5"), netip.MustParseAddr("192.168.1.20")}, nil
	}
	running := keeperOver(t, storetest.OpenMigrated(t), home.AddressParts{Resolve: resolve})
	running.LearnName(t.Context(), "elsewhere.local", "device")
	running.LearnName(t.Context(), "elsewhere.local", "device")
	if lookups.Load() != 1 || running.Address().IsValid() {
		t.Fatalf("after a name with no answer twice, %d lookups and the address %v; want one and none",
			lookups.Load(), running.Address())
	}
	running.LearnName(t.Context(), "OpenMediaVault.local.", "device")
	if got := running.Address(); got != netip.MustParseAddr("192.168.1.20") {
		t.Errorf("the address at home is %v; want the name's private answer", got)
	}
	running.LearnName(t.Context(), "another.local", "device")
	if lookups.Load() != 2 {
		t.Errorf("%d lookups; want none once an address is known", lookups.Load())
	}
}

// A request's Host is the device's to write: names invented one per request are looked up, and kept,
// only to a bound, so no device at home grows them, or the lookups, without end.
func TestHomeAddress_LooksUpABoundedNumberOfNames(t *testing.T) {
	t.Parallel()
	var lookups atomic.Int32
	resolve := func(context.Context, string) ([]netip.Addr, error) {
		lookups.Add(1)
		return nil, errors.New("no such name")
	}
	running := keeperOver(t, storetest.OpenMigrated(t), home.AddressParts{Resolve: resolve})
	for index := range 1000 {
		running.LearnName(t.Context(), "invented-"+strconv.Itoa(index)+".local", "device")
	}
	if got := lookups.Load(); got == 0 || got > 64 {
		t.Errorf("1000 invented names were looked up %d times; want a few dozen at most", got)
	}
}

// A lookup started in the background is the keeper's: Wait returns only once it has ended, so none
// outlives the database its answer is kept in (go.md §9).
func TestHomeAddress_WaitWaitsForALookupInTheBackground(t *testing.T) {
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
	running := keeperOver(t, storetest.OpenMigrated(t), home.AddressParts{Resolve: resolve})
	running.LearnNameInBackground(t.Context(), "nas.local", "device")
	testutil.Receive(t, started, "the lookup to start")
	waited := make(chan struct{})
	go func() {
		running.Wait()
		close(waited)
	}()
	select {
	case <-waited:
		t.Fatal("Wait returned while the lookup ran")
	case <-time.After(20 * time.Millisecond):
	}
	close(release)
	testutil.Receive(t, waited, "Wait to return once the lookup ended")
	if got := running.Address(); got != netip.MustParseAddr("192.168.1.20") {
		t.Errorf("the address at home is %v; want the lookup's answer", got)
	}
}

// An admin's set is kept as a learned address is, naming them; their removal forgets who (D452 §4,
// D305).
func TestHomeAddress_AnAdminsSetIsKeptWithTheirName(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	adminID := storetest.InsertUser(t, database, "owner", "admin")
	running := keeperOver(t, database, home.AddressParts{})
	if err := running.Set(t.Context(), netip.MustParseAddr("203.0.113.5"), adminID); !errors.Is(err,
		home.ErrNotAtHome) {
		t.Errorf("a public address set = %v; want ErrNotAtHome", err)
	}
	if err := running.Set(t.Context(), netip.MustParseAddr("192.168.1.40"), adminID); err != nil {
		t.Fatal(err)
	}
	got := keeperOver(t, database, home.AddressParts{}).Known()
	if got.Address != netip.MustParseAddr("192.168.1.40") || got.Origin != home.OriginSet || got.SetByName != "owner" {
		t.Errorf("after a restart, the address at home is %+v; want 192.168.1.40 set by owner", got)
	}
	err := database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return queries.ClearSettingsSetByRemovedUser(t.Context(), &adminID)
	})
	if err != nil {
		t.Fatal(err)
	}
	got = keeperOver(t, database, home.AddressParts{}).Known()
	if got.Origin != home.OriginSet || got.SetByName != "" || !got.Address.IsValid() {
		t.Errorf("after the admin's removal, the address at home is %+v; want it kept, set by no one named", got)
	}
}

// A change on the settings page reaches the rule and the reactions as a learned one does; a reset
// forgets the address (D452 §3).
func TestHomeAddress_TheSettingsPageChangesItLive(t *testing.T) {
	t.Parallel()
	rule := home.NewRule(home.Networks{})
	running := keeperOver(t, storetest.OpenMigrated(t), home.AddressParts{Rule: rule})
	var told atomic.Pointer[netip.Addr]
	running.OnChange(func(address netip.Addr) { told.Store(&address) })
	settingstest.Set(t, running.settings, settings.AddressAtHome, `"10.0.0.9"`)
	if rule.AddressAtHome() != netip.MustParseAddr("10.0.0.9") || told.Load() == nil ||
		*told.Load() != netip.MustParseAddr("10.0.0.9") {
		t.Fatalf("after the settings page's change, the rule holds %v and the reaction was told %v; want 10.0.0.9",
			rule.AddressAtHome(), told.Load())
	}
	if err := running.settings.Reset(t.Context(), settings.AddressAtHome, nil); err != nil {
		t.Fatal(err)
	}
	if rule.AddressAtHome().IsValid() || told.Load().IsValid() {
		t.Errorf("after a reset, the rule holds %v and the reaction was told %v; want none", rule.AddressAtHome(),
			told.Load())
	}
}

// The guess is a private IPv4 address of an interface no container made, outside the tunnel's (D452 §4).
func TestHomeAddress_TheGuessIsAPrivateIPv4AddressOfNoContainerInterface(t *testing.T) {
	t.Parallel()
	interfaces := func() []home.Interface {
		return []home.Interface{
			{Name: "lo", Addresses: []netip.Addr{netip.MustParseAddr("127.0.0.1")}},
			{Name: "docker0", Addresses: []netip.Addr{netip.MustParseAddr("172.17.0.1")}},
			{Name: "orpheum0", Addresses: []netip.Addr{netip.MustParseAddr("10.77.0.2")}},
			{Name: "eth0", Addresses: []netip.Addr{
				netip.MustParseAddr("fd00::5"), netip.MustParseAddr("192.168.1.20"),
			}},
		}
	}
	rule := home.NewRule(home.Networks{NotHome: []netip.Prefix{netip.MustParsePrefix("10.77.0.0/24")}})
	running := keeperOver(t, storetest.OpenMigrated(t), home.AddressParts{Rule: rule, Interfaces: interfaces})
	if got := running.Guess(); got != netip.MustParseAddr("192.168.1.20") {
		t.Errorf("the guess is %v; want eth0's 192.168.1.20", got)
	}
}

// Every private IPv4 address a browser in the house may reach the machine by is listed, in order: not
// loopback or link-local, not IPv6, not a container network's, not a network the rule excepts.
func TestAddressesAtHome_AreEveryPrivateIPv4AddressOfNoContainerInterface(t *testing.T) {
	t.Parallel()
	interfaces := []home.Interface{
		{Name: "lo", Addresses: []netip.Addr{netip.MustParseAddr("127.0.0.1")}},
		{Name: "docker0", Addresses: []netip.Addr{netip.MustParseAddr("172.17.0.1")}},
		{Name: "eth0", Addresses: []netip.Addr{
			netip.MustParseAddr("fd00::5"), netip.MustParseAddr("192.168.1.20"),
			netip.MustParseAddr("169.254.3.4"), netip.MustParseAddr("8.8.4.4"),
		}},
		{Name: "eth1", Addresses: []netip.Addr{netip.MustParseAddr("10.0.0.7"), netip.MustParseAddr("10.77.0.2")}},
	}
	notHome := []netip.Prefix{netip.MustParsePrefix("10.77.0.0/24")}
	got := home.AddressesAtHome(interfaces, notHome)
	want := []netip.Addr{netip.MustParseAddr("192.168.1.20"), netip.MustParseAddr("10.0.0.7")}
	if !slices.Equal(got, want) {
		t.Errorf("AddressesAtHome = %v; want %v", got, want)
	}
}

// A core sharing the host's network (D454 §5) takes the default route's address as the address at
// home until one is learned or set, so the house's network, one of its own interfaces', is home and
// its first browser can teach; Docker's bridges stay not home, a proxy's container forwarding the
// internet arriving from one. A reset falls back to the guess (D452 §3).
func TestHomeAddress_ACoreOnTheHostsNetworkGuessesTheDefaultRoutesAddressUntilOneIsLearned(t *testing.T) {
	t.Parallel()
	rule := home.NewRule(home.Networks{Interfaces: []netip.Prefix{
		netip.MustParsePrefix("192.168.1.0/24"), netip.MustParsePrefix("172.17.0.0/16"),
	}})
	browser, proxy := netip.MustParseAddr("192.168.1.30"), netip.MustParseAddr("172.17.0.5")
	if rule.Contains(browser) {
		t.Fatal("before any address at home, the house's network, one of the core's own, was home")
	}
	guess := func() netip.Addr { return netip.MustParseAddr("192.168.1.20") }
	running := keeperOver(t, storetest.OpenMigrated(t), home.AddressParts{Rule: rule, DefaultRoute: guess})
	got := running.Known()
	if got.Address != guess() || got.Origin != home.OriginGuessed || !rule.Contains(browser) ||
		rule.Contains(proxy) || !running.IsLearning() {
		t.Fatalf("with the guess, the address at home is %+v, the browser home %v, the proxy's bridge home %v; "+
			"want the guess, the browser alone home, and still learning", got, rule.Contains(browser),
			rule.Contains(proxy))
	}
	running.Learn(t.Context(), guess(), "Firefox on Linux")
	got = running.Known()
	if got.Origin != home.OriginLearned || got.Device != "Firefox on Linux" || running.IsLearning() {
		t.Errorf("after a browser named the guessed address, the address at home is %+v; want it learned", got)
	}
	if err := running.settings.Reset(t.Context(), settings.AddressAtHome, nil); err != nil {
		t.Fatal(err)
	}
	if got := running.Known(); got.Address != guess() || got.Origin != home.OriginGuessed {
		t.Errorf("after a reset, the address at home is %+v; want the guess again", got)
	}
}

// Where Docker runs in a VM, the "host" a core shares its network with is the VM, and the house's
// requests arrive from the VM's network. An admin who keeps the machine's own address at setup,
// which no interface of the core holds, still administers: the default route's network stays home,
// as it was while it held the guess, and Docker's bridges stay away (D588 §5; the Intel Mac's
// install trial, 2026-11-29, where the first admin could administer nothing).
func TestHomeAddress_TheHostsNetworkStaysHomeWhenTheAddressSetIsOneNoInterfaceHolds(t *testing.T) {
	t.Parallel()
	rule := home.NewRule(home.Networks{Interfaces: []netip.Prefix{
		netip.MustParsePrefix("192.168.139.0/24"), netip.MustParsePrefix("172.17.0.0/16"),
	}})
	database := storetest.OpenMigrated(t)
	adminID := storetest.InsertUser(t, database, "owner", "admin")
	vmAddress := func() netip.Addr { return netip.MustParseAddr("192.168.139.2") }
	running := keeperOver(t, database, home.AddressParts{Rule: rule, DefaultRoute: vmAddress, LearnsOnlyHeld: true})
	if err := running.Set(t.Context(), netip.MustParseAddr("192.168.1.18"), adminID); err != nil {
		t.Fatal(err)
	}
	gateway, proxy := netip.MustParseAddr("192.168.139.1"), netip.MustParseAddr("172.17.0.5")
	if !rule.Contains(gateway) || rule.Contains(proxy) {
		t.Errorf("with the machine's address set, the VM's gateway is home %v and a bridge's proxy home %v; "+
			"want the gateway alone", rule.Contains(gateway), rule.Contains(proxy))
	}
	// A core in a container's own network has no host's network: its bridge stays away.
	bridged := home.NewRule(home.Networks{Interfaces: []netip.Prefix{netip.MustParsePrefix("172.17.0.0/16")}})
	inBridge := keeperOver(t, storetest.OpenMigrated(t), home.AddressParts{Rule: bridged})
	inBridge.Learn(t.Context(), netip.MustParseAddr("192.168.1.18"), "Firefox on Linux")
	if bridged.Contains(proxy) {
		t.Error("a core in a container's network, its address at home learned, counts its bridge home")
	}
}

// A core sharing the host's network learns only an address one of its interfaces holds: the Host a
// request names is the device's to write, and a device at home naming another private address does
// not repoint the server; an admin's set is not held to it (D452 §3).
func TestHomeAddress_ACoreOnTheHostsNetworkLearnsOnlyAnAddressItHolds(t *testing.T) {
	t.Parallel()
	interfaces := func() []home.Interface {
		return []home.Interface{
			{Name: "lo", Addresses: []netip.Addr{netip.MustParseAddr("127.0.0.1")}},
			{Name: "eth0", Addresses: []netip.Addr{netip.MustParseAddr("192.168.1.20")}},
		}
	}
	database := storetest.OpenMigrated(t)
	adminID := storetest.InsertUser(t, database, "owner", "admin")
	running := keeperOver(t, database, home.AddressParts{Interfaces: interfaces, LearnsOnlyHeld: true})
	running.Learn(t.Context(), netip.MustParseAddr("192.168.1.66"), "a guest's phone")
	if got := running.Known(); got.Address.IsValid() {
		t.Fatalf("after a request named an address no interface holds, the address at home is %+v; want none", got)
	}
	running.Learn(t.Context(), netip.MustParseAddr("192.168.1.20"), "Firefox on Linux")
	if got := running.Known(); got.Address != netip.MustParseAddr("192.168.1.20") || got.Origin != home.OriginLearned {
		t.Fatalf("after a request named eth0's address, the address at home is %+v; want it learned", got)
	}
	if err := running.Set(t.Context(), netip.MustParseAddr("192.168.1.30"), adminID); err != nil {
		t.Fatalf("an admin's set of an address no interface holds = %v; want it kept", err)
	}
	if got := running.Known(); got.Address != netip.MustParseAddr("192.168.1.30") {
		t.Errorf("after an admin's set, the address at home is %+v; want 192.168.1.30", got)
	}
}

// A core in a container's own network guesses nothing: its default route is Docker's bridge, and
// taking it would make the internet, arriving from that bridge, home (D452 §3).
func TestHomeAddress_ACoreInAContainersNetworkGuessesNothing(t *testing.T) {
	t.Parallel()
	rule := home.NewRule(home.Networks{Interfaces: []netip.Prefix{netip.MustParsePrefix("172.18.0.0/16")}})
	running := keeperOver(t, storetest.OpenMigrated(t), home.AddressParts{Rule: rule})
	if got := running.Known(); got.Address.IsValid() || rule.Contains(netip.MustParseAddr("172.18.0.1")) {
		t.Errorf("the address at home is %+v and the bridge's gateway home %v; want none and not home", got,
			rule.Contains(netip.MustParseAddr("172.18.0.1")))
	}
}

// The default route's address is its interface's private IPv4 address, never a container interface's.
func TestDefaultRouteAddress_IsTheDefaultRoutesInterfacesPrivateIPv4AddressButNoContainers(t *testing.T) {
	t.Parallel()
	header := "Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT\n"
	interfaces := []home.Interface{
		{Name: "docker0", Addresses: []netip.Addr{netip.MustParseAddr("172.17.0.1")}},
		{Name: "enp3s0", Addresses: []netip.Addr{netip.MustParseAddr("fd00::5"), netip.MustParseAddr("192.168.1.20")}},
	}
	for _, each := range []struct {
		name, table string
		want        netip.Addr
	}{
		{"the host's", header + "enp3s0\t0001A8C0\t00000000\t0001\t0\t0\t0\t00FFFFFF\t0\t0\t0\n" +
			"enp3s0\t00000000\t0101A8C0\t0003\t0\t0\t100\t00000000\t0\t0\t0\n", netip.MustParseAddr("192.168.1.20")},
		{"Docker's bridge", header + "docker0\t00000000\t010011AC\t0003\t0\t0\t0\t00000000\t0\t0\t0\n", netip.Addr{}},
		{"none", header + "enp3s0\t0001A8C0\t00000000\t0001\t0\t0\t0\t00FFFFFF\t0\t0\t0\n", netip.Addr{}},
	} {
		if got := home.DefaultRouteAddress(each.table, interfaces); got != each.want {
			t.Errorf("with %s default route, the address is %v; want %v", each.name, got, each.want)
		}
	}
}

// A guess may be wrong once a request from home names the server by a private address no interface
// holds: Docker in a VM, whose default route is the VM's (D588 §2). A request naming an address held,
// or one not private, is no such evidence, and once the address is learned or set it is not doubted.
func TestHomeAddress_TheGuessMayBeWrongOnceARequestNamesAnAddressNoInterfaceHolds(t *testing.T) {
	t.Parallel()
	vmAddress := netip.MustParseAddr("192.168.139.2")
	interfaces := func() []home.Interface {
		return []home.Interface{{Name: "eth0", Addresses: []netip.Addr{vmAddress}}}
	}
	database := storetest.OpenMigrated(t)
	adminID := storetest.InsertUser(t, database, "owner", "admin")
	running := keeperOver(t, database, home.AddressParts{
		Interfaces: interfaces, DefaultRoute: func() netip.Addr { return vmAddress }, LearnsOnlyHeld: true,
	})
	running.Learn(t.Context(), netip.MustParseAddr("8.8.8.8"), "a phone")
	if running.GuessMayBeWrong() {
		t.Error("after a request named a public address, the guess may be wrong; want it not doubted")
	}
	running.Learn(t.Context(), netip.MustParseAddr("192.168.111.18"), "Safari on a Mac")
	if known := running.Known(); known.Origin != home.OriginGuessed || !running.GuessMayBeWrong() {
		t.Errorf("after a request named an address no interface holds, the address at home is %+v, doubted %v;"+
			" want the guess, doubted", known, running.GuessMayBeWrong())
	}
	if err := running.Set(t.Context(), netip.MustParseAddr("192.168.111.18"), adminID); err != nil {
		t.Fatal(err)
	}
	if running.GuessMayBeWrong() {
		t.Error("an address set is doubted; want only a guess to be")
	}
}

// vmParts are a Mac's core's, in Docker's VM with its ports published: its container's eth0 on the
// VM's bridge carries the default route, and every request of the house arrives from the bridge's
// gateway (D589 §2).
func vmParts(rule *home.Rule) home.AddressParts {
	container := netip.MustParseAddr("172.20.0.2")
	return home.AddressParts{
		Rule: rule, MachineIsAVM: true, DefaultRoute: func() netip.Addr { return container },
		Interfaces: func() []home.Interface {
			return []home.Interface{
				{Name: "lo", Addresses: []netip.Addr{netip.MustParseAddr("127.0.0.1")}},
				{Name: "eth0", Addresses: []netip.Addr{container}},
			}
		},
	}
}

// vmRule is the home rule of a core in Docker's VM: its loopback's and its bridge's networks.
func vmRule() *home.Rule {
	return home.NewRule(home.Networks{Interfaces: []netip.Prefix{
		netip.MustParsePrefix("127.0.0.0/8"), netip.MustParsePrefix("172.20.0.0/16"),
	}})
}

// In Docker's VM on a Mac, the core guesses no address from its interfaces, which are the VM's, yet
// the VM's network stays home so the house's first request can teach; that request's private IPv4
// address is learned though no interface holds it, and the next one the Mac moves to replaces it
// (D592). A guess the same machine made before (origin guessed, never written) is gone.
func TestHomeAddress_InDockersVMTheAddressARequestAtHomeNamesIsLearned(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	before := vmParts(vmRule())
	before.MachineIsAVM = false
	if got := keeperOver(t, database, before).Known(); got.Origin != home.OriginGuessed {
		t.Fatalf("without the VM's mark, the address at home is %+v; want the VM's guessed", got)
	}
	rule := vmRule()
	running := keeperOver(t, database, vmParts(rule))
	gateway := netip.MustParseAddr("172.20.0.1")
	if got := running.Known(); got.Address.IsValid() || running.Guess().IsValid() || !rule.Contains(gateway) {
		t.Fatalf("in the VM, the address at home is %+v, the setup page's guess %v, the gateway home %v; "+
			"want none, none and home", got, running.Guess(), rule.Contains(gateway))
	}
	mac := netip.MustParseAddr("192.168.1.18")
	running.Learn(t.Context(), mac, "Safari on a Mac")
	if got := running.Known(); got.Address != mac || got.Origin != home.OriginLearned || !rule.Contains(gateway) {
		t.Fatalf("after a request named the Mac's address, the address at home is %+v, the gateway home %v; "+
			"want it learned and the gateway home", got, rule.Contains(gateway))
	}
	moved := netip.MustParseAddr("192.168.1.19")
	running.Learn(t.Context(), moved, "Safari on a Mac")
	if got := running.Known(); got.Address != moved {
		t.Errorf("after the Mac's address changed, the address at home is %+v; want %v", got, moved)
	}
}

// In Docker's VM a request still teaches no public, loopback or link-local address, none of the VM's
// (the container's own, its gateway's, another container's on its bridge), and no name, which the
// VM's resolver answers, not the house's (D592).
func TestHomeAddress_InDockersVMTheVMsAndNoPrivateAddressStayRefused(t *testing.T) {
	t.Parallel()
	parts := vmParts(vmRule())
	parts.Resolve = func(context.Context, string) ([]netip.Addr, error) {
		return []netip.Addr{netip.MustParseAddr("192.168.1.50")}, nil
	}
	running := keeperOver(t, storetest.OpenMigrated(t), parts)
	running.LearnName(t.Context(), "macbook.local", "Safari on a Mac")
	for _, refused := range []string{"8.8.8.8", "127.0.0.1", "169.254.1.1", "172.20.0.2", "172.20.0.1", "172.20.0.7"} {
		running.Learn(t.Context(), netip.MustParseAddr(refused), "a phone")
	}
	if got := running.Known(); got.Address.IsValid() {
		t.Errorf("after a name and refused addresses, the address at home is %+v; want none", got)
	}
}

// In Docker's VM an admin's set address is never replaced by a request's (D592, D452 §4).
func TestHomeAddress_InDockersVMAnAdminsSetIsKept(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	adminID := storetest.InsertUser(t, database, "owner", "admin")
	running := keeperOver(t, database, vmParts(vmRule()))
	set := netip.MustParseAddr("192.168.1.18")
	if err := running.Set(t.Context(), set, adminID); err != nil {
		t.Fatal(err)
	}
	running.Learn(t.Context(), netip.MustParseAddr("192.168.1.66"), "a guest's phone")
	if got := running.Known(); got.Address != set || got.Origin != home.OriginSet {
		t.Errorf("after a request named another address, the address at home is %+v; want the admin's %v", got, set)
	}
}
