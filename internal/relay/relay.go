// SPDX-License-Identifier: AGPL-3.0-or-later

package relay

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"strconv"

	pionturn "github.com/pion/turn/v4"

	"github.com/kstenerud/orpheum/discovery/relaycred"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/platform/turnserver"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// Mode is whose relay this is: the hosted service's (D558), or one household's own (D604).
type Mode string

const (
	// ModeHosted is the hosted relay, its secrets from a file shared with the discoveries it
	// announces to. It is the zero Mode.
	ModeHosted Mode = ""
	// ModeHousehold is a household's own relay: no secrets file and no announcements, a secret for
	// each core paired to it by a printed code, kept in its state directory (the plan's §5).
	ModeHousehold Mode = "household"
)

// Config is where the relay listens, what it tells its clients and whose credentials it admits.
type Config struct {
	// Mode is whose relay this is.
	Mode Mode
	// StateDir is a household relay's state directory: its pairing key, its open code and its
	// cores' secrets. A hosted relay has none.
	StateDir string
	// Name is the relay's DNS name, which the discovery names it by and its certificate is for.
	Name string
	// PublicAddress is the IPv4 address the relay's clients reach it at, and the one address a
	// relayed datagram may go to or come from (D558 §4, D560).
	PublicAddress net.IP
	// Listen is where TURN is served over UDP and TCP on one port, ":3478".
	Listen string
	// ListenTLS is where TURN over TLS is served, ":443". Its port is not Listen's.
	ListenTLS string
	// RelayPortMin and RelayPortMax are the UDP ports relayed datagrams flow through, both
	// included. They are bound on Listen's host.
	RelayPortMin, RelayPortMax uint16
	// CertificateFile and KeyFile are the TLS certificate chain and its key, in PEM, read again
	// when either changes. A household relay may have neither: its TLS listener then serves the
	// pairing alone, and its clients reach it by `turn:` (D604 §2).
	CertificateFile, KeyFile string
	// Secrets are those a hosted relay's credentials may be made under: one or several, each at
	// least 32 bytes. A household relay's come from its state directory.
	Secrets []relaycred.Secret
	// Announce are the discoveries the relay announces itself to each minute an allocation on
	// PublicAddress works (D567 §1). A secret no entry names is announced to no one.
	Announce []Announce
}

// Parts are what the relay needs besides its config.
type Parts struct {
	Clock  clock.Clock
	Logger *slog.Logger
	// HTTP posts the announcements, with a timeout; needed when Config.Announce names any.
	HTTP *http.Client
	// Random makes a household relay's pairing key and its cores' secrets; needed in ModeHousehold.
	Random io.Reader
	// Recent is the relay process's recent log, which a household relay answers its paired cores'
	// problem reports from (proposals-2026-12-02 E3d); nil keeps none, and such a relay answers that
	// it keeps none.
	Recent *slogx.Recent
	// afterDrop, when set, is told of each datagram the relay drops, with why: tests wait on it.
	afterDrop func(reason string)
}

// Relay is the hosted TURN relay (D558): closed to all but a household's own core and clients, at
// the household's rate, recording what each allocation carried and nothing of what it was.
type Relay struct {
	server      *pionturn.Server
	address     net.Addr
	tlsAddress  net.Addr
	stopDays    context.CancelFunc
	daysStopped chan struct{}
	ledger      *ledger
	// announced is closed once the announcer has stopped, or at once when there is none.
	announced chan struct{}
}

