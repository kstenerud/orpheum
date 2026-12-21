// SPDX-License-Identifier: AGPL-3.0-or-later

package proof

import (
	"bytes"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"testing"
)

// linkVector is one case of testdata/link-v2.json, computed apart from both implementations.
type linkVector struct {
	Origin           string `json:"origin"`
	CoreID           string `json:"coreId"`
	Secret           string `json:"secret"`
	SecretAsTyped    string `json:"secretAsTyped"`
	PRK              string `json:"prk"`
	LocateHash       string `json:"locateHash"`
	OfferFingerprint string `json:"offerFingerprint"`
	OfferProof       string `json:"offerProof"`
	PublicKey        string `json:"publicKey"`
	AnswerMessage    string `json:"answerMessage"`
	KeyProof         string `json:"keyProof"`
	Nonce            string `json:"nonce"`
	DirectProof      string `json:"directProof"`
}

func readLinkVectors(t *testing.T) []linkVector {
	t.Helper()
	raw, err := os.ReadFile("testdata/link-v2.json")
	if err != nil {
		t.Fatal(err)
	}
	var vectors struct {
		Cases []linkVector `json:"cases"`
	}
	if err = json.Unmarshal(raw, &vectors); err != nil {
		t.Fatal(err)
	}
	if len(vectors.Cases) == 0 {
		t.Fatal("no cases")
	}
	return vectors.Cases
}

func decoded(t *testing.T, encoded string) []byte {
	t.Helper()
	raw, err := base64.RawURLEncoding.DecodeString(encoded)
	if err != nil {
		t.Fatalf("%q: %v", encoded, err)
	}
	return raw
}

// Every value a link's secret derives is D776 §12's, as the vectors computed apart from both halves
// have it, whether the secret is read as written or as a person or camera gave it.
func TestLinkRoot_DerivesTheVectors(t *testing.T) {
	t.Parallel()
	for _, vector := range readLinkVectors(t) {
		for _, secret := range []string{vector.Secret, vector.SecretAsTyped} {
			root, err := NewLinkRoot(vector.Origin, secret)
			if err != nil {
				t.Fatalf("%s: %v", vector.Origin, err)
			}
			if got := hex.EncodeToString(root.Key()); got != vector.PRK {
				t.Errorf("%s %s: PRK = %s; want %s", vector.Origin, secret, got, vector.PRK)
			}
			checkDerived(t, vector, root)
			checkProofs(t, vector, root)
		}
	}
}

// checkDerived checks the vector's locate hash and offer proof under root, and that root's key
// opens the same root again.
func checkDerived(t *testing.T, vector linkVector, root LinkRoot) {
	t.Helper()
	if got := root.LocateHash(); got != vector.LocateHash {
		t.Errorf("%s: locate hash = %s; want %s", vector.Origin, got, vector.LocateHash)
	}
	if got := Offer(root.OfferKey(), vector.OfferFingerprint); got != vector.OfferProof {
		t.Errorf("%s: offer proof = %s; want %s", vector.Origin, got, vector.OfferProof)
	}
	opened, err := OpenLinkRoot(vector.Origin, root.Key())
	if err != nil || opened.LocateHash() != vector.LocateHash {
		t.Errorf("%s: the root key opened again locates %s, %v", vector.Origin, opened.LocateHash(), err)
	}
}

// checkProofs checks the vector's key proof and direct proof under root.
func checkProofs(t *testing.T, vector linkVector, root LinkRoot) {
	t.Helper()
	publicKey, err := ParseKey(decoded(t, vector.PublicKey))
	if err != nil {
		t.Fatal(err)
	}
	got := root.keyProofOver(publicKey, decoded(t, vector.AnswerMessage))
	if want := decoded(t, vector.KeyProof); !bytes.Equal(got, want) {
		t.Errorf("%s: key proof = %s; want %s", vector.Origin, base64.RawURLEncoding.EncodeToString(got),
			vector.KeyProof)
	}
	nonce := decoded(t, vector.Nonce)
	direct := root.DirectProof(vector.CoreID, nonce, publicKey)
	if !root.VerifyDirectProof(vector.CoreID, nonce, publicKey, decoded(t, vector.DirectProof)) {
		t.Errorf("%s: direct proof = %s; want %s", vector.Origin, base64.RawURLEncoding.EncodeToString(direct),
			vector.DirectProof)
	}
}

