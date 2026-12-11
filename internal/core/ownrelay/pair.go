// SPDX-License-Identifier: AGPL-3.0-or-later

package ownrelay

import (
	"context"
	"crypto/ed25519"
	"crypto/tls"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/discovery/relaycred"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/relay/relaypair"
)

// Paired is a relay a pairing left the core with.
type Paired struct {
	// Household is the name the core's credentials on the relay go by.
	Household string
	// Secret is the secret the relay made for the household; credentials are made under its text.
	Secret secrets.Value
	// PublicKey is the relay's pairing key, which the core pins, kept in its typed encoding (D617 §1).
	PublicKey proof.Key
	// FingerprintText is that key's fingerprint as `orpheum relay code` printed it.
	FingerprintText string
}

var (
	// ErrCodeRefused is a code the relay refused: wrong, used already, or more than an hour old.
	ErrCodeRefused = errors.New("the relay refused the code: it is wrong, used already or more than an hour old")
	// ErrVersion is a relay that speaks another pairing version.
	ErrVersion = errors.New("the relay speaks another version of the pairing: update the older of the two")
	// ErrNotTheRelay is an answer that does not prove the code: it is not the relay that printed it.
	ErrNotTheRelay = errors.New("the server there did not prove the code: it is not the relay that printed it")
)

// Pair pairs the core whose id is coreID to the relay at address (host:port of its TLS listener)
// by the code it printed, as typed.
func Pair(ctx context.Context, address, typedCode, coreID string) (Paired, error) {
	code, err := relaypair.ReadCode(typedCode)
	if err != nil {
		return Paired{}, err
	}
	dialer := &tls.Dialer{Config: &tls.Config{
		MinVersion: tls.VersionTLS13, NextProtos: []string{relaypair.Protocol},
		// The relay's pairing certificate is its own, signed by no authority: the relay is proven
		// by its proof of the code over this connection's exporter, and its key is pinned after.
		InsecureSkipVerify: true, //nolint:gosec // the code's proof over the exporter authenticates the relay
	}}
	reached, err := dialer.DialContext(ctx, "tcp", address)
	if err != nil {
		return Paired{}, fmt.Errorf("reach the relay at %s: %w", address, err)
	}
	conn, _ := reached.(*tls.Conn)      //nolint:errcheck // a tls.Dialer gives a *tls.Conn
	defer func() { _ = conn.Close() }() //nolint:errcheck // the outcome is decided
	//nolint:forbidigo // [guard] one standard-library Close, and no logger in reach (D678)
	stop := context.AfterFunc(ctx, func() { _ = conn.Close() }) //nolint:errcheck // to end it
	defer stop()
	return pairOver(conn, code, relaypair.Household(coreID))
}

// pairOver sends conn the core's proof for household and reads the relay's answer.
func pairOver(conn *tls.Conn, code, household string) (Paired, error) {
	state := conn.ConnectionState()
	if state.NegotiatedProtocol != relaypair.Protocol || len(state.PeerCertificates) == 0 {
		return Paired{}, fmt.Errorf("%w: it does not pair", ErrNotTheRelay)
	}
	publicKey, isEd25519 := state.PeerCertificates[0].PublicKey.(ed25519.PublicKey)
	if !isEd25519 {
		return Paired{}, fmt.Errorf("%w: its key is not a relay's", ErrNotTheRelay)
	}
	fingerprinted, err := proof.ParseKey(publicKey)
	if err != nil {
		return Paired{}, fmt.Errorf("%w: its key is not a relay's: %w", ErrNotTheRelay, err)
	}
	exporter, err := relaypair.Exporter(state)
	if err != nil {
		return Paired{}, err
	}
	hello := relaypair.Hello{
		Version: relaypair.Version, Household: household,
		Proof: relaypair.CoreProof(code, exporter, household),
	}
	if err := relaypair.Send(conn, hello); err != nil {
		return Paired{}, err
	}
	var answer relaypair.Answer
	if err := relaypair.Receive(conn, &answer); err != nil {
		return Paired{}, err
	}
	switch answer.Refused {
	case "":
	case relaypair.RefusedCode:
		return Paired{}, ErrCodeRefused
	case relaypair.RefusedVersion:
		return Paired{}, fmt.Errorf("%w: it speaks %d, the core %d", ErrVersion, answer.Version, relaypair.Version)
	default:
		return Paired{}, fmt.Errorf("the relay refused the pairing: %s", answer.Refused)
	}
	if !relaypair.Proves(answer.Proof, relaypair.RelayProof(code, exporter, household)) {
		return Paired{}, ErrNotTheRelay
	}
	if len(answer.Secret) < relaycred.MinSecretBytes {
		return Paired{}, errors.New("the relay's secret is shorter than a relay secret")
	}
	return Paired{
		Household: household, Secret: secrets.NewValue(answer.Secret), PublicKey: fingerprinted,
		FingerprintText: proof.FingerprintText(fingerprinted),
	}, nil
}
