// SPDX-License-Identifier: AGPL-3.0-or-later

package relay

import (
	"crypto/tls"
	"io"
	"log/slog"
	"testing"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/relay/relaypair"
)

// askLog asks the stage's relay for its recent log as household, proving secret, and is its answer.
func askLog(t *testing.T, stage *stage, household, secret string) relaypair.LogAnswer {
	t.Helper()
	reached, err := (&tls.Dialer{Config: &tls.Config{
		MinVersion: tls.VersionTLS13, NextProtos: []string{relaypair.LogProtocol},
		// As the core's ownrelay: the relay's key is checked against the pinned one there; here the
		// relay's answer is what is read.
		InsecureSkipVerify: true, //nolint:gosec // the relay's side of the ask is what is tested
	}}).DialContext(t.Context(), "tcp", stage.relay.TLSAddress().String())
	if err != nil {
		t.Fatal(err)
	}
	conn, _ := reached.(*tls.Conn)      //nolint:errcheck // a tls.Dialer gives a *tls.Conn
	defer func() { _ = conn.Close() }() //nolint:errcheck // the answer is read
	if negotiated := conn.ConnectionState().NegotiatedProtocol; negotiated != relaypair.LogProtocol {
		t.Fatalf("the relay negotiated %q; want %q", negotiated, relaypair.LogProtocol)
	}
	exporter, err := relaypair.Exporter(conn.ConnectionState())
	if err != nil {
		t.Fatal(err)
	}
	hello := relaypair.LogHello{
		Version: relaypair.Version, Household: household,
		Proof: relaypair.LogProof(secret, exporter, household),
	}
	if err = relaypair.Send(conn, hello); err != nil {
		t.Fatal(err)
	}
	var answer relaypair.LogAnswer
	if err = relaypair.ReceiveLogAnswer(conn, &answer); err != nil {
		t.Fatal(err)
	}
	return answer
}

// A household relay tells its recent log to a core proving the secret the relay made its
// household, and to nothing else: not another household, nor a proof under another secret, and it
// says not which was wrong (proposals-2026-12-02 E3d; the log names client addresses, D604 §4).
func TestHousehold_TellsItsRecentLogToAPairedCoreAlone(t *testing.T) {
	t.Parallel()
	recent := slogx.NewRecent(slogx.ProcessRecentLimits())
	keeping, err := slogx.NewKeeping(io.Discard, slogx.FormatJSON, slog.LevelInfo, recent)
	if err != nil {
		t.Fatal(err)
	}
	stage := newHouseholdStageKeeping(t, false, recent)
	keeping.InfoContext(t.Context(), "a client allocated", slog.String(slogx.EventKey, "testAllocated"))
	answer := askLog(t, stage, boundHousehold, boundSecret)
	if answer.Refused != "" || len(answer.Log.Lines) == 0 || answer.Log.Lines[0].Message != "a client allocated" {
		t.Fatalf("the paired core was told %+v; want the relay's recent log", answer)
	}
	for name, asked := range map[string]relaypair.LogAnswer{
		"another household": askLog(t, stage, "household-other", boundSecret),
		"another secret":    askLog(t, stage, boundHousehold, boundSecret+"x"),
	} {
		if asked.Refused != relaypair.RefusedCore || len(asked.Log.Lines) != 0 {
			t.Errorf("%s was told %+v; want refused as %q", name, asked, relaypair.RefusedCore)
		}
	}
}

// A household relay that keeps no recent log says so to its paired core.
func TestHousehold_SaysItKeepsNoRecentLog(t *testing.T) {
	t.Parallel()
	stage := newHouseholdStage(t, false)
	if answer := askLog(t, stage, boundHousehold, boundSecret); answer.Refused != relaypair.RefusedNoLog {
		t.Fatalf("the paired core was told %+v; want refused as %q", answer, relaypair.RefusedNoLog)
	}
}
