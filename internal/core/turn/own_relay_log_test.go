// SPDX-License-Identifier: AGPL-3.0-or-later

package turn_test

import (
	"bytes"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/turn"
	"github.com/kstenerud/orpheum/internal/relay/relaypair"
)

// The core's ask for its own relay's recent log carries the proof the relay checks under the secret
// it made the household, and not the secret.
func TestOwnRelayLogProof_IsTheRelaysProofUnderThePairedSecret(t *testing.T) {
	t.Parallel()
	text := strings.Repeat("s", 43)
	exporter := bytes.Repeat([]byte{3}, 32)
	household := relaypair.Household("core-1")
	proof := turn.OwnRelayLogProof(secrets.NewValue(text), exporter, household)
	if !relaypair.Proves(proof, relaypair.LogProof(text, exporter, household)) {
		t.Fatal("the core's proof is not the one the relay checks under the paired secret")
	}
	if bytes.Contains(proof, []byte(text)) {
		t.Fatal("the proof carries the secret")
	}
}
