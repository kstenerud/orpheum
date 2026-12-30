// SPDX-License-Identifier: AGPL-3.0-or-later

package nodestest

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"log/slog"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// NewExchanges are the nodes' exchanges a test drives, built from parts as the server builds them
// (nodes.NewExchanges), with what a test leaves unset filled: attempt tokens from crypto/rand, a
// discarded log, a minute's silence, a cache of the test's own, seeded settings and the test key's
// work seals (Sealed). The clock is the
// test's to give.
func NewExchanges(tb testing.TB, parts nodes.ExchangeParts) *nodes.Exchanges {
	tb.Helper()
	if parts.Clock == nil {
		tb.Fatal("nodestest.NewExchanges: the test gives the exchanges' clock")
	}
	if parts.Random == nil {
		parts.Random = rand.Reader
	}
	if parts.Logger == nil {
		parts.Logger = slog.New(slog.DiscardHandler)
	}
	if parts.Cache == nil {
		parts.Cache = storetest.OpenCache(tb)
	}
	if parts.Settings == nil {
		parts.Settings = settingstest.Seeded(tb, storetest.OpenMigrated(tb))
	}
	if parts.Sealer == nil {
		parts.Sealer = sealer(tb)
	}
	return nodes.NewExchanges(parts)
}

// sealer seals the work of exchanges whose test gives no sealer: one fixed key, made from fixed bytes,
// so that Sealed seals as those exchanges do without a key held between calls.
func sealer(tb testing.TB) secrets.Key {
	tb.Helper()
	key, err := secrets.GenerateKey(bytes.NewReader(bytes.Repeat([]byte{0x5e}, 32)))
	if err != nil {
		tb.Fatalf("nodestest: make the work-seal key: %v", err)
	}
	return key
}

// Sealed is result with the seal that exchanges NewExchanges built give its work for the node nodeID,
// as the attempt it names (its JobID and AttemptToken, so set them first), as a node echoes the one its
// command carried: a test that delivers a result it made, as no command sent, plays the node of work it
// was given.
func Sealed(tb testing.TB, nodeID int64, result nodeproto.Result) nodeproto.Result {
	tb.Helper()
	if result.Work == nil {
		tb.Fatal("nodestest.Sealed: the result names no work to seal")
	}
	encoded, err := json.Marshal(result.Work.WithoutBytes())
	if err != nil {
		tb.Fatalf("nodestest.Sealed: encode the work: %v", err)
	}
	result.WorkSeal = sealer(tb).SealWork(nodeID, result.JobID, result.AttemptToken, encoded)
	return result
}
