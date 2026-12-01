// SPDX-License-Identifier: AGPL-3.0-or-later

package ownrelay

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"log/slog"
	"math/big"
	"net"
	"net/netip"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/relay"
)

// startCertifiedHousehold is a household relay on loopback serving TURN over TLS under a
// certificate for relay.test, and the pool that trusts it.
func startCertifiedHousehold(t *testing.T) (household, *x509.CertPool) {
	t.Helper()
	directory := t.TempDir()
	certificateFile, keyFile := filepath.Join(directory, "tls-cert.pem"), filepath.Join(directory, "tls-key.pem")
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	template := &x509.Certificate{
		SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "relay.test"}, DNSNames: []string{"relay.test"},
		NotBefore: time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), NotAfter: time.Date(2036, 1, 1, 0, 0, 0, 0, time.UTC),
		IsCA: true, BasicConstraintsValid: true,
		KeyUsage:    x509.KeyUsageDigitalSignature | x509.KeyUsageCertSign,
		ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	keyDER, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	for file, block := range map[string]*pem.Block{
		certificateFile: {Type: "CERTIFICATE", Bytes: der}, keyFile: {Type: "PRIVATE KEY", Bytes: keyDER},
	} {
		if err = os.WriteFile(file, pem.EncodeToMemory(block), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	parsed, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatal(err)
	}
	roots := x509.NewCertPool()
	roots.AddCert(parsed)
	started := household{
		stateDir: t.TempDir(), clock: clocktest.NewFake(time.Date(2026, 12, 1, 20, 0, 0, 0, time.UTC)),
	}
	served, err := relay.Start(t.Context(), relay.Config{
		Mode: relay.ModeHousehold, StateDir: started.stateDir, PublicAddress: net.IPv4(127, 0, 0, 1),
		Listen: "127.0.0.1:0", ListenTLS: "127.0.0.1:0", RelayPortMin: 40000, RelayPortMax: 49999,
		CertificateFile: certificateFile, KeyFile: keyFile,
	}, relay.Parts{
		Clock: started.clock, Logger: slog.New(slog.DiscardHandler), Random: rand.Reader,
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = served.Close() }) //nolint:errcheck // the test's end
	started.relay = served
	return started, roots
}

// A relay whose TLS listener serves a certificate the core's roots prove for a name is handed out
// by `turns:` at that name, on its TLS port, after its `turn:` by IP; one whose certificate is proven
// for no name, and one with no certificate, by `turn:` alone (D604 §2, the household relay plan's
// R4).
func TestService_HandsOutTURNOverTLSAtTheNameTheRelaysCertificateProves(t *testing.T) {
	t.Parallel()
	started, roots := startCertifiedHousehold(t)
	urlsWith := func(t *testing.T, started household, roots *x509.CertPool) []string {
		t.Helper()
		kept := newMemory()
		service, err := New(t.Context(), Parts{
			Files: kept, Secrets: kept, Rates: kept, Clock: started.clock, Logger: slog.New(slog.DiscardHandler),
			CoreID: coreID, TURNPort: turnPortOf(t, started.relay), Roots: roots,
		})
		if err != nil {
			t.Fatal(err)
		}
		pairService(t, service, started)
		service.Test(t.Context())
		clients, core := service.ForClients(t.Context()), service.ForCore(t.Context())
		if len(clients) != 1 || len(core) != 1 || !slices.Equal(clients[0].URLs, core[0].URLs) {
			t.Fatalf("the relay handed out %v to clients and %v to the core; want it once to each", clients, core)
		}
		return clients[0].URLs
	}

	tlsPort := netip.MustParseAddrPort(started.relay.TLSAddress().String()).Port()
	turnAt := netip.MustParseAddrPort(started.relay.Address().String()).String()
	byIP := []string{"turn:" + turnAt + "?transport=udp", "turn:" + turnAt + "?transport=tcp"}
	atName := net.JoinHostPort("relay.test", strconv.Itoa(int(tlsPort)))
	secured := append(slices.Clone(byIP), "turns:"+atName+"?transport=tcp")
	if urls := urlsWith(t, started, roots); !slices.Equal(urls, secured) {
		t.Errorf("a relay with a proven certificate: %v; want %v", urls, secured)
	}
	if urls := urlsWith(t, started, x509.NewCertPool()); !slices.Equal(urls, byIP) {
		t.Errorf("a relay whose certificate no root proves: %v; want %v", urls, byIP)
	}
	bare := startHousehold(t)
	bareAt := netip.MustParseAddrPort(bare.relay.Address().String()).String()
	if urls, want := urlsWith(t, bare, roots),
		[]string{"turn:" + bareAt + "?transport=udp", "turn:" + bareAt + "?transport=tcp"}; !slices.Equal(urls, want) {
		t.Errorf("a relay with no certificate: %v; want %v", urls, want)
	}
}
