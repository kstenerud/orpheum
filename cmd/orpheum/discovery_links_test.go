// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"log/slog"
	"net/netip"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/link"
	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/core/turn"
	"github.com/kstenerud/orpheum/internal/deployment"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// The discovery finds the core by Watch Together's links and membership devices as by accounts'
// (discovery-core.md K7): each link's hash, used or not, as a link admits while its session lasts
// (D867 §4), and a joined device's locator are registered, and an offer under either is proven under
// its key.
func TestLinksOf_TheDiscoveryFindsTheCoreByWatchTogethersLinksAndLocators(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	fakeClock := clocktest.NewFake(time.Date(2026, 10, 14, 12, 0, 0, 0, time.UTC))
	accounts := auth.NewService(database, fakeClock, rand.Reader, settingstest.Seeded(t, database))
	sessions := together.NewHub(fakeClock, rand.Reader, nil, slog.New(slog.DiscardHandler))
	unused, used, joined := twoLinksOneUsed(t, sessions)
	unusedHash, usedHash := rootOf(t, unused.Link).LocateHash(), rootOf(t, used.Link).LocateHash()
	links, locators, err := linksOf(accounts, sessions)(t.Context())
	registered := []string{}
	for _, each := range links {
		registered = append(registered, each.LocateHash)
	}
	slices.Sort(registered)
	wantLinks := []string{unusedHash, usedHash}
	slices.Sort(wantLinks)
	if err != nil || !slices.Equal(registered, wantLinks) {
		t.Errorf("the links registered are %+v, %v; want both Watch Together links'", links, err)
	}
	if !slices.Equal(locators, []string{link.LocatorHash(joined.Locator)}) {
		t.Errorf("the locators registered are %v; want the joined device's", locators)
	}
	// An offer by the link is proven under its root (D776 §12), one by the device under its credential.
	root, found, err := linkRootOf(accounts, sessions)(t.Context(), unusedHash)
	if err != nil || !found || !bytes.Equal(root.Key(), rootOf(t, unused.Link).Key()) {
		t.Errorf("an offer under the unused link's hash is proven under root %x (%v, %v); want the link's",
			root.Key(), found, err)
	}
	offerKey := offerKeyOf(accounts, sessions)
	want := proof.SessionOfferKey(joined.MembershipCredential)
	key, keyErr := offerKey(t.Context(), link.LocatorHash(joined.Locator))
	if keyErr != nil || !bytes.Equal(key, want) {
		t.Errorf("an offer under the locator is proven under %x, %v; want %x", key, keyErr, want)
	}
	for name, hash := range map[string]string{"an unused": unusedHash, "a used": usedHash} {
		if _, err = offerKey(t.Context(), hash); !errors.Is(err, auth.ErrNoOfferKey) {
			t.Errorf("an offer key by %s link's hash gave %v; want auth.ErrNoOfferKey, a link proving by its root",
				name, err)
		}
	}
	if _, found, err = linkRootOf(accounts, sessions)(t.Context(), usedHash); err != nil || !found {
		t.Errorf("a used link's root was found (%v, %v); want it, the link admitting still", found, err)
	}
}

// twoLinksOneUsed opens a session with two links and joins by the second, returning both links and
// the joining.
func twoLinksOneUsed(t *testing.T, sessions *together.Hub) (unused, used together.LinkMade, joined together.Joined) {
	t.Helper()
	opened, err := sessions.Open(t.Context(), together.Person{UserID: 1, Name: "host"}, 0)
	if err != nil {
		t.Fatal(err)
	}
	if unused, err = sessions.AddLink(t.Context(), opened.SessionID, 1, "a friend", "https://core.test"); err != nil {
		t.Fatal(err)
	}
	if used, err = sessions.AddLink(t.Context(), opened.SessionID, 1, "my partner", "https://core.test"); err != nil {
		t.Fatal(err)
	}
	if joined, err = sessions.Join(t.Context(), used.Secret, "Pat", nil, together.Leaving{}); err != nil {
		t.Fatal(err)
	}
	return unused, used, joined
}

// rootOf is the root of the link text.
func rootOf(t *testing.T, text string) proof.LinkRoot {
	t.Helper()
	read, err := link.Read(text)
	if err != nil {
		t.Fatal(err)
	}
	root, err := read.Root()
	if err != nil {
		t.Fatal(err)
	}
	return root
}

