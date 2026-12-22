// SPDX-License-Identifier: AGPL-3.0-or-later

package relay

import (
	"context"
	"crypto/ed25519"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"net"
	"slices"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/discovery/relaycred"
	"github.com/kstenerud/orpheum/internal/platform/randbytes"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/relay/relaypair"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// pairingWithin bounds a connection on the household relay's TLS listener from its first byte to
// its handshake's end, and a pairing from its handshake's end to its answer.
const pairingWithin = 15 * time.Second

// secretBytes is a paired core's secret's randomness; its base64url text is the key.
const secretBytes = 32

// errNoTURNCertificate is a TURN over TLS client at a household relay with no certificate: its
// listener serves the pairing alone (the plan's §5, Config).
var errNoTURNCertificate = errors.New("the relay serves TURN over TLS with no certificate")

// pairingDesk pairs cores to a household relay (the plan's §5, flow 1): it checks a core's proof
// of the open code, makes the core's household a secret, writes it to the state and binds it in
// the picker, so the core's credentials hold from that moment, with no restart.
type pairingDesk struct {
	store       stateStore
	parts       Parts
	picker      *secretPicker
	certificate tls.Certificate
}

// newPairingDesk is the desk for record, its TLS served under the record's pairing key.
func newPairingDesk(store stateStore, record householdRecord, parts Parts, picker *secretPicker) (*pairingDesk, error) {
	key := ed25519.NewKeyFromSeed(record.PairingKey)
	now := parts.Clock.Now()
	template := &x509.Certificate{
		SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "orpheum relay pairing"},
		NotBefore: now.Add(-time.Hour), NotAfter: now.AddDate(100, 0, 0),
	}
	der, err := x509.CreateCertificate(parts.Random, template, template, key.Public(), key)
	if err != nil {
		return nil, fmt.Errorf("make the relay's pairing certificate: %w", err)
	}
	return &pairingDesk{
		store: store, parts: parts, picker: picker,
		certificate: tls.Certificate{Certificate: [][]byte{der}, PrivateKey: key},
	}, nil
}

// pair reads a core's Hello on conn and answers it.
func (desk *pairingDesk) pair(ctx context.Context, conn *tls.Conn) {
	source := conn.RemoteAddr()
	exporter, err := relaypair.Exporter(conn.ConnectionState())
	if err != nil {
		desk.refused(ctx, source, "exporter")
		return
	}
	var hello relaypair.Hello
	if err = relaypair.Receive(conn, &hello); err != nil {
		desk.refused(ctx, source, "unread")
		return
	}
	answer := desk.answer(ctx, hello, exporter)
	if answer.Refused != "" {
		desk.refused(ctx, source, answer.Refused)
	}
	// A core that has gone learns nothing; the relay has paired it either way.
	_ = relaypair.Send(conn, answer) //nolint:errcheck // nothing is left to tell
}

// answer is the relay's Answer to hello on the connection exporter came from.
func (desk *pairingDesk) answer(ctx context.Context, hello relaypair.Hello, exporter []byte) relaypair.Answer {
	refuse := func(why string) relaypair.Answer {
		return relaypair.Answer{Version: relaypair.Version, Refused: why}
	}
	if hello.Version != relaypair.Version {
		return refuse(relaypair.RefusedVersion)
	}
	if _, err := (relaycred.Credential{
		ExpiresAt: desk.parts.Clock.Now(), Role: relaycred.RoleClient, Household: hello.Household, Kbps: 1,
	}).Username(); err != nil {
		return refuse(relaypair.RefusedHousehold)
	}
	var answer relaypair.Answer
	err := desk.store.locked(func() error {
		record, err := desk.store.read()
		if err != nil {
			return err
		}
		now := desk.parts.Clock.Now()
		if record.Code == "" || !now.Before(time.UnixMilli(record.CodeExpiresAtMs)) ||
			!relaypair.Proves(hello.Proof, relaypair.CoreProof(record.Code, exporter, hello.Household)) {
			answer = refuse(relaypair.RefusedCode)
			return nil
		}
		text, err := randbytes.Base64URLSecret(desk.parts.Random, secretBytes)
		if err != nil {
			return fmt.Errorf("make a core's secret: %w", err)
		}
		secret, err := relaycred.NewSecret([]byte(text))
		if err != nil {
			return err
		}
		proof := relaypair.RelayProof(record.Code, exporter, hello.Household)
		record.Code, record.CodeExpiresAtMs = "", 0
		record.Cores = slices.DeleteFunc(record.Cores, func(core pairedCore) bool {
			return core.Household == hello.Household
		})
		record.Cores = append(record.Cores, pairedCore{
			Household: hello.Household, Secret: text, PairedAtMs: now.UnixMilli(),
		})
		if writeErr := desk.store.write(record); writeErr != nil {
			return writeErr
		}
		desk.picker.bind(hello.Household, secret)
		answer = relaypair.Answer{Version: relaypair.Version, Proof: proof, Secret: text}
		return nil
	})
	if err != nil {
		desk.parts.Logger.ErrorContext(ctx, "the relay could not pair a core",
			slog.String(slogx.EventKey, "relayPairingFailed"), slog.Any("err", err))
		return refuse(relaypair.RefusedRelay)
	}
	if answer.Refused == "" {
		desk.parts.Logger.InfoContext(ctx, "a core paired with the relay",
			slog.String(slogx.EventKey, "relayPaired"), slog.String("household", hello.Household))
	}
	return answer
}

