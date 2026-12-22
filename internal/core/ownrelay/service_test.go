// SPDX-License-Identifier: AGPL-3.0-or-later

package ownrelay

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log/slog"
	"net"
	"net/netip"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/discovery/relaycred"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/turn"
	"github.com/kstenerud/orpheum/internal/relay"
	"github.com/kstenerud/orpheum/internal/relay/relaypair"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// memory is the persistent files, the sealed secrets and the relayed rate, in memory.
type memory struct {
	mutex    sync.Mutex
	files    map[string][]byte
	secrets  map[secrets.Name]secrets.Value
	setters  map[secrets.Name]int64
	kbps     int64
	sealFail bool
}

func newMemory() *memory {
	return &memory{
		files: map[string][]byte{}, secrets: map[secrets.Name]secrets.Value{}, setters: map[secrets.Name]int64{},
		kbps: relaycred.MaxKbps,
	}
}

func (kept *memory) ReadPersistentFile(name string) ([]byte, error) {
	kept.mutex.Lock()
	defer kept.mutex.Unlock()
	contents, isKept := kept.files[name]
	if !isKept {
		return nil, instancedir.ErrNotFound
	}
	return contents, nil
}

func (kept *memory) WritePersistentFile(name string, contents []byte) error {
	kept.mutex.Lock()
	defer kept.mutex.Unlock()
	kept.files[name] = contents
	return nil
}

func (kept *memory) RemovePersistentFile(name string) error {
	kept.mutex.Lock()
	defer kept.mutex.Unlock()
	delete(kept.files, name)
	return nil
}

func (kept *memory) Open(_ context.Context, name secrets.Name) (secrets.Value, error) {
	kept.mutex.Lock()
	defer kept.mutex.Unlock()
	value, isKept := kept.secrets[name]
	if !isKept {
		return secrets.Value{}, secrets.ErrNotSet
	}
	return value, nil
}

func (kept *memory) Set(_ context.Context, name secrets.Name, value secrets.Value, setByUserID *int64) error {
	kept.mutex.Lock()
	defer kept.mutex.Unlock()
	if kept.sealFail {
		return errors.New("the store refuses")
	}
	kept.secrets[name] = value
	if setByUserID != nil {
		kept.setters[name] = *setByUserID
	}
	return nil
}

func (kept *memory) Int(_ context.Context, key settings.Key) (int64, error) {
	if key != settings.OwnRelayKbps {
		return 0, errors.New("not the relayed rate")
	}
	kept.mutex.Lock()
	defer kept.mutex.Unlock()
	return kept.kbps, nil
}

// serviceFor is the core's own relay service for the household relay started, its TURN at the
// port the relay listens on.
func serviceFor(t *testing.T, started household, kept *memory) *Service {
	t.Helper()
	return serviceWithTURNAt(t, started, kept, turnPortOf(t, started.relay))
}

// serviceWithTURNAt is serviceFor with the relay's TURN at turnPort.
func serviceWithTURNAt(t *testing.T, started household, kept *memory, turnPort uint16) *Service {
	t.Helper()
	service, err := New(t.Context(), Parts{
		Files: kept, Secrets: kept, Rates: kept, Clock: started.clock, Logger: slog.New(slog.DiscardHandler),
		CoreID: coreID, TURNPort: turnPort,
	})
	if err != nil {
		t.Fatal(err)
	}
	return service
}

func turnPortOf(t *testing.T, served *relay.Relay) uint16 {
	t.Helper()
	return netip.MustParseAddrPort(served.Address().String()).Port()
}

func pairService(t *testing.T, service *Service, started household) {
	t.Helper()
	if err := service.PairWith(t.Context(), started.relay.TLSAddress().String(), started.code(t).Code, 7); err != nil {
		t.Fatalf("pair: %v", err)
	}
}

