// SPDX-License-Identifier: AGPL-3.0-or-later

package certificate

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"net"
	"testing"

	"golang.org/x/crypto/acme"

	"github.com/kstenerud/orpheum/internal/core/providers/cloudflare/cloudflaretest"
)

// serveHandshakes answers TLS handshakes on a loopback listener with service's certificates, as a
// household's own discovery's listener does, and returns its address.
func serveHandshakes(t *testing.T, service *Service) string {
	t.Helper()
	plain, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	listener := tls.NewListener(plain, &tls.Config{
		GetCertificate: service.GetCertificate, NextProtos: []string{acme.ALPNProto}, MinVersion: tls.VersionTLS12,
	})
	t.Cleanup(func() { _ = listener.Close() }) //nolint:errcheck // the test's end
	go func() {
		for {
			connection, acceptErr := listener.Accept()
			if acceptErr != nil {
				return
			}
			if tlsConnection, isTLS := connection.(*tls.Conn); isTLS {
				_ = tlsConnection.HandshakeContext(t.Context()) //nolint:errcheck // the CA judges it
			}
			_ = connection.Close() //nolint:errcheck // done
		}
	}()
	return listener.Addr().String()
}

// With TLSALPN, the name is proven by TLS-ALPN-01 on the listener the service hands its
// certificates to, with no DNS: the CA's handshake there is given the challenge's certificate, and
// the certificate obtained is served at once and kept (RFC 8737; D603).
func TestObtain_ProvesTheNameByTLSALPNOnTheListenerItServes(t *testing.T) {
	t.Parallel()
	bench := newBench(t, cloudflaretest.Token)
	parts := bench.parts
	parts.DNS, parts.TLSALPN = nil, true
	service, err := New(parts)
	if err != nil {
		t.Fatal(err)
	}
	bench.authority.ProveByTLSALPN(serveHandshakes(t, service))
	if err = service.Obtain(t.Context()); err != nil {
		t.Fatal(err)
	}
	served, err := service.GetCertificate(&tls.ClientHelloInfo{ServerName: domain})
	if err != nil || served.Leaf == nil {
		t.Fatalf("GetCertificate = %v, %v; want the certificate obtained", served, err)
	}
	if _, err = served.Leaf.Verify(x509.VerifyOptions{DNSName: domain, Roots: bench.authority.Roots()}); err != nil {
		t.Errorf("the certificate served is not the CA's for %s: %v", domain, err)
	}
	if _, err = bench.files.ReadPersistentFile(certificateFile); err != nil {
		t.Errorf("the certificate is not kept: %v", err)
	}
	if set := bench.dns.EverSet("_acme-challenge." + domain); len(set) != 0 {
		t.Errorf("TLS-ALPN-01 set DNS records %v; want none", set)
	}
}

// The challenge's certificate is served only to a handshake by acme-tls/1, only for the name being
// proven, and only while the challenge is answered: every other handshake is given the real one.
func TestGetCertificate_ServesTheChallengesCertificateForItsNameAloneWhileAnswered(t *testing.T) {
	t.Parallel()
	bench := newBench(t, cloudflaretest.Token)
	if err := bench.service.Obtain(t.Context()); err != nil {
		t.Fatal(err)
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	withdraw, err := bench.service.serveChallenge(t.Context(), &acme.Client{Key: key}, domain, "a-token")
	if err != nil {
		t.Fatal(err)
	}
	asked := func(name string, protocols ...string) *tls.Certificate {
		served, _ := bench.service.GetCertificate( //nolint:errcheck // nil is the answer looked at
			&tls.ClientHelloInfo{ServerName: name, SupportedProtos: protocols})
		return served
	}
	challenge := asked(domain, acme.ALPNProto)
	if challenge == nil || challenge.Leaf.Issuer.String() != challenge.Leaf.Subject.String() {
		t.Fatalf("a handshake by acme-tls/1 for %s was given %v; want the challenge's own certificate",
			domain, challenge)
	}
	if served := asked("other.example.org", acme.ALPNProto); served != nil {
		t.Errorf("a handshake by acme-tls/1 for another name was given %v; want none", served.Leaf.DNSNames)
	}
	if served := asked(domain, "h2", "http/1.1"); served == nil || served == challenge {
		t.Errorf("a browser's handshake was given %v; want the certificate obtained", served)
	}
	withdraw()
	if _, err = bench.service.GetCertificate(&tls.ClientHelloInfo{
		ServerName: domain, SupportedProtos: []string{acme.ALPNProto},
	}); !errors.Is(err, errNoChallenge) {
		t.Errorf("once withdrawn, a handshake by acme-tls/1 got %v; want errNoChallenge", err)
	}
}
