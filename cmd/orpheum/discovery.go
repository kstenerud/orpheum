// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/netip"
	"os"
	"slices"
	"strings"
	"time"

	"github.com/pion/webrtc/v4"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/core/identity"
	"github.com/kstenerud/orpheum/internal/core/portmap"
	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/core/turn"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
)

// newDiscovery is the core's side of its discovery (D273): its identity key, made on first start
// beside secret.key, and the service that enrols with a discovery when an admin asks and answers the
// WebRTC offers it passes on through answerer.
func newDiscovery(
	config Config, opened openedServices, answerer discovery.Answerer, onClaimed func(context.Context),
	mapped *portmap.Service, logger *slog.Logger,
) (*discovery.Service, error) {
	key, err := identity.LoadOrMake(opened.directories, rand.Reader)
	if err != nil {
		return nil, err
	}
	installation, err := identity.LoadOrMakeInstallation(opened.directories, rand.Reader)
	if err != nil {
		return nil, err
	}
	parts := discoveryParts(config, opened, answerer, onClaimed, mapped, logger)
	parts.Key, parts.InstallationID = key, installation
	return discovery.New(parts)
}

// discoveryParts is what the core's side of its discovery is made of, but for its identity key:
// what it tells its discovery in each heartbeat, and what it answers the offers passed on to it with.
func discoveryParts(
	config Config, opened openedServices, answerer discovery.Answerer, onClaimed func(context.Context),
	mapped *portmap.Service, logger *slog.Logger,
) discovery.Parts {
	voiceRelay := relayForFound(newICEIssuer(config, opened, logger), logger)
	return discovery.Parts{
		Files: opened.directories, Settings: opened.settings, Switches: opened.settings,
		HTTP: opened.outboundClient, Clock: clock.System{},
		Logger: logger, Version: thisBuild().Version, APIMajor: api.PrefixMajor, Suggested: discovery.Suggested(),
		Publisher:  discovery.Publisher(),
		Candidates: heartbeatCandidates(config, mapped.Candidates, opened.addressAtHome.Address),
		Answerer:   answerer, OnClaimed: onClaimed,
		OnKeyChanged: renewAfterKeyChange(opened.certificates, logger),
		Random:       rand.Reader,
		Links:        linksOf(opened.auth, opened.together), OfferKey: offerKeyOf(opened.auth, opened.together),
		LinkRoot:         linkRootOf(opened.auth, opened.together),
		FurtherOfferKeys: furtherOfferKeysOf(opened.auth, opened.together),
		// A person's realm key is made for the realm the discovery finds the core by, and checks the
		// realm sign-ins it passes on (D297 §3).
		RealmSignIn: opened.auth.TakeRealmSignIn, OnRealm: opened.auth.SetRealm,
		TURN:                    withOwnRelay(opened.ownRelay, voiceRelay),
		ProbeNonce:              opened.reachability.ProbeNonce,
		KeySalt:                 opened.keySalt,
		HasCertificate:          opened.certificates.hasDiscoveryCertificate,
		ConfiguredHouseNetworks: config.Discovery.houseNetworks(),
		Healthy:                 databaseHealth(opened.database),
	}
}

// databaseHealth is the core's health as its discovery's ping needs it: the core holds its realm
// only while it can read its database (D437 §2).
func databaseHealth(database *store.Database) func(context.Context) error {
	return func(ctx context.Context) error {
		if database == nil {
			return errors.New("the database is not open")
		}
		if _, err := database.SizeBytes(ctx); err != nil {
			return fmt.Errorf("read the database: %w", err)
		}
		return nil
	}
}

