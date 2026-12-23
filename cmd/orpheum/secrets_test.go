// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"crypto/rand"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store"
)

// secrets rotate replaces secret.key with a new key and leaves no other key beside it, with the
// server stopped; while the server runs it refuses, and without a job it says what it does.
func TestSecretsRotate_ReplacesTheKeyWithTheServerStopped(t *testing.T) {
	t.Parallel()
	config, path := testConfig(t)
	server := startServing(t, config, newCapturedLog("ready"), "ready", nil)
	keyPath := filepath.Join(config.Instance.PersistentDir, secrets.KeyFileName)
	before, err := os.ReadFile(keyPath)
	if err != nil {
		t.Fatal(err)
	}
	if running := runCommand(t, "secrets", "rotate", "--instance", path); running.status == exitSuccess {
		t.Errorf("secrets rotate while the server runs = %+v; want a refusal", running)
	}
	if err = server.stop(); err != nil {
		t.Fatal(err)
	}
	untilTheInstanceIsFree(t, config)
	if usage := runCommand(t, "secrets", "--instance", path); usage.status != exitUsageError ||
		!strings.Contains(usage.stderr, "orpheum secrets rotate") {
		t.Errorf("secrets without a job = %+v; want exit 2 and its usage", usage)
	}
	done := runCommand(t, "secrets", "rotate", "--instance", path)
	if done.status != exitSuccess || !strings.Contains(done.stdout, "secret.key is a new key") {
		t.Fatalf("secrets rotate = %+v", done)
	}
	after, err := os.ReadFile(keyPath)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Equal(before, after) {
		t.Error("secret.key is the key it was; want a new one")
	}
	if _, err = secrets.ParseKeyFile(after); err != nil {
		t.Errorf("the new secret.key does not parse: %v", err)
	}
	for _, name := range []string{secrets.PendingKeyFileName, secrets.PreviousKeyFileName} {
		if _, err := os.Stat(filepath.Join(config.Instance.PersistentDir, name)); !os.IsNotExist(err) {
			t.Errorf("%s is left beside secret.key (%v)", name, err)
		}
	}
}

// doctor finishes a rotation stopped after its transaction, every value sealed under the pending key
// and secret.key not yet it, as the server's start would, before it reads secret.key: read first, it
// named every secret as one to enter again (the audit of the security changes, 2026-12-23).
func TestDoctor_FinishesARotationStoppedPartWayBeforeReadingTheKey(t *testing.T) {
	t.Parallel()
	config, path := startServerOnce(t)
	untilTheInstanceIsFree(t, config)
	keyPath := filepath.Join(config.Instance.PersistentDir, secrets.KeyFileName)
	sealOneSecret(t, config, keyPath)
	old := readFile(t, keyPath)
	if done := runCommand(t, "secrets", "rotate", "--instance", path); done.status != exitSuccess {
		t.Fatalf("secrets rotate = %+v", done)
	}
	// Back to where a rotation stopped after its transaction: the new key still pending, the old
	// one still secret.key.
	pendingPath := filepath.Join(config.Instance.PersistentDir, secrets.PendingKeyFileName)
	if err := os.WriteFile(pendingPath, readFile(t, keyPath), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(keyPath, old, 0o600); err != nil {
		t.Fatal(err)
	}
	doctor := runCommand(t, "doctor", "--instance", path)
	for _, want := range []string{"stopped part way is finished", "every sealed secret opens"} {
		if !strings.Contains(doctor.stdout, want) {
			t.Errorf("doctor after a rotation stopped part way does not say %q:\n%s", want, doctor.stdout)
		}
	}
	if _, err := os.Stat(pendingPath); !os.IsNotExist(err) {
		t.Errorf("%s is left beside secret.key (%v)", secrets.PendingKeyFileName, err)
	}
}

// sealOneSecret seals a TMDB key under the instance's secret.key, so a rotation has a value to
// re-seal.
func sealOneSecret(t *testing.T, config Config, keyPath string) {
	t.Helper()
	key, err := secrets.ParseKeyFile(readFile(t, keyPath))
	if err != nil {
		t.Fatal(err)
	}
	database, err := store.Open(t.Context(), filepath.Join(config.Instance.PersistentDir, "persistent.db"),
		config.openOptions())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }() //nolint:errcheck // a close error changes nothing the test reads
	sealer := secrets.NewStore(database, key, clocktest.NewFake(time.Date(2026, time.December, 23, 0, 0, 0, 0,
		time.UTC)), rand.Reader, settingstest.Seeded(t, database))
	if err = sealer.Set(t.Context(), secrets.TMDBAPIKey, secrets.NewValue("a-key"), nil); err != nil {
		t.Fatal(err)
	}
}
