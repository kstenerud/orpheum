// SPDX-License-Identifier: AGPL-3.0-or-later

package ownrelay

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"strconv"
	"strings"
	"time"
)

// errNoProvenName is a relay's TLS listener whose certificate names no host a `turns:` URL can
// carry.
var errNoProvenName = errors.New("the relay's certificate names no host")

// provenName is where the relay at address serves TURN over TLS, as host:port: the name its
// certificate's first DNS name gives, once the certificate is proven for that name to roots (nil:
// the system's) at now, and address's port. An error when it serves no TURN over TLS, as a
// household relay with no certificate does not, or its certificate is proven for no name: the
// relay is then handed out by `turn:` alone.
//
// The core learns the name this way, from the relay's own certificate, because the pairing names
// the relay by IP (D604 §2) and carries no name.
func provenName(ctx context.Context, address netip.AddrPort, roots *x509.CertPool, now time.Time) (string, error) {
	var proven string
	dialer := tls.Dialer{Config: &tls.Config{
		MinVersion: tls.VersionTLS12,
		// VerifyConnection verifies the chain, for the name the certificate gives: the name is what
		// is learned here, so it cannot be the handshake's ServerName.
		InsecureSkipVerify: true, //nolint:gosec // VerifyConnection below verifies the chain
		VerifyConnection: func(state tls.ConnectionState) error {
			name, err := verifiedName(state.PeerCertificates, roots, now)
			proven = name
			return err
		},
	}}
	conn, err := dialer.DialContext(ctx, "tcp", address.String())
	if err != nil {
		return "", fmt.Errorf("the relay's TURN over TLS: %w", err)
	}
	_ = conn.Close() //nolint:errcheck // the handshake is what was wanted
	return net.JoinHostPort(proven, strconv.Itoa(int(address.Port()))), nil
}

// verifiedName is the first DNS name of chain's leaf, once the chain is verified for it.
func verifiedName(chain []*x509.Certificate, roots *x509.CertPool, now time.Time) (string, error) {
	if len(chain) == 0 || len(chain[0].DNSNames) == 0 || strings.HasPrefix(chain[0].DNSNames[0], "*") {
		return "", errNoProvenName
	}
	intermediates := x509.NewCertPool()
	for _, certificate := range chain[1:] {
		intermediates.AddCert(certificate)
	}
	name := chain[0].DNSNames[0]
	if _, err := chain[0].Verify(x509.VerifyOptions{
		Roots: roots, Intermediates: intermediates, DNSName: name, CurrentTime: now,
	}); err != nil {
		return "", fmt.Errorf("the relay's certificate for %s: %w", name, err)
	}
	return name, nil
}
