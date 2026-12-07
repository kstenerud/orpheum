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
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// boundHousehold is the household the paired core in these tests goes by.
const boundHousehold = "household-bound"

// newHouseholdStage is a household relay with one core paired to boundHousehold, its secret the
// stage's first; certified is whether it has certificate files.
func newHouseholdStage(t *testing.T, certified bool) *stage {
	t.Helper()
	return newHouseholdStageKeeping(t, certified, nil)
}

// boundSecret is the secret the relay made boundHousehold.
var boundSecret = strings.Repeat("c", 43)

// newHouseholdStageKeeping is newHouseholdStage, its recent log recent.
func newHouseholdStageKeeping(t *testing.T, certified bool, recent *slogx.Recent) *stage {
	t.Helper()
	text := boundSecret
	return newStageWith(t, func(built *stage, config *Config, parts *Parts) {
		config.Mode, config.StateDir, config.Secrets = ModeHousehold, t.TempDir(), nil
		if !certified {
			config.CertificateFile, config.KeyFile = "", ""
		}
		parts.Random, parts.Recent = rand.Reader, recent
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

// A household relay whose certificate files are not there yet, as beside a discovery that has not
// yet obtained the certificate they share, starts and pairs, and serves TURN over TLS from the first
// handshake after the files appear, with no restart.
func TestHousehold_StartsBeforeItsCertificateAndServesTURNOverTLSOnceItIsThere(t *testing.T) {
	t.Parallel()
	text, stateDir := strings.Repeat("c", 43), t.TempDir()
	stage := newStageWith(t, func(built *stage, config *Config, parts *Parts) {
		config.Mode, config.StateDir, config.Secrets = ModeHousehold, stateDir, nil
		parts.Random = rand.Reader
		// Files in a folder of their own, not written yet: writeCertificate writes them below.
		awaited := t.TempDir()
		built.files = [2]string{filepath.Join(awaited, "cert.pem"), filepath.Join(awaited, "key.pem")}
		config.CertificateFile, config.KeyFile = built.files[0], built.files[1]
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
		built.secrets = []relaycred.Secret{secret}
	})
	username, password := stage.credential(t, relaycred.RoleClient, boundHousehold, 1000, 0)
	if _, err := stage.allocate(t, "udp", username, password); err != nil {
		t.Fatalf("TURN before the certificate: %v", err)
	}
	if _, err := IssueCode(stateDir, stage.clock, rand.Reader); err != nil {
		t.Fatalf("a pairing code before the certificate: %v", err)
	}
	if conn, err := (&tls.Dialer{Config: &tls.Config{
		RootCAs: stage.certPool, ServerName: "relay.test", MinVersion: tls.VersionTLS12,
	}}).DialContext(t.Context(), "tcp", stage.relay.TLSAddress().String()); err == nil {
		_ = conn.Close() //nolint:errcheck // the handshake is what is read
		t.Fatal("TURN over TLS was served with no certificate")
	}

	stage.writeCertificate(t, 1, time.Date(2026, 11, 27, 0, 0, 0, 0, time.UTC))
	if _, err := stage.allocate(t, "tls", username, password); err != nil {
		t.Fatalf("TURN over TLS once the certificate is there: %v", err)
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

// A household relay writes its state whole: the new record takes the name, and the old file is never
// written over, so a crash mid-write leaves the old record or the new one and never a part. A link
// to the old file keeps the old record whole; a write in place would have truncated it.
func TestHousehold_WritesItsStateWholeNeverOverTheOldFile(t *testing.T) {
	t.Parallel()
	directory := t.TempDir()
	wall := clocktest.NewFake(time.Date(2026, 12, 1, 20, 0, 0, 0, time.UTC))
	first, err := IssueCode(directory, wall, rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	before := filepath.Join(t.TempDir(), "before.json")
	if err = os.Link(filepath.Join(directory, stateFile), before); err != nil {
		t.Fatal(err)
	}
	if _, err = IssueCode(directory, wall, rand.Reader); err != nil {
		t.Fatal(err)
	}
	contents, err := os.ReadFile(before)
	if err != nil {
		t.Fatal(err)
	}
	var old householdRecord
	if err = strictjson.Unmarshal(contents, &old); err != nil {
		t.Fatalf("the old state file was written over: %v", err)
	}
	if old.Code != first.Code {
		t.Error("the old state file was written over in place; want a new file to take its name")
	}
	info, err := os.Stat(filepath.Join(directory, stateFile))
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Errorf("the state file's mode is %v; want 0600", info.Mode().Perm())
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
