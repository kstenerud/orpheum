// SPDX-License-Identifier: AGPL-3.0-or-later

package ownrelay

import (
	"context"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/netip"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/discovery/relaycred"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/turn"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/platform/turnserver"
	"github.com/kstenerud/orpheum/internal/relay/relaypair"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// StateFileName is the persistent file the paired relay is kept in: its address, the household's
// name and the relay's pinned key. The secret is sealed in the secrets store, never here.
const StateFileName = "own-relay.json"

// TURNPort is the port a household relay serves TURN on, its `listen`'s default: the pairing names
// the relay's TLS listener alone, so the core takes the relay's TURN at this port of its IP.
const TURNPort = 3478

// DefaultTLSPort is the pairing listener's port when the address typed names none: the relay's
// `listen_tls` default.
const DefaultTLSPort = "443"

// testEvery is how often the core tests its relay with one allocation (the plan's §5, flow 3).
const testEvery = time.Minute

// testWithin bounds one test: pion's retransmissions would otherwise take most of the minute.
const testWithin = 20 * time.Second

// Lifetimes of the credentials the core makes (the plan's §5, flow 2).
const (
	clientLifetime = 15 * time.Minute
	coreLifetime   = time.Hour
)

// ErrAddress is an address that names no relay by IP: the relay is named by IP (D604 §2), and
// `orpheum relay code` prints it so.
var ErrAddress = errors.New("the relay's address is not an IP address, with or without a port")

// ErrNotPaired is a relay that did not pair: one not reached, or one that refused or failed the
// pairing, as ErrCodeRefused, ErrVersion, ErrNotTheRelay or another error beside it says.
var ErrNotPaired = errors.New("the relay did not pair")

// ErrCodeForm is a code that is not a pairing code's form, refused before the relay is dialled.
var ErrCodeForm = errors.New("not a pairing code")

// Test is how the relay's last test went.
type Test string

const (
	// TestNotYet is a relay not yet tested since the core started or paired it. It is left out until
	// it passes.
	TestNotYet Test = "untested"
	// TestPassed is a relay that made an allocation at its last test.
	TestPassed Test = "passed"
	// TestFailed is a relay that made none at its last test: it is left out of `turn` and of the
	// core's own ICE servers until it passes again.
	TestFailed Test = "failed"
)

// Standing is the own relay as the Remote access page shows it.
type Standing struct {
	IsPaired bool
	// Address is the relay's pairing address, IP and port, as the core dialled it.
	Address string
	// Fingerprint is the relay's key's fingerprint, as `orpheum relay code` printed it.
	Fingerprint string
	PairedAt    time.Time
	Test        Test
	// TestedAt is when the last test ended; zero before the first.
	TestedAt time.Time
}

// Files keeps the paired relay's state: internal/core/instancedir.
type Files interface {
	ReadPersistentFile(name string) ([]byte, error)
	WritePersistentFile(name string, contents []byte) error
	RemovePersistentFile(name string) error
}

// Secrets seals the relay's secret: internal/core/secrets.
type Secrets interface {
	Open(ctx context.Context, name secrets.Name) (secrets.Value, error)
	Set(ctx context.Context, name secrets.Name, value secrets.Value, setByUserID *int64) error
}

// Rates reads the relayed rate: settings.Service.
type Rates interface {
	Int(ctx context.Context, key settings.Key) (int64, error)
}

// Parts is what the service is made of.
type Parts struct {
	Files   Files
	Secrets Secrets
	Rates   Rates
	Clock   clock.Clock
	Logger  *slog.Logger
	// CoreID is the core's own lasting id, which the household's name is made from.
	CoreID string
	// TURNPort is the relay's TURN port: TURNPort, but in tests.
	TURNPort uint16
	// Pair pairs with a relay: Pair, but in tests.
	Pair func(ctx context.Context, address, typedCode, coreID string) (Paired, error)
	// Roots are the CAs a relay's TURN over TLS certificate is proven to: nil, the system's, but in
	// tests.
	Roots *x509.CertPool
}

// record is the state file's shape.
type record struct {
	Address   string `json:"address"`
	Household string `json:"household"`
	// PublicKey is the pinned key's encoding, its type inside it (D617 §1): 32 bytes bare are
	// Ed25519, as every file before the type was; any other algorithm is typed. A separate type
	// field would be ignored by an older core (pkg/strictjson takes an unknown field), which would
	// read the bytes as Ed25519; proof.ParseKey, the one reader of a typed key, reads it.
	PublicKey   []byte `json:"publicKey"`
	Fingerprint string `json:"fingerprint"`
	PairedAtMs  int64  `json:"pairedAtMs"`
}

// UnmarshalJSON reads the state file as it is written, or as a core before this one wrote it, its
// pairing's time as pairedAt in Unix seconds (D783 §7): the next write keeps it as pairedAtMs, in
// milliseconds. The older reading goes after one release.
func (kept *record) UnmarshalJSON(data []byte) error {
	type written record
	var read struct {
		written
		PairedAt json.RawMessage `json:"pairedAt"`
	}
	if err := strictjson.Unmarshal(data, &read); err != nil {
		return fmt.Errorf("read the own relay's state: %w", err)
	}
	if len(read.PairedAt) > 0 && read.PairedAtMs == 0 {
		var pairedAtSeconds int64
		if err := strictjson.Unmarshal(read.PairedAt, &pairedAtSeconds); err != nil {
			return fmt.Errorf("read the own relay's pairedAt: %w", err)
		}
		read.PairedAtMs = pairedAtSeconds * 1000
	}
	*kept = record(read.written)
	return nil
}

// Service is the core's own relay: the pairing, the credentials made from its secret, and the
// test each minute that decides whether it is handed out (the plan's §5).
type Service struct {
	parts Parts
	// tests wakes Run for a test at once, after a pairing.
	tests chan struct{}
	// testWithin bounds one test: testWithin, but shorter in tests.
	testWithin time.Duration

	mutex    sync.Mutex
	paired   *record
	secret   secrets.Value
	test     Test
	testedAt time.Time
	// secured is where the relay serves TURN over TLS by the name its certificate proves,
	// host:port, as its last passing test found it; "" when it serves none (provenName).
	secured string
}

// New reads the paired relay, if any. A relay whose secret cannot be opened is not paired: the
// admin pairs it again.
func New(ctx context.Context, parts Parts) (*Service, error) {
	if parts.Pair == nil {
		parts.Pair = Pair
	}
	if parts.TURNPort == 0 {
		parts.TURNPort = TURNPort
	}
	service := &Service{parts: parts, tests: make(chan struct{}, 1), testWithin: testWithin, test: TestNotYet}
	contents, err := parts.Files.ReadPersistentFile(StateFileName)
	if errors.Is(err, instancedir.ErrNotFound) {
		return service, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read the own relay's state: %w", err)
	}
	var kept record
	if err = strictjson.Unmarshal(contents, &kept); err != nil {
		return nil, fmt.Errorf("read the own relay's state: %w", err)
	}
	if _, err = proof.ParseKey(kept.PublicKey); err != nil {
		return nil, fmt.Errorf("read the own relay's state: its pinned key: %w", err)
	}
	secret, err := parts.Secrets.Open(ctx, secrets.OwnRelaySecret)
	if err != nil {
		parts.Logger.WarnContext(ctx, "own relay: its secret cannot be opened; pair it again",
			slog.String(slogx.EventKey, "ownRelaySecretUnopenable"), slog.String("relay", kept.Address),
			slog.Any("err", err))
		return service, nil
	}
	service.paired, service.secret = &kept, secret
	return service, nil
}

// PairWith pairs the core with the relay at address by the code it printed, seals the secret it
// sends and keeps its key; the relay is tested at once and handed out once it passes. A relay
// paired before is replaced.
func (service *Service) PairWith(ctx context.Context, address, typedCode string, setByUserID int64) error {
	dialled, err := pairingAddress(address)
	if err != nil {
		return err
	}
	if _, err = relaypair.ReadCode(typedCode); err != nil {
		return fmt.Errorf("%w: %w", ErrCodeForm, err)
	}
	paired, err := service.parts.Pair(ctx, dialled.String(), typedCode, service.parts.CoreID)
	if err != nil {
		return fmt.Errorf("%w: %w", ErrNotPaired, err)
	}
	if err = service.parts.Secrets.Set(ctx, secrets.OwnRelaySecret, paired.Secret, &setByUserID); err != nil {
		return fmt.Errorf("seal the own relay's secret: %w", err)
	}
	kept := record{
		Address: dialled.String(), Household: paired.Household, PublicKey: paired.PublicKey.Encoding(),
		Fingerprint: paired.FingerprintText, PairedAtMs: service.parts.Clock.Now().UnixMilli(),
	}
	contents, err := json.MarshalIndent(kept, "", "  ")
	if err != nil {
		return fmt.Errorf("write the own relay's state: %w", err)
	}
	if err = service.parts.Files.WritePersistentFile(StateFileName, contents); err != nil {
		return fmt.Errorf("write the own relay's state: %w", err)
	}
	service.mutex.Lock()
	service.paired, service.secret, service.test, service.testedAt = &kept, paired.Secret, TestNotYet, time.Time{}
	service.secured = ""
	service.mutex.Unlock()
	service.parts.Logger.InfoContext(ctx, "own relay: paired",
		slog.String(slogx.EventKey, "ownRelayPaired"), slog.String("relay", kept.Address),
		slog.String("fingerprint", kept.Fingerprint))
	select {
	case service.tests <- struct{}{}:
	default:
	}
	return nil
}

// Unpair forgets the paired relay: it is handed out no more, and tested no more. Its sealed secret
// stays until a pairing replaces it, opened by nothing, since no state file names the relay.
func (service *Service) Unpair(ctx context.Context) error {
	if err := service.parts.Files.RemovePersistentFile(StateFileName); err != nil {
		return fmt.Errorf("remove the own relay's state: %w", err)
	}
	service.mutex.Lock()
	was := service.paired
	service.paired, service.secret, service.test, service.testedAt = nil, secrets.Value{}, TestNotYet, time.Time{}
	service.secured = ""
	service.mutex.Unlock()
	if was != nil {
		service.parts.Logger.InfoContext(ctx, "own relay: unpaired",
			slog.String(slogx.EventKey, "ownRelayUnpaired"), slog.String("relay", was.Address))
	}
	return nil
}

// pairingAddress is the relay's TLS listener the admin typed: an IP, and its port or the default.
func pairingAddress(typed string) (netip.AddrPort, error) {
	if address, err := netip.ParseAddrPort(typed); err == nil {
		return address, nil
	}
	if ip, err := netip.ParseAddr(typed); err == nil {
		return netip.ParseAddrPort(net.JoinHostPort(ip.String(), DefaultTLSPort))
	}
	return netip.AddrPort{}, ErrAddress
}

// Standing is the relay as the page shows it.
func (service *Service) Standing() Standing {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	if service.paired == nil {
		return Standing{Test: service.test}
	}
	return Standing{
		IsPaired: true, Address: service.paired.Address, Fingerprint: service.paired.Fingerprint,
		PairedAt: time.UnixMilli(service.paired.PairedAtMs).UTC(), Test: service.test, TestedAt: service.testedAt,
	}
}

// ForClients is the relay as the core's heartbeat names it in `turn`, with client credentials for a
// quarter of an hour; none while it is unpaired or has not passed its last test.
func (service *Service) ForClients(ctx context.Context) []turn.ICEServer {
	return service.servers(ctx, relaycred.RoleClient, clientLifetime)
}

// ForCore is the relay as the core gathers its own candidates through it, with the core's
// credential for an hour; none while it is unpaired or has not passed its last test.
func (service *Service) ForCore(ctx context.Context) []turn.ICEServer {
	return service.servers(ctx, relaycred.RoleCore, coreLifetime)
}

func (service *Service) servers(ctx context.Context, role relaycred.Role, lifetime time.Duration) []turn.ICEServer {
	service.mutex.Lock()
	paired, secret, test, secured := service.paired, service.secret, service.test, service.secured
	service.mutex.Unlock()
	if paired == nil || test != TestPassed {
		return nil
	}
	server, err := service.serverFor(ctx, paired, secret, secured, role, lifetime)
	if err != nil {
		service.parts.Logger.WarnContext(ctx, "own relay: its credentials were not made",
			slog.String(slogx.EventKey, "ownRelayCredentialsUnmade"), slog.Any("err", err))
		return nil
	}
	return []turn.ICEServer{server}
}

func (service *Service) serverFor(
	ctx context.Context, paired *record, secret secrets.Value, secured string, role relaycred.Role,
	lifetime time.Duration,
) (turn.ICEServer, error) {
	kbps, err := service.parts.Rates.Int(ctx, settings.OwnRelayKbps)
	if err != nil {
		return turn.ICEServer{}, fmt.Errorf("read the relayed rate: %w", err)
	}
	dialled, err := netip.ParseAddrPort(paired.Address)
	if err != nil {
		return turn.ICEServer{}, fmt.Errorf("the relay's address: %w", err)
	}
	address := netip.AddrPortFrom(dialled.Addr(), service.parts.TURNPort)
	return turn.OwnRelayServer(secret, address, secured, relaycred.Credential{
		ExpiresAt: service.parts.Clock.Now().Add(lifetime).Truncate(time.Second), Role: role,
		Household: paired.Household, Kbps: int(kbps),
	})
}

// Run tests the relay at once, each minute after, and at once after each pairing, until ctx ends.
func (service *Service) Run(ctx context.Context) {
	for {
		service.Test(ctx)
		timer := service.parts.Clock.NewTimer(testEvery)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C():
		case <-service.tests:
			timer.Stop()
		}
	}
}

