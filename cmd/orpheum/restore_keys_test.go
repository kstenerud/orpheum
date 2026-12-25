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

	"github.com/kstenerud/orpheum/internal/core/backup"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store"
)

// A restore from a backup copies folder asks the password of the keys' file beside the copies: a
// wrong one fails and changes nothing, none restores without the keys, and the right one installs
// them, so the sealed secrets open as before (D861 §4).
func TestRestore_AsksTheKeysFilesPasswordAndInstallsTheKeysOnlyWithIt(t *testing.T) {
	t.Parallel()
	source, sourcePath := startServerOnce(t)
	keyPath := filepath.Join(source.Instance.PersistentDir, secrets.KeyFileName)
	sealOneSecret(t, source, keyPath)
	written := runCommand(t, "backup", "--instance", sourcePath)
	if written.status != exitSuccess {
		t.Fatalf("backup = %+v", written)
	}
	folder := t.TempDir()
	backupFile := strings.Fields(written.stdout)[1]
	copied := filepath.Join(folder, filepath.Base(backupFile))
	if err := os.WriteFile(copied, readFile(t, backupFile), 0o600); err != nil {
		t.Fatal(err)
	}
	const password = "the keys' file's password"
	writeKeysFile(t, source, filepath.Join(folder, backup.KeysFileName), password, readFile(t, keyPath))

	target, targetPath := testConfig(t)
	restore := func(stdin string) commandOutput {
		t.Helper()
		var stdout, stderr bytes.Buffer
		status := dispatch(t.Context(), []string{"restore", "--instance", targetPath, "--from", folder, "--yes"},
			noEnvironment, strings.NewReader(stdin), &stdout, &stderr)
		return commandOutput{status: status, stdout: stdout.String(), stderr: stderr.String()}
	}
	targetKeyPath := filepath.Join(target.Instance.PersistentDir, secrets.KeyFileName)
	if wrong := restore("another password\n"); wrong.status == exitSuccess ||
		!strings.Contains(wrong.stderr, "does not open the keys' file") {
		t.Fatalf("a restore given the wrong password = %+v; want it refused", wrong)
	}
	if _, err := os.Stat(filepath.Join(target.Instance.PersistentDir, "persistent.db")); err == nil {
		t.Fatal("a restore given the wrong password wrote the database")
	}
	if without := restore(""); without.status != exitSuccess || !strings.Contains(without.stdout, backup.KeysFileName) {
		t.Fatalf("a restore given no password = %+v; want it restored, the keys' file named", without)
	}
	if installed, err := os.ReadFile(targetKeyPath); err == nil && bytes.Equal(installed, readFile(t, keyPath)) {
		t.Fatal("a restore given no password installed the keys")
	}
	if with := restore(password + "\n"); with.status != exitSuccess {
		t.Fatalf("a restore given the password = %+v", with)
	}
	if !bytes.Equal(readFile(t, targetKeyPath), readFile(t, keyPath)) {
		t.Error("a restore given the password did not install the backed-up server's secret.key")
	}
	doctor := runCommand(t, "doctor", "--instance", targetPath)
	if !strings.Contains(doctor.stdout, "every sealed secret opens") {
		t.Errorf("doctor after a restore with the keys' file's password = %+v", doctor)
	}
}

// writeKeysFile writes, at path, the keys' file the server at config writes beside its backup copies
// once an admin chose password, holding secretKey.
func writeKeysFile(t *testing.T, config Config, path, password string, secretKey []byte) {
	t.Helper()
	key, err := secrets.ParseKeyFile(secretKey)
	if err != nil {
		t.Fatal(err)
	}
	database, err := store.Open(t.Context(), filepath.Join(config.Instance.PersistentDir, "persistent.db"),
		config.openOptions())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }() //nolint:errcheck // a close error changes nothing the test reads
	sealer := secrets.NewStore(database, key, clocktest.NewFake(time.Date(2026, time.December, 25, 0, 0, 0, 0,
		time.UTC)), rand.Reader, settingstest.Seeded(t, database))
	if err = sealer.SetBackupKeysPassword(t.Context(), secrets.NewValue(password), nil); err != nil {
		t.Fatal(err)
	}
	sealed, err := sealer.SealBackupKeys(t.Context(), map[string][]byte{secrets.KeyFileName: secretKey})
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, sealed, 0o600); err != nil {
		t.Fatal(err)
	}
}
