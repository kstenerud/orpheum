// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"log/slog"
	"math/big"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// keyExchangeName is the name the certificates in these tests are for.
const keyExchangeName = "media.test"

// selfSigned is a certificate for keyExchangeName signed by its own key: the served pair, its two
// PEM files' contents, and a pool that trusts it.
type selfSigned struct {
	pair            tls.Certificate
	certPEM, keyPEM []byte
	roots           *x509.CertPool
}

func newSelfSigned(t *testing.T) selfSigned {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	template := &x509.Certificate{
		SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: keyExchangeName},
		DNSNames:  []string{keyExchangeName},
		NotBefore: time.Unix(0, 0), NotAfter: time.Unix(4_000_000_000, 0),
		IsCA: true, BasicConstraintsValid: true,
		KeyUsage:    x509.KeyUsageDigitalSignature | x509.KeyUsageCertSign,
		ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	keyDER, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	certPEM := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
	keyPEM := pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: keyDER})
	pair, err := tls.X509KeyPair(certPEM, keyPEM)
	if err != nil {
		t.Fatal(err)
	}
	roots := x509.NewCertPool()
	roots.AppendCertsFromPEM(certPEM)
	return selfSigned{pair: pair, certPEM: certPEM, keyPEM: keyPEM, roots: roots}
}

// GetCertificate serves the pair whatever name is asked for.
func (signed selfSigned) GetCertificate(*tls.ClientHelloInfo) (*tls.Certificate, error) {
	return &signed.pair, nil
}

// agreedKeyExchange is the key exchange a handshake with address agrees, from a client offering
// Go's default key shares, X25519MLKEM768 beside X25519, as a current browser does.
func agreedKeyExchange(t *testing.T, address string, roots *x509.CertPool) tls.CurveID {
	t.Helper()
	dialer := &tls.Dialer{Config: &tls.Config{
		ServerName: keyExchangeName, RootCAs: roots, MinVersion: tls.VersionTLS12,
	}}
	connection, err := dialer.DialContext(t.Context(), "tcp", address)
	if err != nil {
		t.Fatalf("a handshake with %s: %v", address, err)
	}
	defer func() { _ = connection.Close() }() //nolint:errcheck // the handshake is what is read
	secured, isTLS := connection.(*tls.Conn)
	if !isTLS {
		t.Fatalf("a TLS dial gave a %T", connection)
	}
	return secured.ConnectionState().CurveID
}

// The core's HTTPS listener agrees the hybrid post-quantum key exchange with a client that offers
// it, so a change to its tls.Config cannot drop it unseen (the post-quantum batch of 2026-12-03).
func TestServeHTTPS_AgreesTheHybridKeyExchange(t *testing.T) {
	t.Parallel()
	signed := newSelfSigned(t)
	listener, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	config, _ := testConfig(t)
	stop := serveHTTPS(t.Context(), config, listener, signed, http.NotFoundHandler(), slog.New(slog.DiscardHandler))
	t.Cleanup(func() { _ = stop() }) //nolint:errcheck // the test's own stop
	if agreed := agreedKeyExchange(t, listener.Addr().String(), signed.roots); agreed != tls.X25519MLKEM768 {
		t.Errorf("the core's HTTPS agreed %v; want X25519MLKEM768", agreed)
	}
}

// A household's own discovery agrees the hybrid post-quantum key exchange with a client that
// offers it. Its tls.Config is the one every certificate setting serves under; files are the
// setting a test can serve without a CA.
func TestServeOwnDiscovery_AgreesTheHybridKeyExchange(t *testing.T) {
	t.Parallel()
	signed := newSelfSigned(t)
	directory := t.TempDir()
	certificateFile, keyFile := filepath.Join(directory, "cert.pem"), filepath.Join(directory, "key.pem")
	for file, text := range map[string][]byte{certificateFile: signed.certPEM, keyFile: signed.keyPEM} {
		if err := os.WriteFile(file, text, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	listener, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	config := discoveryConfig{
		issuer: "https://" + keyExchangeName, stateDir: t.TempDir(), certificate: certificateFiles,
		certificateFile: certificateFile, keyFile: keyFile,
	}
	ctx, stop := context.WithCancel(t.Context())
	served := make(chan error, 1)
	go func() {
		served <- serveOwnDiscovery(ctx, config, listener, http.NotFoundHandler(), discoveryServing{
			clock:  clocktest.NewFake(time.Date(2026, 12, 3, 12, 0, 0, 0, time.UTC)),
			logger: slog.New(slog.DiscardHandler),
		})
	}()
	t.Cleanup(func() {
		stop()
		if serveErr := testutil.Receive(t, served, "serveOwnDiscovery to return once stopped"); serveErr != nil {
			t.Errorf("serveOwnDiscovery = %v; want nil once stopped", serveErr)
		}
	})
	if agreed := agreedKeyExchange(t, listener.Addr().String(), signed.roots); agreed != tls.X25519MLKEM768 {
		t.Errorf("the own discovery agreed %v; want X25519MLKEM768", agreed)
	}
}
