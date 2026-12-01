// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/tls"
	"log/slog"
	"math/big"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/certificate"
	"github.com/kstenerud/orpheum/internal/core/certificate/certificatetest"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// The default certificate setting is ACME at Let's Encrypt, which a config need not name.
func TestOwnDiscoveryConfig_ObtainsItsCertificateFromLetsEncryptByDefault(t *testing.T) {
	t.Parallel()
	config, err := loadDiscoveryConfig(writeDiscoveryConfig(t,
		"issuer = \"discovery.example.org\"\nstate_dir = \"/var/lib/orpheum-discovery\"\n"+
			"acme_email = \"a@example.org\"\n"))
	if err != nil {
		t.Fatal(err)
	}
	if config.certificate != certificateACME || config.acmeDirectory != certificate.LetsEncrypt ||
		config.acmeEmail != "a@example.org" {
		t.Errorf("config = %q at %q for %q; want acme at Let's Encrypt's for the e-mail given",
			config.certificate, config.acmeDirectory, config.acmeEmail)
	}
}

// servedSerial is the serial of the certificate the discovery's listener serves for name, trusted
// by the CA's root.
func servedSerial(t *testing.T, address, name string, authority *certificatetest.CA, now func() time.Time) *big.Int {
	t.Helper()
	dialer := &tls.Dialer{Config: &tls.Config{
		ServerName: name, RootCAs: authority.Roots(), MinVersion: tls.VersionTLS12, Time: now,
	}}
	connection, err := dialer.DialContext(t.Context(), "tcp", address)
	if err != nil {
		t.Fatalf("a browser's handshake for %s: %v", name, err)
	}
	defer func() { _ = connection.Close() }() //nolint:errcheck // done reading
	tlsConnection, isTLS := connection.(*tls.Conn)
	if !isTLS {
		t.Fatalf("a handshake for %s made no TLS connection", name)
	}
	return tlsConnection.ConnectionState().PeerCertificates[0].SerialNumber
}

// With certificate "acme", the discovery proves its issuer's name by TLS-ALPN-01 on its own
// listener, serves the certificate obtained, keeps it and the ACME account's key in state_dir for
// its owner alone, and renews it while it runs, serving the renewed one with no restart (D603).
func TestServeOwnDiscovery_ObtainsItsCertificateByTLSALPNAndRenewsItWhileRunning(t *testing.T) {
	t.Parallel()
	const name = "discovery.example.org"
	start := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	fakeClock := clocktest.NewFake(start)
	authority := certificatetest.NewCA(t, nil, start, 90*24*time.Hour)
	listener, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	authority.ProveByTLSALPN(listener.Addr().String())
	client, err := outbound.NewClient(5*time.Second, "test")
	if err != nil {
		t.Fatal(err)
	}
	stateDir := t.TempDir()
	config := discoveryConfig{
		issuer: "https://" + name, stateDir: stateDir, certificate: certificateACME,
		acmeEmail: "a@example.org", acmeDirectory: authority.Directory(),
	}
	ctx, stop := context.WithCancel(t.Context())
	served := make(chan error, 1)
	go func() {
		served <- serveOwnDiscovery(ctx, config, listener, http.NotFoundHandler(),
			discoveryServing{clock: fakeClock, http: client, logger: slog.New(slog.DiscardHandler)})
	}()
	t.Cleanup(func() {
		stop()
		if serveErr := testutil.Receive(t, served, "serveOwnDiscovery to return once stopped"); serveErr != nil {
			t.Errorf("serveOwnDiscovery = %v; want nil once stopped", serveErr)
		}
	})
	if !fakeClock.AwaitArmed(t.Context(), 1) || authority.Issued() != 1 {
		t.Fatalf("at start, the CA issued %d; want one", authority.Issued())
	}
	first := servedSerial(t, listener.Addr().String(), name, authority, fakeClock.Now)
	for _, file := range []string{"tls-certificate.pem", "tls-key.pem", "acme-account-key.pem"} {
		info, statErr := os.Stat(filepath.Join(stateDir, file))
		if statErr != nil || info.Mode().Perm() != 0o600 {
			t.Errorf("%s in state_dir: %v, %v; want it kept at 0600", file, info, statErr)
		}
	}
	// Two months on, a month before it expires, the next look renews it.
	later := start.Add(61 * 24 * time.Hour)
	authority.SetNow(later)
	fakeClock.Advance(later.Sub(start))
	if !fakeClock.AwaitArmed(t.Context(), 1) || authority.Issued() != 2 {
		t.Fatalf("a month before it expired, the CA issued %d in all; want a second", authority.Issued())
	}
	if renewed := servedSerial(t, listener.Addr().String(), name, authority, fakeClock.Now); renewed.Cmp(first) == 0 {
		t.Errorf("after the renewal the listener serves serial %v still; want the renewed certificate", renewed)
	}
}