// Pairing seals the relay's secret, keeps no secret in the state file, and hands the relay out only
// once a test has passed: the clients' credentials for a quarter of an hour and the core's for an
// hour, each at the relayed rate, each admitted by the relay.
func TestService_SealsTheSecretAndHandsTheRelayOutOnceItsTestPasses(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	kept := newMemory()
	kept.kbps = 4000
	service := serviceFor(t, started, kept)
	pairService(t, service, started)

	if _, err := kept.Open(t.Context(), secrets.OwnRelaySecret); err != nil ||
		kept.setters[secrets.OwnRelaySecret] != 7 {
		t.Fatalf("the secret is not sealed by the admin who paired: %v", err)
	}
	secret := keptSecret(t, started.stateDir, relaypair.Household(coreID))
	if state := string(kept.files[StateFileName]); state == "" || strings.Contains(state, secret) {
		t.Fatalf("the state file is missing or keeps the secret: %q", state)
	}
	if servers := service.ForClients(t.Context()); len(servers) != 0 {
		t.Fatalf("an untested relay was handed out: %v", servers)
	}
	if standing := service.Standing(); !standing.IsPaired || standing.Test != TestNotYet {
		t.Fatalf("the standing after pairing = %+v", standing)
	}

	service.Test(t.Context())
	if standing := service.Standing(); standing.Test != TestPassed || standing.TestedAt.IsZero() {
		t.Fatalf("the standing after a passing test = %+v", standing)
	}
	checkHandedOut(t, started, relaycred.RoleClient, clientLifetime, service.ForClients(t.Context()))
	checkHandedOut(t, started, relaycred.RoleCore, coreLifetime, service.ForCore(t.Context()))
}

// checkHandedOut checks servers are the relay, with a credential for role lasting lifetime at
// 4000 kbit/s, which the relay admits.
func checkHandedOut(
	t *testing.T, started household, role relaycred.Role, lifetime time.Duration, servers []turn.ICEServer,
) {
	t.Helper()
	if len(servers) != 1 {
		t.Fatalf("%s: %d servers; want the relay", role, len(servers))
	}
	server := servers[0]
	credential, err := relaycred.Parse(server.Credentials.Username)
	if err != nil || credential.Role != role || credential.Kbps != 4000 ||
		!credential.ExpiresAt.Equal(started.clock.Now().Add(lifetime)) {
		t.Errorf("%s: the credential %+v, %v; want the role, 4000 kbit/s, and %v", role, credential, err, lifetime)
	}
	if err = allocate(t, started.relay.Address().String(), server.Credentials.Username,
		server.Credentials.Password); err != nil {
		t.Errorf("%s: the relay refused the credential: %v", role, err)
	}
}

// A relay whose test fails is left out of the clients' servers and the core's, and taken back at the
// first test that passes. The core reaches the relay's TURN through a forwarder, which keeps the
// port while the relay is closed and started again on a port of its own.
func TestService_LeavesAFailingRelayOutAndTakesItBackAtThePass(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	forwarding := startForwarder(t, started.relay.Address())
	kept := newMemory()
	service := serviceWithTURNAt(t, started, kept, forwarding.port())
	pairService(t, service, started)
	service.Test(t.Context())
	if len(service.ForClients(t.Context())) != 1 {
		t.Fatal("a passing relay was not handed out")
	}

	service.testWithin = time.Second
	if err := started.relay.Close(); err != nil {
		t.Fatal(err)
	}
	service.Test(t.Context())
	if standing := service.Standing(); standing.Test != TestFailed {
		t.Fatalf("a closed relay's test: %+v; want failed", standing)
	}
	if clients, core := service.ForClients(t.Context()), service.ForCore(t.Context()); len(clients)+len(core) != 0 {
		t.Fatalf("a failing relay was handed out: %v, %v", clients, core)
	}

	again, err := relay.Start(t.Context(), relay.Config{
		Mode: relay.ModeHousehold, StateDir: started.stateDir, PublicAddress: net.IPv4(127, 0, 0, 1),
		Listen: "127.0.0.1:0", ListenTLS: "127.0.0.1:0", RelayPortMin: 40000, RelayPortMax: 49999,
	}, relay.Parts{Clock: started.clock, Logger: slog.New(slog.DiscardHandler), Random: rand.Reader})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = again.Close() }) //nolint:errcheck // the test's end
	forwarding.pointAt(again.Address())
	service.Test(t.Context())
	if standing := service.Standing(); standing.Test != TestPassed {
		t.Fatalf("the relay back: %+v; want passed", standing)
	}
	if len(service.ForClients(t.Context())) != 1 || len(service.ForCore(t.Context())) != 1 {
		t.Fatal("a relay that passed again was not taken back")
	}
}

