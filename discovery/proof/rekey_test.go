// SPDX-License-Identifier: AGPL-3.0-or-later

package proof

import (
	"crypto/ed25519"
	"crypto/rand"
	"errors"
	"strings"
	"testing"
	"time"
)

// rekeyCoreID is the core the tests' statements name.
const rekeyCoreID = "k7xq2m4pcore"

// signer is an Ed25519 key a test signs statements with, and its Key.
type signer struct {
	private ed25519.PrivateKey
	key     Key
}

// newSigner is a new Ed25519 key.
func newSigner(t *testing.T) signer {
	t.Helper()
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return signer{private: private, key: keyOf(t, public)}
}

// signedRekey is old's change to next, of sequence, signed by both.
func signedRekey(t *testing.T, old, next signer, sequence int64) SignedRekey {
	t.Helper()
	statement, err := Rekey{
		CoreID: rekeyCoreID, Sequence: sequence, Old: old.key, New: next.key,
		Made: time.UnixMilli(1_790_000_000_000),
	}.Statement()
	if err != nil {
		t.Fatal(err)
	}
	return SignedRekey{
		Statement:    statement,
		OldSignature: ed25519.Sign(old.private, RekeyMessage(statement)),
		NewSignature: ed25519.Sign(next.private, RekeyMessage(statement)),
	}
}

// A statement holds only with both signatures: the old key's vouching for the new, the new's proving
// it is held, so none names a key its maker lacks (D617 §6.2).
func TestRekey_BothKeysMustSign(t *testing.T) {
	t.Parallel()
	old, next := newSigner(t), newSigner(t)
	signed := signedRekey(t, old, next, 1)
	read, err := ReadRekey(signed)
	if err != nil || !read.Old.Equal(old.key) || !read.New.Equal(next.key) || read.Sequence != 1 ||
		read.CoreID != rekeyCoreID || read.Made.UnixMilli() != 1_790_000_000_000 {
		t.Fatalf("a statement both keys signed reads as %+v, %v", read, err)
	}
	wantStart := "orpheum-signed core-rekey 1\ncore " + rekeyCoreID + "\nsequence 1\nold " + KeyLabel(old.key) +
		"\nnew " + KeyLabel(next.key) + "\nmade 1790000000000\n"
	if string(signed.Statement) != wantStart {
		t.Errorf("the statement is %q, want %q", signed.Statement, wantStart)
	}
	stranger := newSigner(t)
	cases := map[string]SignedRekey{
		"the old key's alone":    {Statement: signed.Statement, OldSignature: signed.OldSignature},
		"the new key's alone":    {Statement: signed.Statement, NewSignature: signed.NewSignature},
		"the new key's in both":  {signed.Statement, signed.NewSignature, signed.NewSignature},
		"the signatures swapped": {signed.Statement, signed.NewSignature, signed.OldSignature},
		"another key's for the old": {
			signed.Statement, ed25519.Sign(stranger.private, RekeyMessage(signed.Statement)), signed.NewSignature,
		},
		"over the statement without its purpose": {
			signed.Statement, ed25519.Sign(old.private, signed.Statement), signed.NewSignature,
		},
	}
	for name, unsigned := range cases {
		if _, err := ReadRekey(unsigned); !errors.Is(err, ErrRekeyNotSigned) {
			t.Errorf("%s: %v, want ErrRekeyNotSigned", name, err)
		}
	}
}

