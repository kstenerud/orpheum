// SPDX-License-Identifier: AGPL-3.0-or-later

package relay

import (
	"context"
	"crypto/tls"
	"fmt"
	"log/slog"
	"slices"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/relay/relaypair"
)

// tellLog reads a core's LogHello on conn and answers it with the relay's recent log when the core
// proves the secret the relay made its household, for its problem report (proposals-2026-12-02
// E3d). Only a paired core is told: the log names client addresses (D604 §4).
func (desk *pairingDesk) tellLog(ctx context.Context, conn *tls.Conn) {
	exporter, err := relaypair.Exporter(conn.ConnectionState())
	if err != nil {
		desk.logRefused(ctx, conn, "exporter")
		return
	}
	var hello relaypair.LogHello
	if err = relaypair.Receive(conn, &hello); err != nil {
		desk.logRefused(ctx, conn, "unread")
		return
	}
	answer, err := desk.logAnswer(hello, exporter)
	if err != nil {
		desk.parts.Logger.ErrorContext(ctx, "the relay could not read its paired cores",
			slog.String(slogx.EventKey, "relayLogFailed"), slog.Any("err", err))
		return
	}
	if answer.Refused != "" {
		desk.logRefused(ctx, conn, answer.Refused)
	}
	// A core that has gone learns nothing.
	_ = relaypair.SendLogAnswer(conn, answer) //nolint:errcheck // nothing is left to tell
}

// logAnswer is the relay's LogAnswer to hello on the connection exporter came from.
func (desk *pairingDesk) logAnswer(hello relaypair.LogHello, exporter []byte) (relaypair.LogAnswer, error) {
	refuse := func(why string) relaypair.LogAnswer {
		return relaypair.LogAnswer{Version: relaypair.Version, Refused: why}
	}
	if hello.Version != relaypair.Version {
		return refuse(relaypair.RefusedVersion), nil
	}
	var cores []pairedCore
	err := desk.store.locked(func() error {
		record, err := desk.store.read()
		cores = record.Cores
		return err
	})
	if err != nil {
		return relaypair.LogAnswer{}, fmt.Errorf("read the relay's state: %w", err)
	}
	proven := slices.ContainsFunc(cores, func(core pairedCore) bool {
		return core.Household == hello.Household &&
			relaypair.Proves(hello.Proof, relaypair.LogProof(core.Secret, exporter, hello.Household))
	})
	if !proven {
		return refuse(relaypair.RefusedCore), nil
	}
	if desk.parts.Recent == nil {
		return refuse(relaypair.RefusedNoLog), nil
	}
	answer := relaypair.LogAnswer{Version: relaypair.Version}
	answer.Log.Read(desk.parts.Recent, desk.parts.Clock.Now())
	return answer, nil
}

// logRefused logs an ask for the relay's log refused, with why; never the proof or a secret.
func (desk *pairingDesk) logRefused(ctx context.Context, conn *tls.Conn, why string) {
	desk.parts.Logger.InfoContext(ctx, "the relay refused to tell its log",
		slog.String(slogx.EventKey, "relayLogRefused"), slog.String("reason", why),
		slog.String("source", shortened(conn.RemoteAddr())))
}
