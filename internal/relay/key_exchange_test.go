// SPDX-License-Identifier: AGPL-3.0-or-later

package relay

import (
	"crypto/tls"
	"testing"

	"github.com/kstenerud/orpheum/internal/relay/relaypair"
)

// agreedKeyExchange is the key exchange a handshake with the stage's TLS listener agrees, from a
// client on config offering Go's default key shares, X25519MLKEM768 beside X25519, as a current
// browser does.
func (stage *stage) agreedKeyExchange(t *testing.T, config *tls.Config) tls.CurveID {
	t.Helper()
	connection, err := (&tls.Dialer{Config: config}).DialContext(t.Context(), "tcp", stage.relay.TLSAddress().String())
	if err != nil {
		t.Fatalf("a handshake with the relay: %v", err)
	}
	defer func() { _ = connection.Close() }() //nolint:errcheck // the handshake is what is read
	secured, isTLS := connection.(*tls.Conn)
	if !isTLS {
		t.Fatalf("a TLS dial gave a %T", connection)
	}
	return secured.ConnectionState().CurveID
}

// turnClient is a browser's TLS for TURN over TLS to the stage's relay.
func (stage *stage) turnClient() *tls.Config {
	return &tls.Config{RootCAs: stage.certPool, ServerName: "relay.test", MinVersion: tls.VersionTLS12}
}

// The hosted relay's TURN over TLS agrees the hybrid post-quantum key exchange with a client that
// offers it, so a change to its tls.Config cannot drop it unseen (the post-quantum batch of
// 2026-12-03).
func TestRelay_AgreesTheHybridKeyExchangeOverTLS(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	if agreed := stage.agreedKeyExchange(t, stage.turnClient()); agreed != tls.X25519MLKEM768 {
		t.Errorf("TURN over TLS agreed %v; want X25519MLKEM768", agreed)
	}
}

// A household relay agrees the hybrid post-quantum key exchange both for TURN over TLS and for a
// core's pairing, each served under a tls.Config of its own.
func TestHousehold_AgreesTheHybridKeyExchangeForTURNAndThePairing(t *testing.T) {
	t.Parallel()
	stage := newHouseholdStage(t, true)
	if agreed := stage.agreedKeyExchange(t, stage.turnClient()); agreed != tls.X25519MLKEM768 {
		t.Errorf("TURN over TLS agreed %v; want X25519MLKEM768", agreed)
	}
	pairing := &tls.Config{
		MinVersion: tls.VersionTLS13, NextProtos: []string{relaypair.Protocol},
		// As the core's ownrelay.Pair: the pairing certificate is the relay's own, signed by no
		// authority, and only the handshake's key exchange is read here.
		InsecureSkipVerify: true, //nolint:gosec // no data passes; the handshake alone is read
	}
	if agreed := stage.agreedKeyExchange(t, pairing); agreed != tls.X25519MLKEM768 {
		t.Errorf("the pairing agreed %v; want X25519MLKEM768", agreed)
	}
}