// heartbeatCandidates is what the core may be reached at, read afresh for each heartbeat: the machine's own
// public addresses and, of its private ones, the address at home alone (publicOrAtHome), the router's
// mappings, and the addresses the config names (the protocol's §2.4); in a container that sees none of
// the machine's addresses and is told none at home, the address at home as it is now, learned or set,
// at the HTTPS port (D452 §3), as in Docker's VM on a Mac or Windows, whose interfaces hold the VM's
// addresses alone and never the machine's (D592, D594).
func heartbeatCandidates(
	config Config, mapped func() []discoveryproto.Candidate, atHome func() netip.Addr,
) func() []discoveryproto.Candidate {
	return func() []discoveryproto.Candidate {
		var candidates []discoveryproto.Candidate
		if seesTheMachinesNetwork(config) {
			candidates = publicOrAtHome(interfaceCandidates(httpsPort(config)), atHome())
		} else if address := atHome(); address.IsValid() && httpsPort(config) != 0 {
			candidates = append(candidates, discoveryproto.Candidate{
				Address: address.String(), Port: httpsPort(config), Source: discoveryproto.SourceConfigured,
				Scope: discoveryproto.ScopeLAN,
			})
		}
		return append(append(candidates, mapped()...), config.Discovery.configuredCandidates()...)
	}
}

// relayForFound is the core's own relay as its discovery hands it to the devices it finds the core
// for, with credentials fresh for each heartbeat (the protocol's §2.4); none for a core that relays
// nothing.
func relayForFound(issuer *turn.Issuer, logger *slog.Logger) func(ctx context.Context) []discoveryproto.ICEServer {
	return func(ctx context.Context) []discoveryproto.ICEServer {
		servers, err := issuer.ICEServersForFound(ctx, clock.System{}.Now())
		if err != nil {
			logger.WarnContext(ctx, "the relay's credentials were not made for the discovery",
				slogx.EventKey, "discoveryRelayCredentialsFailed", "err", err)
			return nil
		}
		return foundServers(servers)
	}
}

// linksOf is what a discovery finds the core by, as accounts and Watch Together keep it: every live
// link's locate hash and when it ends, and every live session's and membership device's locator's hash
// (discovery-core.md K7).
func linksOf(
	accounts *auth.Service, sessions *together.Hub,
) func(context.Context) ([]discovery.Link, []string, error) {
	return func(ctx context.Context) ([]discovery.Link, []string, error) {
		live, err := accounts.LiveLinks(ctx)
		if err != nil {
			return nil, nil, err
		}
		joining := sessions.LiveLinks()
		links := make([]discovery.Link, 0, len(live)+len(joining))
		for _, one := range live {
			links = append(links, discovery.Link{LocateHash: one.LocateHash, ExpiresAt: one.ExpiresAt})
		}
		for _, one := range joining {
			links = append(links, discovery.Link{LocateHash: one.LocateHash, ExpiresAt: one.ExpiresAt})
		}
		locators, err := accounts.LiveLocators(ctx)
		return links, append(locators, sessions.LiveLocators()...), err
	}
}

// linkRootOf is the root key of the live link whose locate hash is hash: one accounts keeps, else a
// Watch Together unused link's (D776 §12).
func linkRootOf(
	accounts *auth.Service, sessions *together.Hub,
) func(context.Context, string) (proof.LinkRoot, bool, error) {
	return func(ctx context.Context, hash string) (proof.LinkRoot, bool, error) {
		root, isLink, err := accounts.LinkRoot(ctx, hash)
		if err != nil || isLink {
			return root, isLink, err
		}
		root, isLink = sessions.LinkRoot(hash)
		return root, isLink, nil
	}
}

// offerKeyOf is what an offer under hash is proven under: a session's or a realm sign-in's person's,
// as accounts keeps them, else a Watch Together membership device's.
func offerKeyOf(accounts *auth.Service, sessions *together.Hub) func(context.Context, string) ([]byte, error) {
	return func(ctx context.Context, hash string) ([]byte, error) {
		key, err := accounts.OfferKey(ctx, hash)
		if !errors.Is(err, auth.ErrNoOfferKey) {
			return key, err
		}
		if key, isFound := sessions.OfferKey(hash); isFound {
			return key, nil
		}
		return nil, err
	}
}