// Start serves TURN on config.Listen over UDP and TCP and on config.ListenTLS over TLS, until Close.
func Start(ctx context.Context, config Config, parts Parts) (*Relay, error) {
	if err := checkStart(config, parts); err != nil {
		return nil, err
	}
	host, _, err := net.SplitHostPort(config.Listen)
	if err != nil {
		return nil, fmt.Errorf("the relay's listen address %q: %w", config.Listen, err)
	}
	// Datagrams between two allocations go to the relayed sockets' own host, not out to the
	// public address and back, which a VPS behind a 1:1 NAT may not loop.
	bound := net.ParseIP(host)
	if bound == nil || bound.IsUnspecified() {
		host, bound = "0.0.0.0", net.IPv4(127, 0, 0, 1)
	}
	picker := newSecretPicker(config.Secrets)
	served, err := prepareTLS(ctx, config, parts, picker)
	if err != nil {
		return nil, err
	}
	listened, err := listen(ctx, config)
	if err != nil {
		return nil, err
	}
	packets, streams, secured := listened.packets, listened.streams, listened.secured
	ledger := newLedger(ctx, config.PublicAddress, bound, parts, portOf(secured.Addr()))
	relayed := func() pionturn.RelayAddressGenerator {
		return &closedRelays{ledger: ledger, RelayAddressGeneratorPortRange: &pionturn.RelayAddressGeneratorPortRange{
			RelayAddress: config.PublicAddress, Address: host,
			MinPort: config.RelayPortMin, MaxPort: config.RelayPortMax,
		}}
	}
	// Every permission is granted, and the relayed sockets alone keep the relay closed (D560):
	// pion refuses one with no error code, which Firefox takes as the relay having failed, and
	// a browser asks one for each of the core's candidates.
	permit := func(net.Addr, net.IP) bool { return true }
	tlsStreams := served.listener(ctx, secured)
	server, err := pionturn.NewServer(pionturn.ServerConfig{
		Realm:         relaycred.Realm,
		AuthHandler:   ledger.authHandler(picker),
		QuotaHandler:  ledger.mayAllocate,
		EventHandler:  ledger.events(),
		LoggerFactory: turnserver.Loggers(ctx, parts.Logger),
		PacketConnConfigs: []pionturn.PacketConnConfig{{
			PacketConn:            &inspectedPackets{PacketConn: packets, picker: picker},
			RelayAddressGenerator: relayed(), PermissionHandler: permit,
		}},
		ListenerConfigs: []pionturn.ListenerConfig{
			{
				Listener:              &inspectedStreams{Listener: streams, picker: picker},
				RelayAddressGenerator: relayed(), PermissionHandler: permit,
			},
			{
				Listener:              &inspectedStreams{Listener: tlsStreams, picker: picker},
				RelayAddressGenerator: relayed(), PermissionHandler: permit,
			},
		},
	})
	if err != nil {
		_ = packets.Close()    //nolint:errcheck // the start's error is the one to report
		_ = streams.Close()    //nolint:errcheck // the start's error is the one to report
		_ = tlsStreams.Close() //nolint:errcheck // the start's error is the one to report
		return nil, fmt.Errorf("start the relay: %w", err)
	}
	daysCtx, stopDays := context.WithCancel(ctx)
	relay := &Relay{
		server: server, address: packets.LocalAddr(), tlsAddress: secured.Addr(), stopDays: stopDays,
		daysStopped: make(chan struct{}), ledger: ledger, announced: make(chan struct{}),
	}
	guard.Go(daysCtx, parts.Logger, "relayLedger", func() {
		defer close(relay.daysStopped)
		ledger.keep(daysCtx)
	})
	guard.Go(daysCtx, parts.Logger, "relayAnnounce", func() { relay.announce(daysCtx, config, parts) })
	parts.Logger.InfoContext(ctx, "the relay is serving", slog.String(slogx.EventKey, "relayStarted"),
		slog.String("name", config.Name), slog.String("listen", relay.address.String()),
		slog.String("listenTls", relay.tlsAddress.String()), slog.String("mode", config.modeName()),
		slog.Int("secrets", len(picker.held())))
	return relay, nil
}

// tlsServing is what the relay's TLS listener serves: TURN under its certificate, which a
// household relay may lack, and a household relay's pairing.
type tlsServing struct {
	certificate *certificateFiles
	desk        *pairingDesk
}

// prepareTLS reads the certificate, and a household relay's state.
func prepareTLS(ctx context.Context, config Config, parts Parts, picker *secretPicker) (tlsServing, error) {
	var served tlsServing
	var err error
	if config.CertificateFile != "" || config.Mode == ModeHosted {
		served.certificate, err = loadCertificateFiles(ctx, config.CertificateFile, config.KeyFile, parts.Logger)
		switch {
		case err != nil && config.Mode == ModeHousehold && errors.Is(err, fs.ErrNotExist):
			parts.Logger.WarnContext(ctx,
				"the relay's certificate is not there yet; it pairs, and serves TURN over TLS once it is",
				slog.String(slogx.EventKey, "relayCertificateAwaited"), slog.Any("err", err))
			served.certificate = awaitCertificateFiles(ctx, config.CertificateFile, config.KeyFile, parts.Logger)
		case err != nil:
			return served, err
		}
	}
	if config.Mode == ModeHousehold {
		if served.desk, err = openHousehold(config, parts, picker); err != nil {
			return served, err
		}
	}
	return served, nil
}

// listener serves secured: TURN over TLS alone for the hosted relay, and the pairing beside it for
// a household's.
func (served tlsServing) listener(ctx context.Context, secured net.Listener) net.Listener {
	if served.desk != nil {
		return newPairingListener(ctx, secured, served.desk, served.certificate)
	}
	return tls.NewListener(secured, &tls.Config{MinVersion: tls.VersionTLS12, GetCertificate: served.certificate.get})
}

// openHousehold reads a household relay's state, its pairing key made at its first start, binds
// each paired core's secret to its household, and is the desk that pairs more.
func openHousehold(config Config, parts Parts, picker *secretPicker) (*pairingDesk, error) {
	store := stateStore{directory: config.StateDir}
	record, err := store.loadState(parts.Random)
	if err != nil {
		return nil, err
	}
	for _, core := range record.Cores {
		secret, secretErr := relaycred.NewSecret([]byte(core.Secret))
		if secretErr != nil {
			return nil, fmt.Errorf("the relay's state: a core's secret: %w", secretErr)
		}
		picker.bind(core.Household, secret)
	}
	return newPairingDesk(store, record, parts, picker)
}

// modeName is the mode as the relay's start logs it.
func (config Config) modeName() string {
	if config.Mode == ModeHousehold {
		return string(ModeHousehold)
	}
	return "hosted"
}

