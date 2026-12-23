// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/secrets"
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
