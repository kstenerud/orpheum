// SPDX-License-Identifier: AGPL-3.0-or-later

package single

import (
	"context"
	"crypto/ed25519"
	"encoding/json"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/proof"
)

// parsed is signer's key as proof reads it.
func (signer key) parsed(t *testing.T) proof.Key {
	t.Helper()
	parsed, err := proof.ParseKey(signer.public)
	if err != nil {
		t.Fatal(err)
	}
	return parsed
}

// rekeyTo is old's first change, to next, for coreID, signed by both, as a core sends it.
func rekeyTo(t *testing.T, old, next key, coreID string) discoveryproto.RekeyRequest {
	t.Helper()
	statement, err := proof.Rekey{
		CoreID: coreID, Sequence: 1, Old: old.parsed(t), New: next.parsed(t),
		Made: time.UnixMilli(1_790_000_000_000),
	}.Statement()
	if err != nil {
		t.Fatal(err)
	}
	return discoveryproto.RekeyRequest{Rekey: discoveryproto.SignedRekey{
		Statement:    statement,
		OldSignature: ed25519.Sign(old.private, proof.RekeyMessage(statement)),
		NewSignature: ed25519.Sign(next.private, proof.RekeyMessage(statement)),
	}}
}

// chainOf is the chain the client API answers for coreID, to anyone.
func (built clientStage) chainOf(t *testing.T, coreID string) []discoveryproto.SignedRekey {
	t.Helper()
	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet,
		built.client.URL+discoveryproto.RekeysPath(coreID), http.NoBody)
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set(discoveryproto.ProtocolHeader, discoveryproto.ProtocolVersion)
	response, err := built.client.Client().Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close() //nolint:errcheck // read to the end below
	var chain discoveryproto.RekeysResponse
	if response.StatusCode != http.StatusOK {
		t.Fatalf("the chain answered %d", response.StatusCode)
	}
	if err = json.NewDecoder(response.Body).Decode(&chain); err != nil {
		t.Fatal(err)
	}
	return chain.Rekeys
}

// A statement both keys signed, over a session of the old key, binds the new key to the core's id:
// the old key's sessions and its signalling connection end, the old key opens none, the new key opens
// one for the same id, and the chain is served to anyone who names the core (D617 §6.3–6.5).
func TestSingle_ARekeySignedByTheHeldKeyMovesTheCoreAndEndsTheOldSessions(t *testing.T) {
	t.Parallel()
	built := newClientStage(t)
	if chain := built.chainOf(t, built.coreID); len(chain) != 0 {
		t.Fatalf("a core that never changed its key has a chain of %d", len(chain))
	}
	connection := built.dial(t, built.token)
	next := newKey(t)
	changed := rekeyTo(t, built.signer, next, built.coreID)
	if status := built.call(t, http.MethodPost, discoveryproto.PathRekey, built.token, changed,
		nil); status != http.StatusNoContent {
		t.Fatalf("the re-key answered %d", status)
	}
	if status := built.call(t, http.MethodGet, discoveryproto.PathStatus, built.token, nil,
		nil); status != http.StatusUnauthorized {
		t.Errorf("the old key's session answered %d after the re-key; want 401", status)
	}
	// A connection left open would answer nothing: the wait is bounded so the test fails, not hangs.
	reading, stop := context.WithTimeout(t.Context(), 5*time.Second)
	defer stop()
	if _, _, err := connection.Read(reading); err == nil || errors.Is(err, context.DeadlineExceeded) ||
		reading.Err() != nil {
		t.Error("the old key's signalling connection is still open after the re-key")
	}
	if status, _ := built.sessionAs(t, built.signer, built.coreID, "first"); status == http.StatusOK {
		t.Error("the old key still opens a session after the re-key")
	}
	token := built.session(t, next, built.coreID)
	if status := built.call(t, http.MethodGet, discoveryproto.PathStatus, token, nil, nil); status != http.StatusOK {
		t.Errorf("the new key's session answered %d", status)
	}
	chain := built.chainOf(t, built.coreID)
	if len(chain) != 1 || string(chain[0].Statement) != string(changed.Rekey.Statement) {
		t.Errorf("the chain served is %d statements; want the one taken", len(chain))
	}
	if chain := built.chainOf(t, "anothercore"); len(chain) != 0 {
		t.Errorf("a core the discovery does not hold has a chain of %d", len(chain))
	}
	sentAgain(t, &built, token, changed)
}

// sentAgain checks, after the change taken, that the same statement sent again after a lost answer
// is answered as taken, and that another of its sequence is an equivocation, refused, the key staying
// the one taken first.
func sentAgain(t *testing.T, built *clientStage, token string, changed discoveryproto.RekeyRequest) {
	t.Helper()
	if status := built.call(t, http.MethodPost, discoveryproto.PathRekey, token, changed,
		nil); status != http.StatusNoContent {
		t.Errorf("the statement sent again answered %d; want 204", status)
	}
	stranger := newKey(t)
	status, code := built.refusalOf(t, http.MethodPost, discoveryproto.PathRekey, token,
		rekeyTo(t, built.signer, stranger, built.coreID))
	if status != http.StatusConflict || code != discoveryproto.RefusalRekey {
		t.Errorf("a second statement of sequence 1 answered %d %q", status, code)
	}
	if status, _ := built.sessionAs(t, stranger, built.coreID, "first"); status == http.StatusOK {
		t.Error("the equivocation's key opens a session")
	}
}

// A statement the discovery refuses leaves the core's key as it was: one the new key alone signed,
// and one whose old key is not the key held (D617 §6.4).
func TestSingle_ARekeyNotSignedByTheHeldKeyIsRefused(t *testing.T) {
	t.Parallel()
	built := newClientStage(t)
	stranger, next := newKey(t), newKey(t)
	unsigned := rekeyTo(t, built.signer, next, built.coreID)
	unsigned.Rekey.OldSignature = nil
	for name, refused := range map[string]discoveryproto.RekeyRequest{
		"signed by the new key alone":    unsigned,
		"from a key other than the held": rekeyTo(t, stranger, next, built.coreID),
	} {
		status, code := built.refusalOf(t, http.MethodPost, discoveryproto.PathRekey, built.token, refused)
		if status != http.StatusConflict || code != discoveryproto.RefusalRekey {
			t.Errorf("%s: answered %d %q", name, status, code)
		}
	}
	if status := built.call(t, http.MethodGet, discoveryproto.PathStatus, built.token, nil,
		nil); status != http.StatusOK {
		t.Errorf("the held key's session answered %d after refused re-keys", status)
	}
	if chain := built.chainOf(t, built.coreID); len(chain) != 0 {
		t.Errorf("refused statements were kept: a chain of %d", len(chain))
	}
}
