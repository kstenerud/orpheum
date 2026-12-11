// SPDX-License-Identifier: AGPL-3.0-or-later

package ownrelay

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/tls"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/internal/core/turn"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/relay/relaypair"
)

// ErrNoRelay is a core with no own relay paired: there is no relay's log to ask for.
var ErrNoRelay = errors.New("no own relay is paired")

// errNotPinned is a relay whose key is not the one the core pinned when it paired.
var errNotPinned = errors.New("the server there is not the paired relay: its key is not the pinned one")

// errOlderRelay is a relay that answers no ask for its log.
var errOlderRelay = errors.New("the relay does not tell its log: it is older than the core")

// RecentLog is the paired relay's recent log, for the core's problem report (proposals-2026-12-02
// E3d): asked of the relay's TLS listener, which must hold the key pinned at pairing, by the
// core's proof of the secret the relay made its household. ErrNoRelay when none is paired. The
// secret is the proof's key alone; it never crosses the connection or reaches a log line.
func (service *Service) RecentLog(ctx context.Context) (nodeproto.RecentLog, error) {
	service.mutex.Lock()
	paired, secret := service.paired, service.secret
	service.mutex.Unlock()
	if paired == nil {
		return nodeproto.RecentLog{}, ErrNoRelay
	}
	dialer := &tls.Dialer{Config: &tls.Config{
		MinVersion: tls.VersionTLS13, NextProtos: []string{relaypair.LogProtocol},
		// The relay's pairing certificate is its own, signed by no authority: VerifyConnection
		// checks its key is the one pinned at pairing, before anything is sent.
		InsecureSkipVerify: true, //nolint:gosec // VerifyConnection checks the pinned key
		VerifyConnection: func(state tls.ConnectionState) error {
			return pinnedRelay(state, paired.PublicKey)
		},
	}}
	reached, err := dialer.DialContext(ctx, "tcp", paired.Address)
	if err != nil {
		return nodeproto.RecentLog{}, fmt.Errorf("reach the relay at %s: %w", paired.Address, err)
	}
	conn, _ := reached.(*tls.Conn)      //nolint:errcheck // a tls.Dialer gives a *tls.Conn
	defer func() { _ = conn.Close() }() //nolint:errcheck // the answer is read
	//nolint:forbidigo // [guard] one standard-library Close, and no logger in reach (D678)
	stop := context.AfterFunc(ctx, func() { _ = conn.Close() }) //nolint:errcheck // to end it
	defer stop()
	exporter, err := relaypair.Exporter(conn.ConnectionState())
	if err != nil {
		return nodeproto.RecentLog{}, err
	}
	hello := relaypair.LogHello{
		Version: relaypair.Version, Household: paired.Household,
		Proof: turn.OwnRelayLogProof(secret, exporter, paired.Household),
	}
	if sendErr := relaypair.Send(conn, hello); sendErr != nil {
		return nodeproto.RecentLog{}, sendErr
	}
	var answer relaypair.LogAnswer
	if receiveErr := relaypair.ReceiveLogAnswer(conn, &answer); receiveErr != nil {
		return nodeproto.RecentLog{}, receiveErr
	}
	switch answer.Refused {
	case "":
		return answer.Log, nil
	case relaypair.RefusedCore:
		return nodeproto.RecentLog{}, errors.New("the relay does not know this core: pair it again")
	case relaypair.RefusedNoLog:
		return nodeproto.RecentLog{}, errors.New("the relay keeps no recent log")
	case relaypair.RefusedVersion:
		return nodeproto.RecentLog{}, fmt.Errorf("%w: it speaks %d, the core %d",
			ErrVersion, answer.Version, relaypair.Version)
	default:
		return nodeproto.RecentLog{}, fmt.Errorf("the relay refused to tell its log: %s", answer.Refused)
	}
}

// pinnedRelay is nil when state is the relay's log answering, under the key pinned, encoded.
func pinnedRelay(state tls.ConnectionState, pinned []byte) error {
	if state.NegotiatedProtocol != relaypair.LogProtocol {
		return errOlderRelay
	}
	if len(state.PeerCertificates) == 0 {
		return errNotPinned
	}
	publicKey, isEd25519 := state.PeerCertificates[0].PublicKey.(ed25519.PublicKey)
	if !isEd25519 {
		return errNotPinned
	}
	key, err := proof.ParseKey(publicKey)
	if err != nil {
		return errNotPinned
	}
	want, err := proof.ParseKey(pinned)
	if err != nil || !bytes.Equal(key.Encoding(), want.Encoding()) {
		return errNotPinned
	}
	return nil
}
