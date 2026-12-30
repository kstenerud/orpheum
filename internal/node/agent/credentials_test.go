// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

func openTestCredentials(t *testing.T, stateDir, configured, coreSocket string) *Credentials {
	t.Helper()
	root, err := os.OpenRoot(stateDir) //nolint:forbidigo // a test's state directory, no media root
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = root.Close() }) //nolint:errcheck // a test's directory
	credentials, err := OpenCredentials(root, configured, coreSocket)
	if err != nil {
		t.Fatal(err)
	}
	return credentials
}

func TestCredentials_TheSecretIsKeptMode0600AndSurvivesARestart(t *testing.T) {
	stateDir, coreSocket := t.TempDir(), filepath.Join(t.TempDir(), "core.sock")
	first := openTestCredentials(t, stateDir, "", coreSocket)
	if err := first.keep("the-secret"); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(filepath.Join(stateDir, SecretFileName))
	if err != nil {
		t.Fatal(err)
	}
	if mode := info.Mode().Perm(); mode != 0o600 {
		t.Errorf("the secret's file is mode %o; want 600", mode)
	}
	restarted := openTestCredentials(t, stateDir, "", coreSocket)
	if got := restarted.bearer(); got != "the-secret" {
		t.Errorf("a restarted node carries %q; want the secret it kept", got)
	}
}

func TestCredentials_TheHelloTradesTheCodeAndEachRequestAfterCarriesTheSecret(t *testing.T) {
	core, socket := startFakeCore(t)
	core.mutex.Lock()
	core.helloSecret = "the-secret"
	core.mutex.Unlock()
	stateDir := t.TempDir()
	credentials := openTestCredentials(t, stateDir, "abcd-efgh", socket)
	_, tick := startAgentWithWorkers(t, socket, Workers{Credentials: credentials})
	go func() { tick <- time.Time{} }()
	testutil.Receive(t, core.statuses, "the node's first status")
	core.mutex.Lock()
	hellos, authorization := core.hellos, core.statusAuthorization
	core.mutex.Unlock()
	if len(hellos) == 0 || hellos[0].PairingCode != "abcd-efgh" {
		t.Errorf("the node's hellos %+v; want the first to carry the configured code", hellos)
	}
	if want := nodeproto.BearerPrefix + "the-secret"; authorization != want {
		t.Errorf("the node's status carried Authorization %q; want %q", authorization, want)
	}
	if kept, err := os.ReadFile(filepath.Join(stateDir, SecretFileName)); err != nil || string(kept) != "the-secret" {
		t.Errorf("the node kept %q (%v); want the secret its hello traded for", kept, err)
	}
}

func TestCredentials_TheConfiguredCodeElseTheCoresLocalOneIsTraded(t *testing.T) {
	coreSocket := filepath.Join(t.TempDir(), "core.sock")
	if err := os.WriteFile(coreSocket+nodeproto.LocalPairingCodeSuffix, []byte("local-code\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := openTestCredentials(t, t.TempDir(), "", coreSocket).pairingCode(); got != "local-code" {
		t.Errorf("with no code configured the node trades %q; want the core's local code", got)
	}
	if got := openTestCredentials(t, t.TempDir(), " abcd-efgh ", coreSocket).pairingCode(); got != "abcd-efgh" {
		t.Errorf("with a code configured the node trades %q; want the configured one", got)
	}
}
