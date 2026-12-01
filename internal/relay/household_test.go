// SPDX-License-Identifier: AGPL-3.0-or-later

package relay

import (
	"crypto/rand"
	"crypto/tls"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/relaycred"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// boundHousehold is the household the paired core in these tests goes by.
const boundHousehold = "household-bound"

// newHouseholdStage is a household relay with one core paired to boundHousehold, its secret the
// stage's first; certified is whether it has certificate files.
func newHouseholdStage(t *testing.T, certified bool) *stage {
	t.Helper()
	text := strings.Repeat("c", 43)
	return newStageWith(t, func(built *stage, config *Config, parts *Parts) {
		config.Mode, config.StateDir, config.Secrets = ModeHousehold, t.TempDir(), nil
		if !certified {
			config.CertificateFile, config.KeyFile = "", ""
		}
		parts.Random = rand.Reader
		store := stateStore{directory: config.StateDir}
		if err := store.locked(func() error {
			return store.write(householdRecord{Cores: []pairedCore{{Household: boundHousehold, Secret: text}}})
		}); err != nil {
			t.Fatal(err)
		}
		secret, err := relaycred.NewSecret([]byte(text))
		if err != nil {
			t.Fatal(err)
		}
		built.secrets = []relaycred.Secret{secret, built.secrets[0]}
	})
}

// A paired core's secret makes credentials for its own household alone: one for another household
// under it is refused, as is one under a secret no core was paired with.
func TestHousehold_AdmitsAPairedCoresSecretForItsHouseholdAlone(t *testing.T) {
	t.Parallel()
	stage := newHouseholdStage(t, true)
	username, password := stage.credential(t, relaycred.RoleClient, boundHousehold, 1000, 0)
	if _, err := stage.allocate(t, "udp", username, password); err != nil {
		t.Fatalf("the paired household's credential: %v", err)
	}
	username, password = stage.credential(t, relaycred.RoleClient, "household-other", 1000, 0)
	if _, err := stage.allocate(t, "udp", username, password); err == nil {
		t.Error("another household's credential under the paired core's secret was admitted")
	}
	username, password = stage.credential(t, relaycred.RoleClient, boundHousehold, 1000, 1)
	if _, err := stage.allocate(t, "udp", username, password); err == nil {
		t.Error("a credential under a secret no core was paired with was admitted")
	}
}

// With certificate files a household relay serves TURN over TLS beside the pairing; without them
// its TLS listener serves the pairing alone (D604 §2).
func TestHousehold_ServesTURNOverTLSOnlyWithACertificate(t *testing.T) {
	t.Parallel()
	certified := newHouseholdStage(t, true)
	username, password := certified.credential(t, relaycred.RoleClient, boundHousehold, 1000, 0)
	if _, err := certified.allocate(t, "tls", username, password); err != nil {
		t.Fatalf("TURN over TLS with a certificate: %v", err)
	}
	bare := newHouseholdStage(t, false)
	username, password = bare.credential(t, relaycred.RoleClient, boundHousehold, 1000, 0)
	if _, err := bare.allocate(t, "udp", username, password); err != nil {
		t.Fatalf("TURN without a certificate: %v", err)
	}
	_, err := (&tls.Dialer{Config: &tls.Config{
		RootCAs: bare.certPool, ServerName: "relay.test", MinVersion: tls.VersionTLS12,
	}}).DialContext(t.Context(), "tcp", bare.relay.TLSAddress().String())
	if err == nil {
		t.Error("a household relay with no certificate served TURN over TLS")
	}
}

// A household relay refuses a state file others may read, which holds its cores' secrets.
func TestHousehold_RefusesAStateFileOpenToOthers(t *testing.T) {
	t.Parallel()
	directory := t.TempDir()
	wall := clocktest.NewFake(time.Date(2026, 12, 1, 20, 0, 0, 0, time.UTC))
	if _, err := IssueCode(directory, wall, rand.Reader); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(filepath.Join(directory, stateFile), 0o640); err != nil { //nolint:gosec // open on purpose
		t.Fatal(err)
	}
	if _, err := IssueCode(directory, wall, rand.Reader); !errors.Is(err, ErrStateOpen) {
		t.Fatalf("a state file open to others: %v; want ErrStateOpen", err)
	}
}

// Each mode refuses what belongs to the other: a household relay a secrets file, announcements,
// no state directory, or half a certificate; a hosted relay a state directory or no secret.
func TestConfig_EachModeRefusesWhatIsNotItsOwn(t *testing.T) {
	t.Parallel()
	household := func(change func(*Config)) Config {
		config := Config{Mode: ModeHousehold, StateDir: "/state"}
		change(&config)
		return config
	}
	secret, err := relaycred.NewSecret([]byte(strings.Repeat("a", 32)))
	if err != nil {
		t.Fatal(err)
	}
	for name, config := range map[string]Config{
		"household, a secret":       household(func(config *Config) { config.Secrets = []relaycred.Secret{secret} }),
		"household, announcing":     household(func(config *Config) { config.Announce = []Announce{{}} }),
		"household, no state":       household(func(config *Config) { config.StateDir = "" }),
		"household, half a cert":    household(func(config *Config) { config.CertificateFile = "/cert.pem" }),
		"hosted, a state directory": {Secrets: []relaycred.Secret{secret}, StateDir: "/state"},
		"hosted, no secret":         {},
		"another mode":              {Mode: "other", Secrets: []relaycred.Secret{secret}},
	} {
		if err := config.checkMode(); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
	if err := household(func(*Config) {}).checkMode(); err != nil {
		t.Errorf("a household relay with a state directory alone: %v", err)
	}
}