// Test makes one allocation on the relay under the core's credential, from this machine, and keeps
// how it went: a pass hands the relay out again, a failure leaves it out and is logged once a
// change. An unpaired core tests nothing.
func (service *Service) Test(ctx context.Context) {
	service.mutex.Lock()
	paired, secret := service.paired, service.secret
	service.mutex.Unlock()
	if paired == nil {
		return
	}
	err := service.allocate(ctx, paired, secret)
	if ctx.Err() != nil {
		return
	}
	outcome, secured := TestPassed, ""
	if err != nil {
		outcome = TestFailed
	} else {
		secured = service.securedAt(ctx, paired)
	}
	service.mutex.Lock()
	if service.paired != paired {
		service.mutex.Unlock()
		return
	}
	was, wasSecured := service.test, service.secured
	service.test, service.testedAt, service.secured = outcome, service.parts.Clock.Now(), secured
	service.mutex.Unlock()
	if outcome == TestPassed && secured != wasSecured {
		service.parts.Logger.InfoContext(ctx, "own relay: TURN over TLS, by the name its certificate proves",
			slog.String(slogx.EventKey, "ownRelaySecured"), slog.String("relay", paired.Address),
			slog.String("turns", secured))
	}
	switch {
	case outcome == TestFailed && was != TestFailed:
		service.parts.Logger.WarnContext(ctx, "own relay: its test failed; it is left out until it passes",
			slog.String(slogx.EventKey, "ownRelayTestFailed"), slog.String("relay", paired.Address),
			slog.Any("err", err))
	case outcome == TestPassed && was != TestPassed:
		service.parts.Logger.InfoContext(ctx, "own relay: its test passed; it is handed out",
			slog.String(slogx.EventKey, "ownRelayTestPassed"), slog.String("relay", paired.Address))
	}
}

