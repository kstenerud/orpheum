// SPDX-License-Identifier: AGPL-3.0-or-later

package relaypair

import (
	"crypto/hmac"
	"crypto/sha256"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// LogProtocol is the ALPN a paired core asks the relay's TLS listener for to read the relay's
// recent log for its problem report (proposals-2026-12-02 E3d). It is served under the pairing's
// certificate, which the core has pinned.
const LogProtocol = "orpheum-relay-log/1"

// MaxLogAnswerBytes bounds a LogAnswer, its line's end included: the bound the core reads a
// node's recent log under.
const MaxLogAnswerBytes = 64 << 20

// Why a relay refuses to tell a core its recent log, as its LogAnswer names it; RefusedVersion
// too.
const (
	// RefusedCore is a household the relay has not paired, or a proof not made under its secret:
	// the relay says not which, so a caller learns nothing of who is paired.
	RefusedCore = "core"
	// RefusedNoLog is a relay that keeps no recent log.
	RefusedNoLog = "log"
)

// logLabel is what a core's proof of its secret is made under, so it is no pairing proof.
const logLabel = "orpheum relay log: the core\x00"

// LogHello is a paired core's ask for the relay's recent log: the version it speaks, its
// household's name and its proof of the household's secret over this connection's exporter.
type LogHello struct {
	Version   int    `json:"version"`
	Household string `json:"household"`
	Proof     []byte `json:"proof"`
}

// LogAnswer is the relay's answer: its version and its recent log, or why it refused.
type LogAnswer struct {
	Version int                 `json:"version"`
	Refused string              `json:"refused,omitempty"`
	Log     nodeproto.RecentLog `json:"log"`
}

// LogProof is a core's proof, for household, of the secret the relay made it, on the connection
// exporter came from. The secret is only its key: it never crosses the connection.
func LogProof(secret string, exporter []byte, household string) []byte {
	mac := hmac.New(sha256.New, []byte(secret))
	// A hash.Hash's Write never returns an error.
	_, _ = mac.Write([]byte(logLabel))
	_, _ = mac.Write(exporter)
	_, _ = mac.Write([]byte(household))
	return mac.Sum(nil)
}
