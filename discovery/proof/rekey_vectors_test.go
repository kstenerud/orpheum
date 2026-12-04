// SPDX-License-Identifier: AGPL-3.0-or-later

package proof

import (
	"bytes"
	"crypto/ed25519"
	"encoding/json"
	"errors"
	"os"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
)

// rekeyVectorsFile holds the chains of key changes the SDK's walk reads too (D617 §6.6): proof writes
// them, and both languages read the same bytes.
const rekeyVectorsFile = "testdata/rekey-chain.json"

// rekeyVectors is rekeyVectorsFile.
type rekeyVectors struct {
	About      string                 `json:"about"`
	CoreID     string                 `json:"coreId"`
	Keys       []rekeyVectorKey       `json:"keys"`
	Statements []rekeyVectorStatement `json:"statements"`
	Walks      []rekeyVectorWalk      `json:"walks"`
	// Served is the chain from key 0 to key 2 as a discovery's RekeysPath and the core's own origin
	// answer it: the wire form each language reads (D618 §4).
	Served discoveryproto.RekeysResponse `json:"served"`
}

// rekeyVectorKey is an Ed25519 key of a seed, with its encoding and fingerprint as proof writes them.
type rekeyVectorKey struct {
	Seed        []byte `json:"seed"`
	Encoding    string `json:"encoding"`
	Fingerprint string `json:"fingerprint"`
}

// rekeyVectorStatement is a change from key Old to key New, its new signature made by NewSigner, and
// the statement and both signatures as the discovery serves them (discoveryproto.SignedRekey).
type rekeyVectorStatement struct {
	Name         string `json:"name"`
	CoreID       string `json:"coreId"`
	Sequence     int64  `json:"sequence"`
	Old          int    `json:"old"`
	New          int    `json:"new"`
	NewSigner    int    `json:"newSigner"`
	IsSigned     bool   `json:"isSigned"`
	Statement    []byte `json:"statement"`
	OldSignature []byte `json:"oldSignature"`
	NewSignature []byte `json:"newSignature"`
}

// rekeyVectorWalk is a holder of key Held shown key Shown with the statements Chain served: whether
// the walk reaches the key shown.
type rekeyVectorWalk struct {
	Name      string `json:"name"`
	Held      int    `json:"held"`
	Shown     int    `json:"shown"`
	Chain     []int  `json:"chain"`
	IsReached bool   `json:"isReached"`
}