// The key proof covers the key and the answer, the direct proof the core, the nonce and the key,
// and both only under the link's own root: anything changed proves nothing.
func TestLinkRoot_ProofsHoldOnlyForWhatTheyCover(t *testing.T) {
	t.Parallel()
	vector := readLinkVectors(t)[0]
	root, err := NewLinkRoot(vector.Origin, vector.Secret)
	if err != nil {
		t.Fatal(err)
	}
	other, err := NewLinkRoot("https://other.example", vector.Secret)
	if err != nil {
		t.Fatal(err)
	}
	publicKey, err := ParseKey(decoded(t, vector.PublicKey))
	if err != nil {
		t.Fatal(err)
	}
	otherKey, err := ParseKey(bytes.Repeat([]byte{7}, 32))
	if err != nil {
		t.Fatal(err)
	}
	answer := Answer{
		CoreID: vector.CoreID, OfferID: "offer-0", OfferFingerprint: vector.OfferFingerprint, SDP: "v=0\r\n",
	}
	proven := root.KeyProof(publicKey, answer)
	if !root.VerifyKeyProof(publicKey, answer, proven) {
		t.Fatal("the key proof does not hold for what it was made over")
	}
	changed := answer
	changed.SDP = "v=1\r\n"
	if root.VerifyKeyProof(otherKey, answer, proven) || root.VerifyKeyProof(publicKey, changed, proven) ||
		other.VerifyKeyProof(publicKey, answer, proven) || (LinkRoot{}).VerifyKeyProof(publicKey, answer, proven) {
		t.Error("a key proof holds for another key, answer or link")
	}
	nonce := decoded(t, vector.Nonce)
	direct := root.DirectProof(vector.CoreID, nonce, publicKey)
	if root.VerifyDirectProof("tvwxyz0123456789abcdefghjk", nonce, publicKey, direct) ||
		root.VerifyDirectProof(vector.CoreID, nonce[1:], publicKey, direct) ||
		root.VerifyDirectProof(vector.CoreID, nonce, otherKey, direct) ||
		other.VerifyDirectProof(vector.CoreID, nonce, publicKey, direct) {
		t.Error("a direct proof holds for another core, nonce, key or origin")
	}
	if bytes.Equal(root.OfferKey(), decoded(t, root.LocateHash())) {
		t.Error("the offer key is the locate hash the discovery holds")
	}
}

// An origin salts a link one way however it is written: lower case, a default port dropped; what is
// not an origin is refused (D776 §9).
func TestCanonicalOrigin_IsOneFormOfTheOrigin(t *testing.T) {
	t.Parallel()
	for written, want := range map[string]string{
		"https://Home.Example:443":  "https://home.example",
		"HTTPS://home.example/":     "https://home.example",
		"https://home.example:8443": "https://home.example:8443",
		"http://home.example:80":    "http://home.example",
		"http://[FE80::1]:8080":     "http://[fe80::1]:8080",
	} {
		if got, err := CanonicalOrigin(written); err != nil || got != want {
			t.Errorf("CanonicalOrigin(%q) = %q, %v; want %q", written, got, err, want)
		}
	}
	for _, written := range []string{
		"", "home.example", "ftp://home.example", "https://home.example/together", "https://a@home.example",
		"https://home.example?x", "https://home.example#x", "https://home.example:",
	} {
		if _, err := CanonicalOrigin(written); !errors.Is(err, ErrNotAnOrigin) {
			t.Errorf("CanonicalOrigin(%q) = %v; want ErrNotAnOrigin", written, err)
		}
	}
}