// A Google Cast device a Watch Together guest by link cast to proves its first offers under its grant's
// key, passed on under the locator of the guest's device that asked for it, while the grant waits and
// the guest is in (D518 §1); the locator of no member's device passes on none.
func TestFurtherOfferKeysOf_AWatchTogetherGuestsGrantIsProvenUnderTheirDevicesLocator(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	fakeClock := clocktest.NewFake(time.Date(2026, 11, 18, 12, 0, 0, 0, time.UTC))
	accounts := auth.NewService(database, fakeClock, rand.Reader, settingstest.Seeded(t, database))
	sessions := together.NewHub(fakeClock, rand.Reader, nil, slog.New(slog.DiscardHandler))
	opened, err := sessions.Open(t.Context(), together.Person{UserID: 1, Name: "host"}, 0)
	if err != nil {
		t.Fatal(err)
	}
	made, err := sessions.AddLink(t.Context(), opened.SessionID, 1, "a friend", "https://core.test")
	if err != nil {
		t.Fatal(err)
	}
	joined, err := sessions.Join(t.Context(), made.Secret, "Pat", nil, together.Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	grant, err := accounts.IssueMembershipGuestGrant(
		auth.GrantMembership{SessionID: joined.SessionID, MemberID: joined.MemberID}, "Living Room TV")
	if err != nil {
		t.Fatal(err)
	}
	further := furtherOfferKeysOf(accounts, sessions)
	keys, err := further(t.Context(), link.LocatorHash(joined.Locator))
	if err != nil || len(keys) != 1 || !bytes.Equal(keys[0], proof.GuestGrantOfferKey(grant)) {
		t.Errorf("under the guest's locator the further keys are %x, %v; want their grant's", keys, err)
	}
	if keys, err = further(t.Context(), link.LocatorHash("no one's")); err != nil || len(keys) != 0 {
		t.Errorf("under no member's locator the further keys are %x, %v; want none", keys, err)
	}
	if err = sessions.Eject(t.Context(), joined.SessionID, 1, joined.MemberID); err != nil {
		t.Fatal(err)
	}
	if keys, err = further(t.Context(), link.LocatorHash(joined.Locator)); err != nil || len(keys) != 0 {
		t.Errorf("under a removed guest's locator the further keys are %x, %v; want none", keys, err)
	}
}

// fixedSecrets is a TURN secret kept in memory.
type fixedSecrets struct{ value secrets.Value }

func (kept fixedSecrets) Open(context.Context, secrets.Name) (secrets.Value, error) {
	return kept.value, nil
}

func (fixedSecrets) Set(context.Context, secrets.Name, secrets.Value, *int64) error { return nil }

// The core hands its discovery its own relay, over UDP and TCP, with credentials of the found kind
// the relay admits; a core that relays nothing hands none (the discovery protocol's §2.4).
func TestRelayForFound_HandsTheDiscoveryTheCoresRelayWithFreshCredentials(t *testing.T) {
	t.Parallel()
	logger := slog.New(slog.DiscardHandler)
	issuer := &turn.Issuer{Address: "11.22.44.146:3478", Secrets: fixedSecrets{value: secrets.NewValue("s")}}
	servers := relayForFound(issuer, logger)(t.Context())
	if len(servers) != 1 || len(servers[0].URLs) != 2 ||
		servers[0].URLs[0] != "turn:11.22.44.146:3478?transport=udp" ||
		!strings.HasSuffix(servers[0].Username, ":found") || servers[0].Credential == "" {
		t.Errorf("the relay handed the discovery is %+v; want its addresses with found credentials", servers)
	}
	if none := relayForFound(nil, logger)(t.Context()); len(none) != 0 {
		t.Errorf("a core that relays nothing handed %+v", none)
	}
}

// The relay a server runs hands members credentials that last as long as its setting says, and is
// reached at the public address and the listen's port (the constants sweep, 2026-10-20).
func TestNewICEIssuer_ReadsTheServersSettingAndIsAtThePublicAddress(t *testing.T) {
	t.Parallel()
	var config Config
	config.TURN.PublicAddress, config.TURN.Listen = "11.22.44.146", ":3478"
	var opened openedServices
	opened.settings = settingstest.Seeded(t, storetest.OpenMigrated(t))
	settingstest.Set(t, opened.settings, settings.VoiceRelayCredentialHours, "3")
	issuer := newICEIssuer(config, opened, slog.New(slog.DiscardHandler))
	if issuer == nil || issuer.Address != "11.22.44.146:3478" || issuer.Settings == nil {
		t.Fatalf("the relay's issuer is %+v; want one at 11.22.44.146:3478 with the server's settings", issuer)
	}
	if hours, err := issuer.Settings.Duration(t.Context(), settings.VoiceRelayCredentialHours); err != nil ||
		hours != 3*time.Hour {
		t.Errorf("the issuer reads %s, %v; want the 3 hours set", hours, err)
	}
}

// A server with no relay still hands Watch Together's members its STUN servers, so a listener who has
// not pressed talk offers an address someone outside the house can reach (D406).
func TestNewICEIssuer_HandsMembersTheSTUNServersWithNoRelay(t *testing.T) {
	t.Parallel()
	var config Config
	config.WebRTC.STUNServers = []string{"stun:stun.example.org:3478"}
	var opened openedServices
	opened.settings = settingstest.Seeded(t, storetest.OpenMigrated(t))
	issuer := newICEIssuer(config, opened, slog.New(slog.DiscardHandler))
	now := time.Date(2026, 11, 2, 20, 0, 0, 0, time.UTC)
	servers, err := issuer.ICEServersFor(t.Context(), turn.Membership{SessionID: 1, MemberID: 2}, now)
	if err != nil || len(servers) != 1 || strings.Join(servers[0].URLs, " ") != "stun:stun.example.org:3478" {
		t.Errorf("a server with no relay hands its members %+v (%v); want its STUN server", servers, err)
	}
	if found := relayForFound(issuer, slog.New(slog.DiscardHandler))(t.Context()); len(found) != 0 {
		t.Errorf("a server with no relay hands its discovery %+v; want nothing, STUN being the members'", found)
	}
}

// Each heartbeat sends the addresses the config names beside the router's mappings, as configured
// candidates (the protocol's §2.4).
func TestHeartbeatCandidates_SendTheConfiguredAddressesBesideTheMapped(t *testing.T) {
	t.Parallel()
	var config Config
	config.Discovery.ConfiguredAddresses = []string{"11.22.44.146:443"}
	mapped := discoveryproto.Candidate{Address: "203.0.113.9", Port: 51234, Source: discoveryproto.SourceMapped}
	mappings := func() []discoveryproto.Candidate { return []discoveryproto.Candidate{mapped} }
	got := heartbeatCandidates(config, mappings, noAddress)()
	if !slices.Contains(got, mapped) || !slices.Contains(got, discoveryproto.Candidate{
		Address: "11.22.44.146", Port: 443, Source: discoveryproto.SourceConfigured,
	}) {
		t.Errorf("the heartbeat's candidates are %+v; want the mapped one and the configured one", got)
	}
}

// A core in a container sends none of the addresses its interfaces hold, only what is mapped and
// configured; one on its machine sends them too (the owner, 2026-10-14).
func TestHeartbeatCandidates_InAContainerSendNoInterfaceAddresses(t *testing.T) {
	t.Parallel()
	var config Config
	config.HTTPS.Listen = ":443"
	config.Discovery.ConfiguredAddresses = []string{"11.22.44.146:443"}
	none := func() []discoveryproto.Candidate { return nil }
	got := heartbeatCandidates(config, none, noAddress)()
	want := []discoveryproto.Candidate{{Address: "11.22.44.146", Port: 443, Source: discoveryproto.SourceConfigured}}
	if !slices.Equal(got, want) {
		t.Errorf("a core told to send no interface addresses sends %+v; want the configured one alone", got)
	}
	config.Discovery.SendInterfaceAddresses = true
	withInterfaces := heartbeatCandidates(config, none, noAddress)()
	if len(withInterfaces) != len(publicOrAtHome(interfaceCandidates(443), noAddress()))+1 {
		t.Errorf("a core told to send them sends %+v; want its interfaces' beside the configured", withInterfaces)
	}
}

// Each heartbeat sends a nonce for the discovery's outside probe that the core's own echo
// recognises, the one answer only this core can give from outside (the protocol's §2.6).
func TestDiscoveryParts_TheProbesNonceIsOneTheEchoRecognises(t *testing.T) {
	t.Parallel()
	var config Config
	var opened openedServices
	opened.reachability = newReachability(config, opened)
	parts := discoveryParts(config, opened, nil, nil, nil, slog.New(slog.DiscardHandler))
	nonce, err := parts.ProbeNonce()
	if err != nil || !opened.reachability.Recognises(nonce) {
		t.Errorf("the heartbeat's probe nonce is %q, %v; want one the echo recognises", nonce, err)
	}
}

// A pending core asks whether it is claimed as often as the server's setting says, as an admin set it
// (the owner, 2026-10-20: constants become settings).
func TestDiscoveryParts_APendingCoreAsksAsOftenAsTheServersSettingSays(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	var config Config
	var opened openedServices
	opened.settings = settingstest.Seeded(t, storetest.OpenMigrated(t))
	opened.reachability = newReachability(config, opened)
	key := settings.DiscoveryPendingCheckEverySeconds
	if err := opened.settings.Set(ctx, map[string]json.RawMessage{string(key): json.RawMessage("7")}, nil,
		false); err != nil {
		t.Fatal(err)
	}
	parts := discoveryParts(config, opened, nil, nil, nil, slog.New(slog.DiscardHandler))
	if parts.Settings == nil {
		t.Fatal("the discovery's parts have no settings; a pending core asks at the starting value")
	}
	if every, err := parts.Settings.Duration(ctx, key); err != nil || every != 7*time.Second {
		t.Errorf("the discovery reads %s = %s, %v; want the 7 s an admin set", key, every, err)
	}
}

// The hourly release check reads the server's shouldCheckForUpdates, so an admin's off holds (D861 §6).
func TestDiscoveryParts_TheReleaseCheckReadsTheServersShouldCheckForUpdates(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	var config Config
	var opened openedServices
	opened.settings = settingstest.Seeded(t, storetest.OpenMigrated(t))
	opened.reachability = newReachability(config, opened)
	settingstest.Set(t, opened.settings, settings.ShouldCheckForUpdates, "false")
	parts := discoveryParts(config, opened, nil, nil, nil, slog.New(slog.DiscardHandler))
	if parts.Switches == nil {
		t.Fatal("the discovery's parts have no switches; the release check runs whatever an admin set")
	}
	if isOn, err := parts.Switches.Bool(ctx, settings.ShouldCheckForUpdates); err != nil || isOn {
		t.Errorf("the discovery reads %s = %v, %v; want the off an admin set", settings.ShouldCheckForUpdates,
			isOn, err)
	}
}

// The port mapping asks for as long a lease as the server's setting says (the constants sweep,
// 2026-10-20).
func TestPortMappingParts_TheLeaseIsTheServersSetting(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	var config Config
	var opened openedServices
	opened.settings = settingstest.Seeded(t, storetest.OpenMigrated(t))
	settingstest.Set(t, opened.settings, settings.PortMappingLeaseSeconds, "900")
	parts := portMappingParts(config, opened, func() discovery.Status { return discovery.Status{} },
		slog.New(slog.DiscardHandler))
	if parts.Settings == nil {
		t.Fatal("the port mapping's parts have no settings; it asks at the starting values")
	}
	lease, err := parts.Settings.Duration(ctx, settings.PortMappingLeaseSeconds)
	if err != nil || lease != 15*time.Minute {
		t.Errorf("the port mapping reads a lease of %s, %v; want the 900 s set", lease, err)
	}
}

// In a container, port mapping asks the router the deployment names, searching for it there, to forward
// to the machine's address at home and its published port (item 15 of the owner's comments of
// 2026-11-02); naming none, it says so rather than asking Docker's bridge.
func TestPortMappingParts_InAContainerAskTheNamedRouterForTheMachinesAddress(t *testing.T) {
	t.Parallel()
	var config Config
	config.Discovery.Router, config.HTTPS.Listen = "192.168.1.1", ":8443"
	parts := portMappingParts(config, openedServices{}, func() discovery.Status { return discovery.Status{} },
		slog.New(slog.DiscardHandler))
	router, err := parts.Gateway()
	if err != nil || router != netip.MustParseAddr("192.168.1.1") {
		t.Errorf("the router asked is %s, %v; want the one named, 192.168.1.1", router, err)
	}
	if parts.ForwardTo == nil || parts.ForwardTo().IsValid() {
		t.Error("with no address at home known, the router is asked to forward somewhere; want nowhere yet")
	}
	atHome := netip.MustParseAddr("192.168.1.20")
	forwardTo := forwardTo(config, func() netip.Addr { return atHome })
	if want := netip.MustParseAddrPort("192.168.1.20:8443"); forwardTo() != want {
		t.Errorf("the router is asked to forward to %s; want the machine's address at home, %s", forwardTo(), want)
	}
	if parts.SearchAddress != "192.168.1.1:1900" {
		t.Errorf("UPnP's search goes to %s; want the router itself, 192.168.1.1:1900", parts.SearchAddress)
	}
	config.Discovery.Router = ""
	parts = portMappingParts(config, openedServices{}, func() discovery.Status { return discovery.Status{} },
		slog.New(slog.DiscardHandler))
	if _, err := parts.Gateway(); err == nil || !strings.Contains(err.Error(), "lan.router") {
		t.Errorf("with no router named, the gateway is %v; want an error naming lan.router", err)
	}
}

// The discovery's realm reaches the accounts, and the realm sign-ins it passes on are checked by the
// away-from-home keys the accounts make from each person's password (D297 §3; D527 §2.2).
func TestDiscoveryParts_TheRealmAndItsSignInsGoToTheAccounts(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	database := storetest.OpenMigrated(t)
	var config Config
	var opened openedServices
	opened.auth = auth.NewService(database, clocktest.NewFake(time.Date(2026, 10, 15, 9, 0, 0, 0, time.UTC)),
		rand.Reader, settingstest.Seeded(t, database))
	keySalt := []byte("a core's own 16b")
	opened.keySalt = keySalt
	opened.auth.SetKeySalt(keySalt)
	opened.together = together.NewHub(clocktest.NewFake(time.Date(2026, 10, 17, 9, 0, 0, 0, time.UTC)), rand.Reader,
		nil, slog.New(slog.DiscardHandler))
	opened.reachability = newReachability(config, opened)
	parts := discoveryParts(config, opened, nil, nil, nil, slog.New(slog.DiscardHandler))
	// The heartbeat carries the salt, so a sign-in page away from home makes the same key (D527 §2.2).
	if !bytes.Equal(parts.KeySalt, keySalt) {
		t.Errorf("the discovery's parts carry key salt %q; want the core's, %q", parts.KeySalt, keySalt)
	}
	parts.OnRealm("karlnas")
	karl := auth.NewUser{Name: "karl", Password: "a password", Role: auth.RoleUser}
	if _, err := opened.auth.CreateUser(ctx, karl); err != nil {
		t.Fatal(err)
	}
	person := proof.RealmPerson("karlnas", "karl")
	key := proof.PersonKey(keySalt, "karl", "a password")
	got, err := parts.RealmSignIn(ctx, person, proof.RealmAsk(key, "karlnas", person))
	if err != nil || !bytes.Equal(got, key) {
		t.Errorf("karl's realm sign-in through the parts = %x, %v; want his key", got, err)
	}
}

// A live hand-off's code proves the offers the discovery passes on for its person, so the client
// origin it was handed to reaches the core over WebRTC (D308 §4); and a waiting guest grant's key
// proves those passed on under its sender's locator, so a Google Cast device holding the grant
// reaches it to trade it (D465 §2).
func TestDiscoveryParts_AHandOffsCodeAndAGuestGrantProveOffers(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	database := storetest.OpenMigrated(t)
	var config Config
	var opened openedServices
	opened.auth = auth.NewService(database, clocktest.NewFake(time.Date(2026, 10, 17, 9, 0, 0, 0, time.UTC)),
		rand.Reader, settingstest.Seeded(t, database))
	opened.together = together.NewHub(clocktest.NewFake(time.Date(2026, 10, 17, 9, 0, 0, 0, time.UTC)), rand.Reader,
		nil, slog.New(slog.DiscardHandler))
	opened.reachability = newReachability(config, opened)
	parts := discoveryParts(config, opened, nil, nil, nil, slog.New(slog.DiscardHandler))
	parts.OnRealm("karlnas")
	karl := auth.NewUser{Name: "karl", Password: "a password", Role: auth.RoleUser}
	if _, err := opened.auth.CreateUser(ctx, karl); err != nil {
		t.Fatal(err)
	}
	code, err := opened.auth.HandOff(ctx, "karl", "a password", "192.0.2.1",
		auth.NewDevice{Name: "Firefox on Linux", Platform: "web"})
	if err != nil {
		t.Fatal(err)
	}
	if parts.FurtherOfferKeys == nil {
		t.Fatal("the parts give the discovery no further keys")
	}
	keys, err := parts.FurtherOfferKeys(ctx, proof.RealmPerson("karlnas", "karl"))
	if err != nil || len(keys) != 1 || !bytes.Equal(keys[0], proof.HandOffOfferKey(code)) {
		t.Errorf("karl's hand-off keys through the parts are %d, %v; want his live code's", len(keys), err)
	}
	issued, err := opened.auth.SignIn(ctx, "karl", "a password", "192.0.2.1",
		auth.NewDevice{Name: "Chrome on a laptop", Platform: "web"})
	if err != nil {
		t.Fatal(err)
	}
	sender, err := opened.auth.Authenticate(ctx, issued.Token)
	if err != nil {
		t.Fatal(err)
	}
	grant, err := opened.auth.IssueGuestGrant(sender, "Living room TV")
	if err != nil {
		t.Fatal(err)
	}
	keys, err = parts.FurtherOfferKeys(ctx, link.LocatorHash(issued.Locator))
	if err != nil || len(keys) != 1 || !bytes.Equal(keys[0], proof.GuestGrantOfferKey(grant)) {
		t.Errorf("the keys under the sender's locator through the parts are %d, %v; want its grant's",
			len(keys), err)
	}
}

// noAddress is an address at home not known.
func noAddress() netip.Addr { return netip.Addr{} }

// A core in a container sends the address at home it learned or was set, at its HTTPS port, read
// afresh at each heartbeat, so devices at home reach it in the house (D452 §3, D462 §10.6).
func TestHeartbeatCandidates_SendTheAddressAtHomeAsTheKeeperHoldsIt(t *testing.T) {
	t.Parallel()
	var config Config
	config.HTTPS.Listen = ":8443"
	none := func() []discoveryproto.Candidate { return nil }
	var atHome netip.Addr
	candidates := heartbeatCandidates(config, none, func() netip.Addr { return atHome })
	if got := candidates(); len(got) != 0 {
		t.Errorf("with no address at home, the heartbeat sends %+v; want nothing", got)
	}
	atHome = netip.MustParseAddr("192.168.1.20")
	want := discoveryproto.Candidate{
		Address: "192.168.1.20", Port: 8443, Source: discoveryproto.SourceConfigured, Scope: discoveryproto.ScopeLAN,
	}
	if got := candidates(); !slices.Equal(got, []discoveryproto.Candidate{want}) {
		t.Errorf("once learned, the heartbeat sends %+v; want the address at home at the HTTPS port", got)
	}
}

// A Mac's core, in Docker's VM, sends its discovery the address at home it learned, at its HTTPS port,
// though told to send its interfaces' addresses: they are the VM's, and never hold the Mac's (D592).
func TestHeartbeatCandidates_OnAMacSendTheAddressAtHomeNoInterfaceHolds(t *testing.T) {
	t.Parallel()
	var config Config
	config.HTTPS.Listen = ":8444"
	config.Discovery.SendInterfaceAddresses, config.Server.InstallRoute = true, string(deployment.ByMac)
	none := func() []discoveryproto.Candidate { return nil }
	// No machine running the tests holds this one: it is the last host of a /8 no lab hands out.
	atHome := func() netip.Addr { return netip.MustParseAddr("10.255.255.254") }
	want := discoveryproto.Candidate{
		Address: "10.255.255.254", Port: 8444, Source: discoveryproto.SourceConfigured, Scope: discoveryproto.ScopeLAN,
	}
	if got := heartbeatCandidates(config, none, atHome)(); !slices.Contains(got, want) {
		t.Errorf("on a Mac, the heartbeat sends %+v; want the address at home at the HTTPS port", got)
	}
}