// A restarted core finds its relay paired, by the state file and the sealed secret; one whose secret
// cannot be opened is not paired, and waits to be paired again.
func TestNew_FindsThePairedRelayAgainOnlyWithItsSecret(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	kept := newMemory()
	pairService(t, serviceFor(t, started, kept), started)

	restarted := serviceFor(t, started, kept).Standing()
	if !restarted.IsPaired || restarted.Address != started.relay.TLSAddress().String() || restarted.Fingerprint == "" {
		t.Fatalf("after a restart: %+v; want the relay paired", restarted)
	}
	delete(kept.secrets, secrets.OwnRelaySecret)
	if standing := serviceFor(t, started, kept).Standing(); standing.IsPaired {
		t.Fatalf("with no secret: %+v; want unpaired", standing)
	}
}

// The relay's key is pinned in its typed encoding (D617 §1): an Ed25519 key bare, as every state file
// before the type was, so a restarted core reads it; one of an algorithm this build does not know is
// refused, the refusal naming it.
func TestNew_ReadsThePinnedKeysTypeAndRefusesOneItDoesNotKnowByName(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	kept := newMemory()
	pairService(t, serviceFor(t, started, kept), started)
	var pinned map[string]any
	if err := json.Unmarshal(kept.files[StateFileName], &pinned); err != nil {
		t.Fatal(err)
	}
	written, isString := pinned["publicKey"].(string)
	if !isString {
		t.Fatalf("the pinned key: %v; want it in base64", pinned["publicKey"])
	}
	bare, err := base64.StdEncoding.DecodeString(written)
	if err != nil {
		t.Fatal(err)
	}
	if key, parseErr := proof.ParseKey(bare); parseErr != nil || key.Algorithm() != proof.Ed25519 || len(bare) != 32 {
		t.Fatalf("the pinned key: %d bytes, %v; want an Ed25519 key's 32, bare", len(bare), parseErr)
	}

	pinned["publicKey"] = unknownAlgorithmKey(t)
	if kept.files[StateFileName], err = json.Marshal(pinned); err != nil {
		t.Fatal(err)
	}
	_, err = New(t.Context(), Parts{
		Files: kept, Secrets: kept, Rates: kept, Clock: started.clock, Logger: slog.New(slog.DiscardHandler),
		CoreID: coreID,
	})
	if !errors.Is(err, proof.ErrUnknownKeyAlgorithm) || !strings.Contains(err.Error(), "(mldsa65)") {
		t.Fatalf("a pinned key of an algorithm not known: %v; want it refused by name", err)
	}
}

// A state file a core before D783 §7 wrote, its pairing's time as pairedAt in Unix seconds, still
// reads with that time, and the next write keeps it as pairedAtMs alone, in milliseconds.
func TestRecord_AnOlderStateFilesPairedAtStillReads(t *testing.T) {
	t.Parallel()
	older := `{"address":"relay.example:5349","household":"h1","publicKey":"AAEC","fingerprint":"f",` +
		`"pairedAt":7}`
	var read record
	if err := strictjson.Unmarshal([]byte(older), &read); err != nil {
		t.Fatalf("read %s: %v", older, err)
	}
	if read.Address != "relay.example:5349" || read.Household != "h1" || read.Fingerprint != "f" ||
		read.PairedAtMs != 7000 {
		t.Errorf("read %s: %+v; want it paired at 7 s, 7000 ms", older, read)
	}
	written, err := json.Marshal(read)
	if err != nil {
		t.Fatal(err)
	}
	if want := `{"address":"relay.example:5349","household":"h1","publicKey":"AAEC","fingerprint":"f",` +
		`"pairedAtMs":7000}`; string(written) != want {
		t.Errorf("written: %s; want %s", written, want)
	}
}

