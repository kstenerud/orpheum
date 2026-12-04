// SPDX-License-Identifier: AGPL-3.0-or-later

package trust_test

import (
	"encoding/base64"
	"io"
	"testing"

	"golang.org/x/crypto/ssh"

	"github.com/kstenerud/orpheum/discovery/trust"
	"github.com/kstenerud/orpheum/discovery/trust/trusttest"
)

// unknownType is an SSH key type no build of Orpheum takes, as a post-quantum one is to a build
// before it (the signing-algorithm finding's §2; D617 §10).
const unknownType = "ssh-unknown-v1@orpheum.test"

// unknownKey is a public key of unknownType: its wire form names the type, then some bytes.
type unknownKey struct{}

func (unknownKey) Type() string { return unknownType }

func (unknownKey) Marshal() []byte {
	return ssh.Marshal(struct {
		Type string
		Key  []byte
	}{unknownType, []byte("a key of a type no build knows")})
}

func (unknownKey) Verify([]byte, *ssh.Signature) error { return nil }

// unknownSigner signs as a key of unknownType would: a signature that names the type.
type unknownSigner struct{}

func (unknownSigner) PublicKey() ssh.PublicKey { return unknownKey{} }

func (unknownSigner) Sign(io.Reader, []byte) (*ssh.Signature, error) {
	return &ssh.Signature{Format: unknownType, Blob: []byte("a signature no build can check")}, nil
}

// A root statement naming a key of a type this build does not know is still taken, with that key
// kept and counting for nothing, so a later key type added beside today's never stops a core
// following its chain (D617 §4; the finding's §2).
func TestParseRootKey_AKeyOfAnUnknownTypeCountsForNothing(t *testing.T) {
	t.Parallel()
	everyday, recovery := trusttest.PlainKey(t, "e1"), trusttest.PlainKey(t, "r1")
	root := trust.Root{
		Chain: trust.ChainDiscovery, Version: 1, Issued: trusttest.Issued(),
		Thresholds: map[trust.Role]int{trust.RoleEveryday: 1, trust.RoleRecovery: 1},
		Keys: []trust.RootKey{
			recovery.RootKey(trust.RoleRecovery), everyday.RootKey(trust.RoleEveryday),
			{
				Role: trust.RoleRecovery, Label: "r2",
				Text: unknownType + " " + base64.StdEncoding.EncodeToString(unknownKey{}.Marshal()),
			},
		},
	}
	payload, err := root.Payload()
	if err != nil {
		t.Fatal(err)
	}
	read, err := trust.ParseRoot(payload)
	if err != nil {
		t.Fatalf("a statement naming a key of an unknown type is refused: %v", err)
	}
	if len(read.Keys) != 3 || read.Keys[2].Label != "r2" || read.Keys[2].Public != nil ||
		read.Keys[2].Fingerprint() != "" {
		t.Fatalf("the keys read are %+v; want the unknown one kept, with no key", read.Keys)
	}
	if read.Keys[0].Public == nil || read.Keys[1].Public == nil {
		t.Error("a key of a known type beside the unknown one has no key")
	}
	signed := trusttest.Sign(t, trust.ChainDiscovery.RootNamespace(), payload, everyday)
	if _, err = trust.Genesis(trust.ChainDiscovery, signed); err != nil {
		t.Errorf("a genesis naming a key of an unknown type is refused: %v", err)
	}
}

// A signature file whose blocks include one by a key of a type this build does not know still holds
// by its other block; the unknown block alone signs nothing (D617 §4; the finding's §2).
func TestVerifyBlocks_ABlockByAnUnknownTypeLeavesTheOthersCounting(t *testing.T) {
	t.Parallel()
	const namespace, payload = "orpheum-test-v1", `{"version":1}`
	known := trusttest.PlainKey(t, "e1")
	unknownBlock, err := trust.Sign(unknownSigner{}, namespace, []byte(payload))
	if err != nil {
		t.Fatal(err)
	}
	knownBlock, err := trust.Sign(known, namespace, []byte(payload))
	if err != nil {
		t.Fatal(err)
	}
	for _, file := range []string{unknownBlock + knownBlock, knownBlock + unknownBlock} {
		if err = trust.VerifyForTest(file, namespace, payload, false, known.PublicKey()); err != nil {
			t.Errorf("a file with a block by an unknown type does not hold by its other block: %v", err)
		}
	}
	if err = trust.VerifyForTest(unknownBlock, namespace, payload, false, known.PublicKey(), unknownKey{}); err == nil {
		t.Error("a block by a key of an unknown type alone holds")
	}
}