// refused logs a pairing refused, with why; never the code, the proof or a secret.
func (desk *pairingDesk) refused(ctx context.Context, source net.Addr, why string) {
	desk.parts.Logger.InfoContext(ctx, "the relay refused a pairing",
		slog.String(slogx.EventKey, "relayPairingRefused"), slog.String("reason", why),
		slog.String("source", shortened(source)))
}

// pairingListener is a household relay's TLS listener: it finishes each handshake itself, pairs a
// connection that asked for relaypair.Protocol, tells a paired core its recent log on one that
// asked for relaypair.LogProtocol, and hands every other to TURN, served under the
// relay's certificate when it has one and refused when it has none.
type pairingListener struct {
	raw       net.Listener
	ctx       context.Context //nolint:containedctx // the listener's life, which its connections end with
	cancel    context.CancelFunc
	desk      *pairingDesk
	config    *tls.Config
	turn      chan net.Conn
	group     sync.WaitGroup
	closeOnce sync.Once
	closeErr  error
}

// newPairingListener serves raw until Close; certificate is nil when the relay has none.
func newPairingListener(
	ctx context.Context, raw net.Listener, desk *pairingDesk, certificate *certificateFiles,
) *pairingListener {
	listening, cancel := context.WithCancel(ctx)
	pairing := &tls.Config{
		MinVersion: tls.VersionTLS13, Certificates: []tls.Certificate{desk.certificate},
		NextProtos: []string{relaypair.Protocol},
	}
	logging := &tls.Config{
		MinVersion: tls.VersionTLS13, Certificates: []tls.Certificate{desk.certificate},
		NextProtos: []string{relaypair.LogProtocol},
	}
	listener := &pairingListener{
		raw: raw, ctx: listening, cancel: cancel, desk: desk, turn: make(chan net.Conn),
		config: &tls.Config{
			MinVersion: tls.VersionTLS12,
			GetConfigForClient: func(hello *tls.ClientHelloInfo) (*tls.Config, error) {
				if slices.Contains(hello.SupportedProtos, relaypair.Protocol) {
					return pairing, nil
				}
				if slices.Contains(hello.SupportedProtos, relaypair.LogProtocol) {
					return logging, nil
				}
				if certificate == nil {
					return nil, errNoTURNCertificate
				}
				return &tls.Config{MinVersion: tls.VersionTLS12, GetCertificate: certificate.get}, nil
			},
		},
	}
	listener.group.Add(1)
	guard.Go(listening, listener.logger(), "relayPairingAccept", listener.acceptAll)
	return listener
}

// logger is the relay's logger, the desk's.
func (listener *pairingListener) logger() *slog.Logger { return listener.desk.parts.Logger }

// acceptAll takes each connection until the listener closes.
func (listener *pairingListener) acceptAll() {
	defer listener.group.Done()
	for {
		raw, err := listener.raw.Accept()
		if err != nil {
			return
		}
		listener.group.Add(1)
		// One connection's routing is a unit of its own: one that panics ends alone.
		guard.Go(listener.ctx, listener.logger(), "relayPairingRoute", func() { listener.route(listener.ctx, raw) })
	}
}

// route finishes raw's handshake, then pairs it or hands it to TURN, until ctx ends.
func (listener *pairingListener) route(ctx context.Context, raw net.Conn) {
	defer listener.group.Done()
	conn := tls.Server(raw, listener.config)
	shaking, stopShaking := context.WithTimeout(ctx, pairingWithin)
	err := conn.HandshakeContext(shaking)
	stopShaking()
	if err != nil {
		_ = raw.Close() //nolint:errcheck // the handshake failed; nothing was sent
		return
	}
	switch conn.ConnectionState().NegotiatedProtocol {
	case relaypair.Protocol:
		listener.answer(ctx, conn, listener.desk.pair)
		return
	case relaypair.LogProtocol:
		listener.answer(ctx, conn, listener.desk.tellLog)
		return
	}
	select {
	case listener.turn <- conn:
	case <-ctx.Done():
		_ = conn.Close() //nolint:errcheck // the relay is stopping
	}
}

// answer answers conn by serve within pairingWithin, then closes it.
func (listener *pairingListener) answer(ctx context.Context, conn *tls.Conn, serve func(context.Context, *tls.Conn)) {
	answering, stop := context.WithTimeout(ctx, pairingWithin)
	closeAtEnd := guard.AfterContext(answering, listener.logger(), "relayPairingClose", func() {
		_ = conn.Close() //nolint:errcheck // to end it
	})
	serve(answering, conn)
	closeAtEnd()
	stop()
	_ = conn.Close() //nolint:errcheck // it is answered
}

// Accept is the next TURN over TLS connection, its handshake done.
func (listener *pairingListener) Accept() (net.Conn, error) {
	select {
	case conn := <-listener.turn:
		return conn, nil
	case <-listener.ctx.Done():
		return nil, net.ErrClosed
	}
}

// Close stops the listener and waits for each connection it was routing.
func (listener *pairingListener) Close() error {
	listener.closeOnce.Do(func() {
		listener.cancel()
		listener.closeErr = listener.raw.Close()
		listener.group.Wait()
	})
	return listener.closeErr
}

// Addr is where the listener listens.
func (listener *pairingListener) Addr() net.Addr { return listener.raw.Addr() }