// securedAt is where the paired relay serves TURN over TLS by the name its certificate proves, on
// its pairing listener's port, which is its TLS listener; "" when it serves none.
func (service *Service) securedAt(ctx context.Context, paired *record) string {
	dialled, err := netip.ParseAddrPort(paired.Address)
	if err != nil {
		return ""
	}
	probing, cancel := context.WithTimeout(ctx, service.testWithin)
	defer cancel()
	secured, err := provenName(probing, dialled, service.parts.Roots, service.parts.Clock.Now())
	if err != nil {
		service.parts.Logger.DebugContext(ctx, "own relay: no TURN over TLS",
			slog.String(slogx.EventKey, "ownRelayNotSecured"), slog.String("relay", paired.Address),
			slog.Any("err", err))
		return ""
	}
	return secured
}

func (service *Service) allocate(ctx context.Context, paired *record, secret secrets.Value) error {
	server, err := service.serverFor(ctx, paired, secret, "", relaycred.RoleCore, coreLifetime)
	if err != nil {
		return err
	}
	dialled, err := netip.ParseAddrPort(paired.Address)
	if err != nil {
		return fmt.Errorf("the relay's address: %w", err)
	}
	testing, cancel := context.WithTimeout(ctx, service.testWithin)
	defer cancel()
	return turnserver.Allocate(testing, netip.AddrPortFrom(dialled.Addr(), service.parts.TURNPort).String(),
		turnserver.Credential{
			Username: server.Credentials.Username, Password: server.Credentials.Password, Realm: relaycred.Realm,
		})
}