// writeRekeyVectors is the file's contents as proof writes them: every statement made by
// Rekey.Statement and signed under RekeyMessage, Ed25519's signatures being of their seed alone.
func writeRekeyVectors(t *testing.T) []byte {
	t.Helper()
	vectors := rekeyVectors{
		About: "A core's chains of key changes (D617 §6), written by discovery/proof's rekey_vectors_test.go " +
			"and read by the SDK's rekey-chain.test.ts: every statement Rekey.Statement's, signed under " +
			"RekeyMessage by the keys of the seeds given; served is the chain from key 0 to key 2 as a " +
			"discovery and the core's own origin answer it.",
		CoreID: rekeyCoreID,
	}
	private := make([]ed25519.PrivateKey, 4)
	publicOf := func(index int) Key {
		return keyOf(t, ed25519.PublicKey(private[index][ed25519.SeedSize:]))
	}
	for index := range private {
		private[index] = ed25519.NewKeyFromSeed(bytes.Repeat([]byte{byte(0xa0 + index)}, ed25519.SeedSize))
		key := publicOf(index)
		vectors.Keys = append(vectors.Keys, rekeyVectorKey{
			Seed: private[index].Seed(), Encoding: KeyLabel(key), Fingerprint: Fingerprint(key),
		})
	}
	for _, made := range []rekeyVectorStatement{
		{Name: "key 0 to key 1, sequence 1", CoreID: rekeyCoreID, Sequence: 1, Old: 0, New: 1, NewSigner: 1},
		{Name: "key 1 to key 2, sequence 2", CoreID: rekeyCoreID, Sequence: 2, Old: 1, New: 2, NewSigner: 2},
		{
			Name: "key 1 to key 3, sequence 2: an equivocation beside the one before", CoreID: rekeyCoreID,
			Sequence: 2, Old: 1, New: 3, NewSigner: 3,
		},
		{
			Name: "key 0 to key 1, its new signature made by key 0", CoreID: rekeyCoreID, Sequence: 1, Old: 0,
			New: 1, NewSigner: 0,
		},
		{Name: "key 0 to key 1, for another core", CoreID: "anothercore", Sequence: 1, Old: 0, New: 1, NewSigner: 1},
	} {
		statement, err := Rekey{
			CoreID: made.CoreID, Sequence: made.Sequence, Old: publicOf(made.Old),
			New: publicOf(made.New), Made: time.UnixMilli(1_790_000_000_000),
		}.Statement()
		if err != nil {
			t.Fatal(err)
		}
		made.IsSigned = made.NewSigner == made.New
		made.Statement = statement
		made.OldSignature = ed25519.Sign(private[made.Old], RekeyMessage(statement))
		made.NewSignature = ed25519.Sign(private[made.NewSigner], RekeyMessage(statement))
		vectors.Statements = append(vectors.Statements, made)
	}
	for _, made := range vectors.Statements[:2] {
		vectors.Served.Rekeys = append(vectors.Served.Rekeys, discoveryproto.SignedRekey{
			Statement: made.Statement, OldSignature: made.OldSignature, NewSignature: made.NewSignature,
		})
	}
	vectors.Walks = []rekeyVectorWalk{
		{Name: "one change behind", Held: 0, Shown: 1, Chain: []int{0}, IsReached: true},
		{
			Name: "two changes behind, the chain served in reverse", Held: 0, Shown: 2, Chain: []int{1, 0},
			IsReached: true,
		},
		{Name: "a step missing", Held: 0, Shown: 2, Chain: []int{1}},
		{Name: "an equivocation on the way", Held: 0, Shown: 2, Chain: []int{0, 1, 2}},
		{Name: "a link the new key did not sign", Held: 0, Shown: 1, Chain: []int{3}},
		{Name: "another core's change", Held: 0, Shown: 1, Chain: []int{4}},
		{Name: "no chain", Held: 0, Shown: 1, Chain: []int{}},
	}
	data, err := json.MarshalIndent(vectors, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	return append(data, '\n')
}

// The vectors the SDK walks are what proof writes and checks: each statement Rekey.Statement's, each
// signature RekeyMessage's, ReadRekey taking the signed ones and refusing the other, and each walk
// that reaches its key one CheckRekey takes step by step from the key held (D617 §6.6).
func TestRekeyVectors_AreWhatProofWritesAndChecks(t *testing.T) {
	t.Parallel()
	held, err := os.ReadFile(rekeyVectorsFile)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(held, writeRekeyVectors(t)) {
		t.Fatalf("%s is not what proof writes: write it again from writeRekeyVectors", rekeyVectorsFile)
	}
	var vectors rekeyVectors
	if err = json.Unmarshal(held, &vectors); err != nil {
		t.Fatal(err)
	}
	signed := func(index int) SignedRekey {
		made := vectors.Statements[index]
		return SignedRekey{Statement: made.Statement, OldSignature: made.OldSignature, NewSignature: made.NewSignature}
	}
	for index, made := range vectors.Statements {
		if _, err = ReadRekey(signed(index)); (err == nil) != made.IsSigned ||
			(err != nil && !errors.Is(err, ErrRekeyNotSigned)) {
			t.Errorf("%s: ReadRekey = %v", made.Name, err)
		}
	}
	for _, walk := range vectors.Walks {
		if !walk.IsReached {
			continue
		}
		steps := slices.Clone(walk.Chain)
		slices.SortFunc(steps, func(a, b int) int {
			return int(vectors.Statements[a].Sequence - vectors.Statements[b].Sequence)
		})
		reached, chain := keyOfLabelT(t, vectors.Keys[walk.Held].Encoding), []SignedRekey{}
		for _, step := range steps {
			taken, checkErr := CheckRekey(reached, vectors.CoreID, chain, signed(step))
			if checkErr != nil {
				t.Fatalf("%s: step %d: %v", walk.Name, step, checkErr)
			}
			reached, chain = taken.New, append(chain, signed(step))
		}
		if KeyLabel(reached) != vectors.Keys[walk.Shown].Encoding {
			t.Errorf("%s: the chain ends at %s", walk.Name, Fingerprint(reached))
		}
	}
}

// The chain as served, read in the wire form, walks from key 0 to key 2 by CheckRekey (D618 §4).
func TestRekeyVectors_TheChainServedWalksToItsLastKey(t *testing.T) {
	t.Parallel()
	held, err := os.ReadFile(rekeyVectorsFile)
	if err != nil {
		t.Fatal(err)
	}
	var vectors rekeyVectors
	if err = json.Unmarshal(held, &vectors); err != nil {
		t.Fatal(err)
	}
	reached, chain := keyOfLabelT(t, vectors.Keys[0].Encoding), []SignedRekey{}
	for _, served := range vectors.Served.Rekeys {
		taken, checkErr := CheckRekey(reached, vectors.CoreID, chain, SignedRekey(served))
		if checkErr != nil {
			t.Fatalf("the chain served: %v", checkErr)
		}
		reached, chain = taken.New, append(chain, SignedRekey(served))
	}
	if KeyLabel(reached) != vectors.Keys[2].Encoding {
		t.Errorf("the chain served ends at %s; want key 2", Fingerprint(reached))
	}
}

// keyOfLabelT is the key a vector's encoding reads as.
func keyOfLabelT(t *testing.T, label string) Key {
	t.Helper()
	key, err := keyOfLabel(label)
	if err != nil {
		t.Fatal(err)
	}
	return key
}