// A pairing's time is kept in Unix milliseconds under pairedAtMs and read back to the millisecond, so
// the state file says what its key names (D783 §2).
func TestPairWith_KeepsThePairingsTimeInMilliseconds(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	started.clock.Advance(250 * time.Millisecond)
	kept := newMemory()
	service := serviceFor(t, started, kept)
	pairService(t, service, started)

	var state struct {
		PairedAtMs int64 `json:"pairedAtMs"`
	}
	if err := strictjson.Unmarshal(kept.files[StateFileName], &state); err != nil {
		t.Fatal(err)
	}
	if want := started.clock.Now().UnixMilli(); state.PairedAtMs != want {
		t.Errorf("the state file's pairedAtMs = %d; want %d, the pairing's Unix millisecond", state.PairedAtMs, want)
	}
	if standing := service.Standing(); !standing.PairedAt.Equal(started.clock.Now()) {
		t.Errorf("the standing's PairedAt = %v; want %v", standing.PairedAt, started.clock.Now())
	}
}

// unknownAlgorithmKey is the shared vectors' typed key of a word no build knows (mldsa65), as the state
// file keeps it: standard base64.
func unknownAlgorithmKey(t *testing.T) string {
	t.Helper()
	data, err := os.ReadFile("../../../discovery/proof/testdata/key-encoding.json")
	if err != nil {
		t.Fatal(err)
	}
	var vectors struct {
		Keys []struct {
			Encoding string `json:"encoding"`
			Refused  string `json:"refused"`
		} `json:"keys"`
	}
	if err = json.Unmarshal(data, &vectors); err != nil {
		t.Fatal(err)
	}
	for _, vector := range vectors.Keys {
		if vector.Refused == "unknown-algorithm" {
			encoding, decodeErr := base64.RawURLEncoding.DecodeString(vector.Encoding)
			if decodeErr != nil {
				t.Fatal(decodeErr)
			}
			return base64.StdEncoding.EncodeToString(encoding)
		}
	}
	t.Fatal("the shared vectors have no key of an unknown algorithm")
	return ""
}

// An address that is not an IP is refused before anything is dialled, and a refused code or a secret
// that cannot be sealed leaves the core unpaired.
func TestService_PairWithRefusesAndKeepsNothing(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	kept := newMemory()
	service := serviceFor(t, started, kept)
	issued := started.code(t)
	if err := service.PairWith(t.Context(), "relay.example:5349", issued.Code, 7); !errors.Is(err, ErrAddress) {
		t.Errorf("a name for an address: %v; want ErrAddress", err)
	}
	if err := service.PairWith(t.Context(), "127.0.0.1:1", "not a code", 7); !errors.Is(err, ErrCodeForm) {
		t.Errorf("a code of another form: %v; want ErrCodeForm", err)
	}
	pairing := started.relay.TLSAddress().String()
	if err := service.PairWith(t.Context(), pairing, otherCode(issued.Code), 7); !errors.Is(err, ErrCodeRefused) {
		t.Errorf("a wrong code: %v; want ErrCodeRefused", err)
	}
	kept.sealFail = true
	if err := service.PairWith(t.Context(), pairing, issued.Code, 7); err == nil {
		t.Error("a secret the store refused paired")
	}
	if standing := service.Standing(); standing.IsPaired || len(kept.files) != 0 || len(kept.secrets) != 0 {
		t.Errorf("after refusals: %+v, %d files, %d secrets; want nothing kept", standing, len(kept.files),
			len(kept.secrets))
	}
}

// An IP with no port is the relay's TLS listener at its default port.
func TestPairingAddress_TakesTheDefaultPortForAnIPAlone(t *testing.T) {
	t.Parallel()
	for typed, want := range map[string]string{
		"203.0.113.9": "203.0.113.9:443", "203.0.113.9:5349": "203.0.113.9:5349", "2001:db8::1": "[2001:db8::1]:443",
	} {
		if got, err := pairingAddress(typed); err != nil || got.String() != want {
			t.Errorf("%q: %v, %v; want %s", typed, got, err, want)
		}
	}
}