// checkStart refuses a configuration that is not whole, and one that announces with no HTTP client.
func checkStart(config Config, parts Parts) error {
	if err := config.check(); err != nil {
		return err
	}
	if len(config.Announce) > 0 && parts.HTTP == nil {
		return errors.New("the relay announces with no HTTP client")
	}
	if config.Mode == ModeHousehold && parts.Random == nil {
		return errors.New("a household relay has no randomness to make its secrets with")
	}
	return nil
}

// announce has the relay announce itself to each discovery config names until ctx ends (D567 §1).
func (relay *Relay) announce(ctx context.Context, config Config, parts Parts) {
	defer close(relay.announced)
	if len(config.Announce) == 0 {
		return
	}
	announcing := &announcer{
		name: config.Name, targets: config.Announce, parts: parts, states: make([]string, len(config.Announce)),
		target: &net.UDPAddr{IP: config.PublicAddress, Port: portOf(relay.address)},
	}
	announcing.keep(ctx)
}

// listeners are the relay's: UDP and TCP on one port, and TCP for TLS.
type listeners struct {
	packets          net.PacketConn
	streams, secured net.Listener
}

// listen listens over UDP and TCP on one port, and over TCP for TLS.
func listen(ctx context.Context, config Config) (listeners, error) {
	packets, streams, err := turnserver.ListenOnOnePort(ctx, config.Listen, (&net.ListenConfig{}).Listen)
	if err != nil {
		return listeners{}, fmt.Errorf("start the relay: %w", err)
	}
	secured, err := (&net.ListenConfig{}).Listen(ctx, "tcp", config.ListenTLS)
	if err != nil {
		_ = packets.Close() //nolint:errcheck // the listen's error is the one to report
		_ = streams.Close() //nolint:errcheck // the listen's error is the one to report
		return listeners{}, fmt.Errorf("start the relay's TLS: %w", err)
	}
	return listeners{packets: packets, streams: streams, secured: secured}, nil
}

// check is why config cannot start a relay, or nil.
func (config Config) check() error {
	if err := config.checkMode(); err != nil {
		return err
	}
	switch {
	case config.PublicAddress.To4() == nil:
		return errors.New("the relay's public address must be an IPv4 address")
	case config.Name == "" && len(config.Announce) > 0:
		return errors.New("the relay announces with no name: name it as the discovery names it")
	case config.RelayPortMin == 0 || config.RelayPortMax < config.RelayPortMin:
		return fmt.Errorf("the relayed ports %d to %d are no range", config.RelayPortMin, config.RelayPortMax)
	}
	for _, announce := range config.Announce {
		if err := announce.check(); err != nil {
			return err
		}
	}
	_, plain, plainErr := net.SplitHostPort(config.Listen)
	_, secured, securedErr := net.SplitHostPort(config.ListenTLS)
	if plainErr == nil && securedErr == nil && plain == secured && plain != "0" {
		return fmt.Errorf("TURN and TURN over TLS both on port %s; each needs its own", plain)
	}
	return nil
}

// checkMode is why config's mode cannot start with the rest of config, or nil.
func (config Config) checkMode() error {
	switch config.Mode {
	case ModeHosted:
		switch {
		case len(config.Secrets) == 0:
			return errors.New("the relay admits no credential: it has no secret")
		case config.StateDir != "":
			return errors.New("a hosted relay keeps no state directory; only a household relay does")
		}
	case ModeHousehold:
		switch {
		case config.StateDir == "":
			return errors.New("a household relay needs a state directory for its pairings")
		case len(config.Secrets) > 0:
			return errors.New("a household relay's secrets are its pairings', not a secrets file's")
		case len(config.Announce) > 0:
			return errors.New("a household relay announces itself to no discovery")
		case (config.CertificateFile == "") != (config.KeyFile == ""):
			return errors.New("a household relay's certificate and key come both or neither")
		}
	default:
		return fmt.Errorf("the relay's mode %q is neither hosted nor household", config.Mode)
	}
	return nil
}

// portOf is address's port, or 0.
func portOf(address net.Addr) int {
	_, port, err := net.SplitHostPort(address.String())
	if err != nil {
		return 0
	}
	number, err := strconv.Atoi(port)
	if err != nil {
		return 0
	}
	return number
}

// Address is where TURN is served over UDP and TCP, its port chosen when Listen named none.
func (relay *Relay) Address() net.Addr { return relay.address }

// TLSAddress is where TURN over TLS is served.
func (relay *Relay) TLSAddress() net.Addr { return relay.tlsAddress }

// Dropped is how many datagrams the relay has dropped: to or from anything that is not the
// household's other end, or beyond its rate.
func (relay *Relay) Dropped() int64 { return relay.ledger.dropped.Load() }

// Close stops the relay and every allocation on it.
func (relay *Relay) Close() error {
	relay.stopDays()
	<-relay.daysStopped
	<-relay.announced
	if err := relay.server.Close(); err != nil {
		return fmt.Errorf("stop the relay: %w", err)
	}
	return nil
}