// furtherOfferKeysOf are the further keys an offer under hash is proven under, as accounts keeps
// them: a live hand-off's, under the person a realm sign-in names (D308 §4), and a waiting guest
// grant's, under the locator of the session that asked for it (D465 §2), or, a Watch Together guest's
// by link, under the locator of a device of the membership that asked for it (D518 §1).
func furtherOfferKeysOf(
	accounts *auth.Service, sessions *together.Hub,
) func(context.Context, string) ([][]byte, error) {
	return func(ctx context.Context, hash string) ([][]byte, error) {
		guests, err := accounts.GuestGrantOfferKeys(ctx, hash)
		keys := append(accounts.HandOffOfferKeys(hash), guests...)
		if sessionID, memberID, isMember := sessions.MemberOfLocator(hash); isMember {
			keys = append(keys, accounts.MembershipGuestGrantOfferKeys(sessionID, memberID)...)
		}
		return keys, err
	}
}

// openReachedFromOutside opens what lets the server be reached from outside: its discovery, which
// passes the WebRTC offers it is sent on to answerer, and the certificates of its public name and
// of the names its discovery gives it, asking at once for each it lacks.
func openReachedFromOutside(
	ctx context.Context, config Config, opened openedServices, outside wiring, rtc *rtcapi.Server,
	logger *slog.Logger,
) (openedServices, error) {
	opened, err := openCertificates(config, opened, outside, logger)
	if err != nil {
		return opened, err
	}
	served := opened.certificates
	var discovered *discovery.Service
	onClaimed := func(ctx context.Context) {
		if useErr := served.useDiscoveryName(discovered.Status().CertificateName()); useErr != nil {
			logger.ErrorContext(ctx, "the certificate of the discovery's names could not be read",
				slogx.EventKey, "discoveryCertificateReadFailed", "err", useErr)
		}
		if _, queueErr := served.QueueRenewal(ctx); queueErr != nil {
			logger.ErrorContext(ctx, "the certificate of the discovery's names could not be asked for",
				slogx.EventKey, "discoveryCertificateAskFailed", "err", queueErr)
		}
	}
	opened.reachability = newReachability(config, opened)
	if opened.ownRelay, err = openOwnRelay(ctx, opened, logger); err != nil {
		return opened, err
	}
	mapped, err := newPortMapping(config, opened, func() discovery.Status { return discovered.Status() }, logger)
	if err != nil {
		return opened, err
	}
	discovered, err = newDiscovery(config, opened, rtc, onClaimed, mapped, logger)
	if err != nil {
		return opened, err
	}
	opened.auth.OnLinksChanged(discovered.LinksChanged)
	opened.together.OnLinksChanged(discovered.LinksChanged)
	// A code the core did not issue is claimed from the paid service, which a TV that knows no core
	// asked (D293 §2).
	opened.auth.ClaimDeviceCodesFrom(discovered)
	opened.auth.OnDeviceActivated(logActivation(logger))
	rtc.UseICEServers(func() []webrtc.ICEServer {
		return append(iceServersFor(config.WebRTC.STUNServers, discovered.Status().ICEServers),
			ownRelayForCore(context.WithoutCancel(ctx), opened.ownRelay)...)
	})
	// An offer through a relay while the core holds no fresh relay credential has the core ask its
	// discovery for one at once (hosted-relay.md, finding 3).
	rtc.AskForRelayCredentialWith(discovered.AskStandingForRelay)
	// A relay that gives no address in time is left out until the discovery says it announced itself
	// since, and the discovery is told (D567 §3).
	rtc.ReportRelayFailuresWith(discovered.ReportRelayFailure)
	rtc.UseRelayAnnouncements(func(name string) (time.Time, bool) {
		return relayAnnouncedAt(discovered.Status().ICEServers, name)
	})
	opened.discovery, opened.portMapping = discovered, mapped
	served.discoveryParts.DNS = discovered
	if useErr := served.useDiscoveryName(discovered.Status().CertificateName()); useErr != nil {
		return opened, useErr
	}
	_, err = served.QueueRenewal(ctx)
	return opened, err
}

