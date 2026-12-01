// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"log/slog"
	"net/netip"
	"os"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// houseInterfaces is a machine with a wired and a wireless address in the house, a Docker bridge, a
// loopback and a link-local address: only the first two are where a browser at home reaches it.
func houseInterfaces() []home.Interface {
	return []home.Interface{
		{Name: "lo", Addresses: []netip.Addr{netip.MustParseAddr("127.0.0.1")}},
		{Name: "eth0", Addresses: []netip.Addr{
			netip.MustParseAddr("192.168.1.20"), netip.MustParseAddr("169.254.9.9"),
		}},
		{Name: "docker0", Addresses: []netip.Addr{netip.MustParseAddr("172.17.0.1")}},
		{Name: "wlan0", Addresses: []netip.Addr{netip.MustParseAddr("10.0.0.7")}},
	}
}

// The magic link (D527 §1.2) is one for each address at home, on the HTTP port, carrying the code in
// the fragment, so no server log sees it.
func TestSetupReach_LinksOneForEachAddressAtHomeWithTheCodeInTheFragment(t *testing.T) {
	t.Parallel()
	reach := setupReach{port: 8096, interfaces: houseInterfaces}
	got := reach.links("7kqm-2xhp-9rtw")
	want := []string{
		"http://192.168.1.20:8096/#code=7kqm-2xhp-9rtw",
		"http://10.0.0.7:8096/#code=7kqm-2xhp-9rtw",
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("links = %v; want %v", got, want)
	}
}

// Port 80 is the scheme's own and is left out; no port known, or no address at home, makes no link, so
// the log falls back to the address in words.
func TestSetupReach_LeavesOutPort80AndMakesNoLinkWithoutAPortOrAnAddress(t *testing.T) {
	t.Parallel()
	if got := (setupReach{port: 80, interfaces: houseInterfaces}).links("code")[0]; got !=
		"http://192.168.1.20/#code=code" {
		t.Errorf("port 80 link = %q; want the port left out", got)
	}
	if got := (setupReach{port: 0, interfaces: houseInterfaces}).links("code"); len(got) != 0 {
		t.Errorf("with no port known: %v; want no link", got)
	}
	none := func() []home.Interface { return []home.Interface{{Name: "lo"}} }
	if got := (setupReach{port: 8096, interfaces: none}).links("code"); len(got) != 0 {
		t.Errorf("with no address at home: %v; want no link", got)
	}
}

// `orpheum setup-code` prints the code alone on the standard output, which the install script reads as
// the code, and the links that carry it on the standard error.
func TestSetupCode_PrintsTheCodeAloneAndTheLinksBesideIt(t *testing.T) {
	t.Parallel()
	config, path := testConfig(t)
	server := startServing(t, config, newCapturedLog("ready"), "ready", nil)
	// The server was handed its listener; the config on disk names the port the links carry.
	configFile := config.Instance.fullConfigPath()
	written, err := os.ReadFile(configFile)
	if err != nil {
		t.Fatal(err)
	}
	moved := strings.Replace(string(written), `listen = "127.0.0.1:0"`, `listen = "127.0.0.1:8096"`, 1)
	if moved == string(written) {
		t.Fatal("the test config names no listen address to move")
	}
	if err = os.WriteFile(configFile, []byte(moved), 0o600); err != nil { //nolint:gosec // G703: the test's own file
		t.Fatal(err)
	}
	var stdout, stderr bytes.Buffer
	status := commandSetupCode(t.Context(), invocation{
		arguments: []string{"--instance", path}, lookupEnv: noEnvironment, stdout: &stdout, stderr: &stderr,
		interfaces: houseInterfaces,
	})
	code := strings.TrimSpace(stdout.String())
	if status != exitSuccess || len(code) != len("AAAA-BBBB-CCCC") {
		t.Fatalf("setup-code = %d, stdout %q; want the code alone", status, stdout.String())
	}
	if want := "http://192.168.1.20:8096/#code=" + code; !strings.Contains(stderr.String(), want) {
		t.Errorf("setup-code's links = %q; want %q", stderr.String(), want)
	}
	if err = server.stop(); err != nil {
		t.Fatal(err)
	}
}

// The link to finish setting up is said on its own short line, the link alone beside the message,
// for a person who reads a NAS panel's log for the next step and passes a link by among a warning's
// fields.
func TestLogFinishSetup_SaysEachLinkAsALineOfItsOwn(t *testing.T) {
	t.Parallel()
	var logged bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logged, nil))
	links := (setupReach{port: 8440, interfaces: houseInterfaces}).links("abc")
	logFinishSetup(t.Context(), logger, links)
	lines := strings.Split(strings.TrimSpace(logged.String()), "\n")
	if len(lines) != len(links) || len(links) != 2 {
		t.Fatalf("logged %d lines for %d links:\n%s", len(lines), len(links), logged.String())
	}
	for index, line := range lines {
		want := `level=INFO msg="` + finishSetupMessage + `" logEvent=setupLinkShown link="` + links[index] + `"`
		if !strings.Contains(line, want) {
			t.Errorf("line %d does not say its link plainly at info: %s", index, line)
		}
	}
}