// A holder takes a statement only whose old key is the key it holds, so a statement moves only the
// holders of that key; and only for its core, in its turn (D617 §6.4, §6.5).
func TestRekey_AStatementWhoseOldIsNotTheHeldKeyIsRefused(t *testing.T) {
	t.Parallel()
	held, other, next := newSigner(t), newSigner(t), newSigner(t)
	_, err := CheckRekey(held.key, rekeyCoreID, nil, signedRekey(t, other, next, 1))
	if !errors.Is(err, ErrRekeyNotTheHeldKey) {
		t.Errorf("a statement from another key: %v, want ErrRekeyNotTheHeldKey", err)
	}
	_, err = CheckRekey(held.key, "anothercore", nil, signedRekey(t, held, next, 1))
	if !errors.Is(err, ErrRekeyAnotherCore) {
		t.Errorf("a statement for another core: %v, want ErrRekeyAnotherCore", err)
	}
	_, err = CheckRekey(held.key, rekeyCoreID, nil, signedRekey(t, held, next, 2))
	if !errors.Is(err, ErrRekeyOutOfSequence) {
		t.Errorf("a first statement of sequence 2: %v, want ErrRekeyOutOfSequence", err)
	}
	first := signedRekey(t, held, next, 1)
	rekey, err := CheckRekey(held.key, rekeyCoreID, nil, first)
	if err != nil || !rekey.New.Equal(next.key) {
		t.Fatalf("the held key's statement: %+v, %v", rekey, err)
	}
	third := newSigner(t)
	chain := []SignedRekey{first}
	if _, err = CheckRekey(next.key, rekeyCoreID, chain, signedRekey(t, next, third, 2)); err != nil {
		t.Errorf("the second statement, from the key the first moved to: %v", err)
	}
	_, err = CheckRekey(next.key, rekeyCoreID, chain, signedRekey(t, held, third, 2))
	if !errors.Is(err, ErrRekeyNotTheHeldKey) {
		t.Errorf("a second statement from the key the first replaced: %v, want ErrRekeyNotTheHeldKey", err)
	}
	if _, err = CheckRekey(next.key, rekeyCoreID, chain, first); !errors.Is(err, ErrRekeyAlreadyTaken) {
		t.Errorf("the first statement sent again: %v, want ErrRekeyAlreadyTaken", err)
	}
}

// Two different statements of one sequence, both signed by the old key, are an equivocation: the
// second is refused, since the old key is in other hands (D617 §6.7).
func TestRekey_TwoStatementsOfOneSequenceAreAnEquivocation(t *testing.T) {
	t.Parallel()
	old, next, stranger := newSigner(t), newSigner(t), newSigner(t)
	first := signedRekey(t, old, next, 1)
	second := signedRekey(t, old, stranger, 1)
	_, err := CheckRekey(next.key, rekeyCoreID, []SignedRekey{first}, second)
	if !errors.Is(err, ErrRekeyEquivocation) {
		t.Errorf("a second statement of sequence 1: %v, want ErrRekeyEquivocation", err)
	}
}

// A core reading the chain served for it finds an equivocation in a statement of one of its own keys
// that its chain lacks: a second of a sequence it holds, or a change from its key now that it never
// made; the chain it made, served whole, is none (D618 §3).
func TestRekey_AServedChangeOfTheCoresOwnKeyItLacksIsAnEquivocation(t *testing.T) {
	t.Parallel()
	old, next, stranger := newSigner(t), newSigner(t), newSigner(t)
	own := []SignedRekey{signedRekey(t, old, next, 1)}
	if err := CheckServedRekeys(next.key, rekeyCoreID, own, own); err != nil {
		t.Errorf("the core's own chain, served: %v, want none", err)
	}
	second := []SignedRekey{signedRekey(t, old, stranger, 1)}
	if err := CheckServedRekeys(next.key, rekeyCoreID, own, second); !errors.Is(err, ErrRekeyEquivocation) {
		t.Errorf("a second change from an old key: %v, want ErrRekeyEquivocation", err)
	}
	onward := append(append([]SignedRekey{}, own...), signedRekey(t, next, stranger, 2))
	if err := CheckServedRekeys(next.key, rekeyCoreID, own, onward); !errors.Is(err, ErrRekeyEquivocation) {
		t.Errorf("a change from the key held the core never made: %v, want ErrRekeyEquivocation", err)
	}
}

// A statement whose new key is of an algorithm this build does not know is refused by name, so the
// holder is told to update (D617 §3); a change to the key already held is none.
func TestRekey_ANewKeyOfAnUnknownAlgorithmIsRefusedByName(t *testing.T) {
	t.Parallel()
	old := newSigner(t)
	statement := []byte("orpheum-signed core-rekey 1\ncore " + rekeyCoreID + "\nsequence 1\nold " + KeyLabel(old.key) +
		"\nnew " + KeyLabel(Key{encoding: typed("mldsa65", make([]byte, 40))}) + "\nmade 1790000000000\n")
	_, err := ReadRekey(SignedRekey{
		Statement: statement, OldSignature: ed25519.Sign(old.private, RekeyMessage(statement)),
	})
	if !errors.Is(err, ErrUnknownKeyAlgorithm) || !strings.Contains(err.Error(), "mldsa65") {
		t.Errorf("a new key of an unknown algorithm: %v", err)
	}
	_, err = Rekey{
		CoreID: rekeyCoreID, Sequence: 1, Old: old.key, New: old.key, Made: time.UnixMilli(1_790_000_000_000),
	}.Statement()
	if !errors.Is(err, ErrNotARekey) {
		t.Errorf("a change to the same key: %v, want ErrNotARekey", err)
	}
}