// iceServersFor are the servers a WebRTC connection gathers through: the core's own STUN servers, and
// the TURN servers its discovery names with their credentials. The discovery's STUN servers are left
// out: an IPv6 address a STUN server finds names the house's network, from which an admin
// administers, so a discovery naming its own would make its network home (the Plex-chain review's
// L3). A relay's candidates never count as home (rtcapi's isOwnCandidate).
func iceServersFor(ownSTUN []string, named []discoveryproto.ICEServer) []webrtc.ICEServer {
	var servers []webrtc.ICEServer
	if len(ownSTUN) > 0 {
		servers = append(servers, webrtc.ICEServer{URLs: slices.Clone(ownSTUN)})
	}
	for _, server := range named {
		turnURLs := slices.DeleteFunc(slices.Clone(server.URLs), func(url string) bool {
			return strings.HasPrefix(url, "stun:") || strings.HasPrefix(url, "stuns:")
		})
		if len(turnURLs) > 0 {
			servers = append(servers, webrtc.ICEServer{
				URLs: turnURLs, Username: server.Username, Credential: server.Credential,
			})
		}
	}
	return servers
}

// stunServersFor are the STUN servers Watch Together's browsers find their public addresses through:
// the core's own, then its discovery's, each once (D406). The Plex-chain review's L3 keeps the
// discovery's from the core's own candidates (iceServersFor); a browser's are its own.
func stunServersFor(ownSTUN []string, named []discoveryproto.ICEServer) []string {
	servers := slices.Clone(ownSTUN)
	for _, server := range named {
		for _, url := range server.URLs {
			isSTUN := strings.HasPrefix(url, "stun:") || strings.HasPrefix(url, "stuns:")
			if isSTUN && !slices.Contains(servers, url) {
				servers = append(servers, url)
			}
		}
	}
	return servers
}

// newPortMapping keeps the core's HTTPS port open at the home router while its discovery publishes
// it and shouldMapPorts is on (D273 §7).
func newPortMapping(
	config Config, opened openedServices, standing func() discovery.Status, logger *slog.Logger,
) (*portmap.Service, error) {
	return portmap.New(portMappingParts(config, opened, standing, logger))
}

// portMappingParts are what the port mapping is made of: the server's settings among them, which say
// how long it asks for a mapping and how often again.
func portMappingParts(
	config Config, opened openedServices, standing func() discovery.Status, logger *slog.Logger,
) portmap.Parts {
	return portmap.Parts{
		Settings: opened.settings, HTTP: opened.outboundClient, Clock: clock.System{}, Logger: logger,
		Port: httpsPort(config),
		IsWanted: func(ctx context.Context) bool {
			if !standing().IsPublished() {
				return false
			}
			isOn, err := opened.settings.Bool(ctx, settings.ShouldMapPorts)
			if err != nil {
				logger.WarnContext(ctx, "port mapping: could not read shouldMapPorts; not mapping",
					slogx.EventKey, "portMappingSettingReadFailed", "err", err)
			}
			return isOn
		},
		Gateway:       portMappingGateway(config),
		ForwardTo:     forwardTo(config, opened.addressAtHome.Address),
		IPv6Addresses: portmap.GlobalIPv6Addresses,
		GatewayPort:   portmap.GatewayPort, SearchAddress: config.Discovery.searchAddress(),
	}
}

// errRouterUnnamed is a core in a container whose deployment names no router: its default route's
// gateway is its own network's bridge, which maps nothing for the house.
var errRouterUnnamed = errors.New("the core runs in a container, whose default route is its own network's " +
	"bridge, not the house's router: name the router as lan.router in the deployment's values file and " +
	"write the deployment again")

// errRouterUnnamedInTheVM is a core in Docker's VM, on a Mac or Windows, whose Network page names no router:
// its default route's gateway is the VM's, which maps nothing for the house (D593 §4).
var errRouterUnnamedInTheVM = errors.New("the core runs in Docker's VM on this Mac or Windows machine, " +
	"whose default route is the VM's gateway, not the house's router: name the router on the Network page")

// routesFile is Linux's IPv4 routing table.
const routesFile = "/proc/net/route"

// defaultGateway is the router of the machine's default IPv4 route, which port mapping asks.
func defaultGateway() (netip.Addr, error) {
	table, err := os.ReadFile(routesFile)
	if err != nil {
		return netip.Addr{}, fmt.Errorf("read the routing table: %w", err)
	}
	return portmap.GatewayOf(string(table))
}

