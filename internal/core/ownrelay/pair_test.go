// SPDX-License-Identifier: AGPL-3.0-or-later

package ownrelay

import (
	"crypto/rand"
	"errors"
	"io"
	"log/slog"
	"net"
	"os"
	"path/filepath"
	"testing"
	"time"

	pionturn "github.com/pion/turn/v4"

	"github.com/kstenerud/orpheum/discovery/relaycred"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/relay"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// coreID is the paired core's id in these tests.
const coreID = "core-under-test"

// household is a household relay on loopback, its state in a directory of the test's.
type household struct {
	relay    *relay.Relay
	stateDir string
	clock    *clocktest.Fake
	// recent is the relay's recent log, every line it logs.
	recent *slogx.Recent
}

func startHousehold(t *testing.T) household {
	t.Helper()
	started := household{
		stateDir: t.TempDir(), clock: clocktest.NewFake(time.Date(2026, 12, 1, 20, 0, 0, 0, time.UTC)),
		recent: slogx.NewRecent(slogx.ProcessRecentLimits()),
	}
	logger, err := slogx.NewKeeping(io.Discard, slogx.FormatJSON, slog.LevelInfo, started.recent)
	if err != nil {
		t.Fatal(err)
	}
	served, err := relay.Start(t.Context(), relay.Config{
		Mode: relay.ModeHousehold, StateDir: started.stateDir, PublicAddress: net.IPv4(127, 0, 0, 1),
		Listen: "127.0.0.1:0", ListenTLS: "127.0.0.1:0", RelayPortMin: 40000, RelayPortMax: 49999,
	}, relay.Parts{
		Clock: started.clock, Logger: logger, Random: rand.Reader, Recent: started.recent,
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = served.Close() }) //nolint:errcheck // the test's end
	started.relay = served
	return started
}

// code opens a pairing code on the relay, as `orpheum relay code` does.
func (started household) code(t *testing.T) relay.PairingCode {
	t.Helper()
	issued, err := relay.IssueCode(started.stateDir, started.clock, rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return issued
}

func (started household) pair(t *testing.T, code string) (Paired, error) {
	t.Helper()
	return Pair(t.Context(), started.relay.TLSAddress().String(), code, coreID)
}

// otherCode is a well-formed code that is not code.
func otherCode(code string) string {
	if code[0] == 'a' {
		return "b" + code[1:]
	}
	return "a" + code[1:]
}

func TestPair_RefusesAWrongCode(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	issued := started.code(t)
	if _, err := started.pair(t, otherCode(issued.Code)); !errors.Is(err, ErrCodeRefused) {
		t.Fatalf("a wrong code: %v; want ErrCodeRefused", err)
	}
	// A wrong guess spends nothing: the right code still pairs, as a setup code does.
	if _, err := started.pair(t, issued.Code); err != nil {
		t.Fatalf("the right code after a wrong one: %v", err)
	}
}

func TestPair_RefusesACodeUsedOnce(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	issued := started.code(t)
	if _, err := started.pair(t, issued.Code); err != nil {
		t.Fatal(err)
	}
	if _, err := started.pair(t, issued.Code); !errors.Is(err, ErrCodeRefused) {
		t.Fatalf("a code used once: %v; want ErrCodeRefused", err)
	}
}

func TestPair_RefusesACodeAnHourOld(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	issued := started.code(t)
	started.clock.Advance(time.Hour)
	if _, err := started.pair(t, issued.Code); !errors.Is(err, ErrCodeRefused) {
		t.Fatalf("a code an hour old: %v; want ErrCodeRefused", err)
	}
}

func TestPair_RefusesACodeANewOneReplaced(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	old := started.code(t)
	started.code(t)
	if _, err := started.pair(t, old.Code); !errors.Is(err, ErrCodeRefused) {
		t.Fatalf("a code replaced: %v; want ErrCodeRefused", err)
	}
}

// The right code gives the core the secret the relay keeps for its household and the relay's key,
// and the relay admits at once the credentials made under it.
func TestPair_TheRightCodeGivesASecretTheRelayAdmitsCredentialsUnder(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	issued := started.code(t)
	paired, err := started.pair(t, issued.Code)
	if err != nil {
		t.Fatal(err)
	}
	if paired.FingerprintText != issued.FingerprintText {
		t.Errorf("the relay's fingerprint %q; the code printed %q", paired.FingerprintText, issued.FingerprintText)
	}
	kept := keptSecret(t, started.stateDir, paired.Household)
	if paired.Secret != secrets.NewValue(kept) {
		t.Fatal("the core's secret is not the one the relay keeps for its household")
	}
	secret, err := relaycred.NewSecret([]byte(kept))
	if err != nil {
		t.Fatal(err)
	}
	username, password, err := relaycred.Make(secret, relaycred.Credential{
		ExpiresAt: started.clock.Now().Add(15 * time.Minute), Role: relaycred.RoleClient,
		Household: paired.Household, Kbps: 1000,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err = allocate(t, started.relay.Address().String(), username, password); err != nil {
		t.Fatalf("an allocation under the paired secret: %v", err)
	}
}

// keptSecret is the secret the relay's state keeps for household.
func keptSecret(t *testing.T, stateDir, household string) string {
	t.Helper()
	contents, err := os.ReadFile(filepath.Join(stateDir, "relay.json"))
	if err != nil {
		t.Fatal(err)
	}
	var state struct {
		PairingKey      []byte `json:"pairingKey"`
		Code            string `json:"code"`
		CodeExpiresAtMs int64  `json:"codeExpiresAtMs"`
		Cores           []struct {
			Household  string `json:"household"`
			Secret     string `json:"secret"`
			PairedAtMs int64  `json:"pairedAtMs"`
		} `json:"cores"`
	}
	if err = strictjson.Unmarshal(contents, &state); err != nil {
		t.Fatal(err)
	}
	for _, core := range state.Cores {
		if core.Household == household {
			return core.Secret
		}
	}
	t.Fatalf("the relay keeps no secret for household %q", household)
	return ""
}

// allocate makes a TURN allocation over UDP at server.
func allocate(t *testing.T, server, username, password string) error {
	t.Helper()
	packets, err := (&net.ListenConfig{}).ListenPacket(t.Context(), "udp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = packets.Close() }) //nolint:errcheck // the test's end
	client, err := pionturn.NewClient(&pionturn.ClientConfig{
		STUNServerAddr: server, TURNServerAddr: server, Conn: packets,
		Username: username, Password: password, Realm: relaycred.Realm, RTO: 50 * time.Millisecond,
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(client.Close)
	if err = client.Listen(); err != nil {
		t.Fatal(err)
	}
	relayed, err := client.Allocate()
	if err != nil {
		return err
	}
	return relayed.Close()
}