// An address at home known to reach the core, learned, set or the deployment's seed, is the one link:
// a core in a VM holds the VM's addresses, which no browser at home reaches (D588 §3).
func TestSetupReach_LinksTheAddressAtHomeAloneWhenOneIsKnown(t *testing.T) {
	t.Parallel()
	known := func() netip.Addr { return netip.MustParseAddr("192.168.111.18") }
	got := (setupReach{port: 8440, interfaces: houseInterfaces, known: known}).links("code")
	if want := []string{"http://192.168.111.18:8440/#code=code"}; strings.Join(got, " ") != strings.Join(want, " ") {
		t.Errorf("with an address at home known, links = %v; want %v", got, want)
	}
	none := func() netip.Addr { return netip.Addr{} }
	if got = (setupReach{port: 8440, interfaces: houseInterfaces, known: none}).links("code"); len(got) != 2 {
		t.Errorf("with none known, links = %v; want one for each address at home", got)
	}
}

// The address at home the log's link names is the one learned, set or seeded, never the default
// route's guess, which in a VM is the VM's own address (D588 §3).
func TestKnownAddressAtHome_IsTheOneLearnedOrSetButNotTheGuess(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	vmAddress := netip.MustParseAddr("192.168.139.2")
	keeper, err := home.NewAddressAtHome(t.Context(), home.AddressParts{
		Rule: home.NewRule(home.Networks{}), Settings: settingstest.Seeded(t, database), Database: database,
		Logger: slog.New(slog.DiscardHandler), DefaultRoute: func() netip.Addr { return vmAddress },
	})
	if err != nil {
		t.Fatal(err)
	}
	known := knownAddressAtHome(keeper)
	if keeper.Address() != vmAddress || known().IsValid() {
		t.Errorf("with the guess %v alone, the known address is %v; want none", keeper.Address(), known())
	}
	keeper.Learn(t.Context(), netip.MustParseAddr("192.168.111.18"), "device")
	if got := known(); got != netip.MustParseAddr("192.168.111.18") {
		t.Errorf("once one is learned, the known address is %v; want 192.168.111.18", got)
	}
}

// `orpheum setup-code`, which runs no server, links the deployment's seed when it names one (D588 §3).
func TestSetupCodesOf_LinkTheSeed(t *testing.T) {
	t.Parallel()
	var config Config
	config.Server.Listen, config.Discovery.AddressAtHomeSeed = "0.0.0.0:8440", "192.168.111.18"
	got := setupCodesOf(nil, config, wiring{interfaces: houseInterfaces}).reach.links("code")
	if want := "http://192.168.111.18:8440/#code=code"; len(got) != 1 || got[0] != want {
		t.Errorf("with a seed, links = %v; want %q alone", got, want)
	}
}

// Links made from the machine's interfaces alone are followed by a line in words naming the address to
// open instead, as a core in a VM holds the VM's addresses (D588 §4); none follows the address at home
// known, whose link opens.
func TestLogIfNoLinkOpens_SaysTheAddressInWordsBesideTheInterfacesLinks(t *testing.T) {
	t.Parallel()
	var logged bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logged, nil))
	logIfNoLinkOpens(t.Context(), logger, setupReach{port: 8440, interfaces: houseInterfaces}, "7kqm-2xhp-9rtw")
	want := `level=INFO msg="` + ifNoLinkOpensMessage +
		`" logEvent=setupAddressShown open="http://<this machine's address>:8440/#code=7kqm-2xhp-9rtw"`
	if !strings.Contains(logged.String(), want) {
		t.Errorf("beside the interfaces' links the log says:\n%s\nwant %s", logged.String(), want)
	}
	logged.Reset()
	known := func() netip.Addr { return netip.MustParseAddr("192.168.111.18") }
	logIfNoLinkOpens(t.Context(), logger, setupReach{port: 8440, interfaces: houseInterfaces, known: known}, "code")
	if logged.Len() != 0 {
		t.Errorf("beside the address at home known, the log says %q; want nothing", logged.String())
	}
	if got := (setupReach{port: 80, interfaces: houseInterfaces}).ifNoLinkOpens("code"); got !=
		"http://<this machine's address>/#code=code" {
		t.Errorf("on port 80 the line is %q; want the port left out", got)
	}
}