// httpsPort is the port a client reaches the core on through its discovery, whose names are served
// over HTTPS: https.listen's; zero when it names none.
func httpsPort(config Config) int {
	return portOf(config.HTTPS.Listen)
}

// interfaceCandidates are the machine's own addresses at port: each public one (discoveryproto.IsPublic),
// and each private one marked as reachable only at home (discoveryproto.ScopeLAN). A core in a container sees the
// container's (discovery-core.md, Found while planning).
func interfaceCandidates(port int) []discoveryproto.Candidate {
	if port == 0 {
		return nil
	}
	addresses, err := net.InterfaceAddrs()
	if err != nil {
		return nil
	}
	return candidatesOf(addresses, port)
}

// publicOrAtHome is candidates without the private ones but the address at home, atHome: the
// machine's other private addresses are its containers' bridges (Docker's 172.18.0.1) and the like,
// which no device in the house reaches, and D452 §3 names the address at home as the one the
// discovery tells devices at home. With none known yet, no private address is sent.
func publicOrAtHome(candidates []discoveryproto.Candidate, atHome netip.Addr) []discoveryproto.Candidate {
	return slices.DeleteFunc(candidates, func(candidate discoveryproto.Candidate) bool {
		return candidate.Scope == discoveryproto.ScopeLAN &&
			(!atHome.IsValid() || candidate.Address != atHome.Unmap().String())
	})
}

// candidatesOf is interfaceCandidates' choice among addresses.
func candidatesOf(addresses []net.Addr, port int) []discoveryproto.Candidate {
	var candidates []discoveryproto.Candidate
	for _, address := range addresses {
		prefix, err := netip.ParsePrefix(address.String())
		if err != nil {
			continue
		}
		found := prefix.Addr().Unmap()
		candidate := discoveryproto.Candidate{
			Address: found.String(), Port: port, Source: discoveryproto.SourceInterface,
		}
		switch {
		case discoveryproto.IsPublic(found):
		case found.IsPrivate():
			candidate.Scope = discoveryproto.ScopeLAN
		default:
			// Loopback, link-local, carrier NAT, DS-Lite's own address: nobody reaches the core there.
			continue
		}
		candidates = append(candidates, candidate)
	}
	return candidates
}

// logActivation logs each device a code activates, who entered the code and for whom, so a device
// someone talked a person into activating is on the record (the device code audit's M4).
func logActivation(logger *slog.Logger) func(context.Context, auth.Activation) {
	return func(ctx context.Context, activated auth.Activation) {
		logger.InfoContext(ctx, "a device was activated by a code", slogx.EventKey, "deviceActivatedByCode",
			"byUser", activated.ByUserID, "forUser", activated.ForUserID, "device", activated.DeviceName,
			"platform", activated.Platform, "throughService", activated.IsThroughService)
	}
}

// relayAnnouncedAt is when the discovery last heard the relay named announce itself, by the TURN
// servers it names; false when it says nothing of that relay's announcements, as one before
// protocol 1.1 (D567 §3).
func relayAnnouncedAt(servers []discoveryproto.ICEServer, name string) (time.Time, bool) {
	for _, server := range servers {
		if server.AnnouncedAtMs <= 0 {
			continue
		}
		for _, each := range server.URLs {
			if rtcapi.RelayName(each) == name {
				return time.UnixMilli(server.AnnouncedAtMs), true
			}
		}
	}
	return time.Time{}, false
}

// renewAfterKeyChange asks for the certificates made under the server's old key to be renewed, by the
// one renewal job, once a change of key is kept: each is then due (D618 §2).
func renewAfterKeyChange(certificates *servedCertificates, logger *slog.Logger) func(context.Context) {
	return func(ctx context.Context) {
		if _, err := certificates.QueueRenewal(ctx); err != nil {
			logger.ErrorContext(ctx, "the certificates could not be asked for again after the key changed",
				slogx.EventKey, "rekeyCertificateAskFailed", "err", err)
		}
	}
}
