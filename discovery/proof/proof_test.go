// SPDX-License-Identifier: AGPL-3.0-or-later

package proof

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/discovery/safe32code"
)

const (
	discoveryA = "od1-discoverya"
	discoveryB = "od1-discoveryb"
)

// A signature made to enrol does not open a session, nor the reverse, and a key that is not a key
// verifies nothing (D273).
func TestVerify_ASignatureServesOnlyThePurposeItWasMadeFor(t *testing.T) {
	t.Parallel()
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	signature := ed25519.Sign(private, Message("enrol", discoveryA, "k7xq2", "n0nce"))
	if !Verify(keyOf(t, public), "enrol", discoveryA, "k7xq2", "n0nce", signature) {
		t.Error("a signature for enrolling does not verify for enrolling")
	}
	if Verify(keyOf(t, public), "session", discoveryA, "k7xq2", "n0nce", signature) {
		t.Error("a signature for enrolling verifies for a session")
	}
	if Verify(keyOf(t, public), "enrol", discoveryA, "k7xq2", "another", signature) {
		t.Error("a signature over one nonce verifies over another")
	}
	short, err := ParseKey(public[:8])
	if err == nil || Verify(short, "enrol", discoveryA, "k7xq2", "n0nce", signature) {
		t.Error("a key of the wrong size verifies a signature")
	}
}

// A signature is bound to the discovery the core called and to the core: one discovery cannot pass
// another's challenge to the core and use the signature there, nor one core's serve another (C8,
// X12), by its identity (the root key audit's F14).
func TestVerify_ASignatureServesOnlyTheDiscoveryAndCoreItWasMadeFor(t *testing.T) {
	t.Parallel()
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	signature := ed25519.Sign(private, Message("session", discoveryA, "k7xq2", "n0nce"))
	if !Verify(keyOf(t, public), "session", discoveryA, "k7xq2", "n0nce", signature) {
		t.Error("a signature does not verify at the discovery it was made for")
	}
	if Verify(keyOf(t, public), "session", discoveryB, "k7xq2", "n0nce", signature) {
		t.Error("a signature made for one discovery verifies at another")
	}
	if Verify(keyOf(t, public), "session", discoveryA, "other", "n0nce", signature) {
		t.Error("a signature made for one core verifies for another")
	}
}

// An answer's signature covers its exact SDP, the offer it answers and the fingerprint that offer
// carried; a change to any fails it (the protocol's §2.5 item 4; A7, A9).
func TestVerifyAnswer_CoversTheExactSDPTheOfferAndItsFingerprint(t *testing.T) {
	t.Parallel()
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	const fingerprint = "sha-256 AB:CD"
	answer := Answer{CoreID: "k7xq2", OfferID: "7", OfferFingerprint: fingerprint, SDP: "v=0\r\na=x\r\n"}
	signature := ed25519.Sign(private, answer.Message())
	if !VerifyAnswer(keyOf(t, public), answer, signature) {
		t.Fatal("the answer's own signature does not verify")
	}
	for name, changed := range map[string]Answer{
		"another SDP":         {CoreID: "k7xq2", OfferID: "7", OfferFingerprint: fingerprint, SDP: "v=0\r\na=y\r\n"},
		"another offer":       {CoreID: "k7xq2", OfferID: "8", OfferFingerprint: fingerprint, SDP: answer.SDP},
		"another fingerprint": {CoreID: "k7xq2", OfferID: "7", OfferFingerprint: "sha-256 EF:01", SDP: answer.SDP},
		"another core":        {CoreID: "other", OfferID: "7", OfferFingerprint: fingerprint, SDP: answer.SDP},
	} {
		if VerifyAnswer(keyOf(t, public), changed, signature) {
			t.Errorf("the signature verifies over %s", name)
		}
	}
}

// The fingerprint links carry is the SHA-256 of the public key, base64url without padding (§3.1).
func TestFingerprint_IsTheKeysSHA256InBase64URL(t *testing.T) {
	t.Parallel()
	zero := make(ed25519.PublicKey, ed25519.PublicKeySize)
	// SHA-256 of 32 zero bytes is 66687aad...f925; its base64url, unpadded:
	if got := Fingerprint(keyOf(t, zero)); got != "Zmh6rfhivXdsj8GLjp-OIAiXFIVu4jOzkCpZHQ1fKSU" {
		t.Errorf("Fingerprint(32 zero bytes) = %q", got)
	}
}

func TestOffer_ProvesOnlyItsFingerprintUnderItsKey(t *testing.T) {
	t.Parallel()
	key := SessionOfferKey("a session's token")
	proven := Offer(key, "sha-256 AB:CD")
	if !VerifyOffer(key, "sha-256 AB:CD", proven) {
		t.Error("an offer's own proof does not verify")
	}
	if VerifyOffer(key, "sha-256 AB:CE", proven) {
		t.Error("the proof verified for another fingerprint: a discovery could swap in its own certificate")
	}
	if VerifyOffer(SessionOfferKey("another session's token"), "sha-256 AB:CD", proven) {
		t.Error("the proof verified under another key")
	}
	if digest := sha256.Sum256([]byte("a session's token")); string(key) != string(digest[:]) {
		t.Error("a session's offer key is not SHA-256 of its token, the hash the core keeps")
	}
}

func TestFingerprintText_IsTheSameDigestInSafe32Groups(t *testing.T) {
	t.Parallel()
	public, _, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	text := FingerprintText(keyOf(t, public))
	if len(text) != 52+12 || strings.Count(text, "-") != 12 {
		t.Fatalf("FingerprintText = %q; want 13 groups of four", text)
	}
	read, err := safe32code.Read(strings.ToUpper(text), 52)
	if err != nil || read != text {
		t.Errorf("the text read back as typed, in capitals, is %q, %v; want it unchanged", read, err)
	}
	digest := sha256.Sum256(public)
	again, err := safe32code.WriteBytes(append(digest[:], 0), 52)
	if err != nil || again != text {
		t.Errorf("FingerprintText = %q; want the key's SHA-256 in safe32, %q", text, again)
	}
}

// clientManifestVector is the vector key's signature over the manifest {"files":[]}, which the web
// client's tests hold too, so the loader checks what the core signs.
const clientManifestVector = "UoKlrdFrAoHSyIoY1izKxSjrqGmsqj7KVvSJQWAvuhtvCYzkVwJaI_cag2Lrv9Q3h7gt7rF87XmmPLcmSaPeDQ"

// A client manifest's signature covers its exact bytes under the core's key, and nothing else
// verifies (D308 §6).
func TestVerifyClientManifest_CoversTheManifestsExactBytes(t *testing.T) {
	t.Parallel()
	signature, err := base64.RawURLEncoding.DecodeString(clientManifestVector)
	if err != nil {
		t.Fatal(err)
	}
	manifest := []byte(`{"files":[]}`)
	if !VerifyClientManifest(keyOf(t, vectorKey()), manifest, signature) {
		t.Fatal("the vector's signature does not verify")
	}
	if VerifyClientManifest(keyOf(t, vectorKey()), []byte(`{"files":[] }`), signature) {
		t.Error("a manifest of other bytes verifies")
	}
	other, _, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	if VerifyClientManifest(keyOf(t, other), manifest, signature) ||
		VerifyClientManifest(Key{}, manifest, signature) {
		t.Error("the signature verifies under another key, or none")
	}
	// A signature for another purpose over the same bytes is no manifest's.
	if VerifyClientManifest(keyOf(t, vectorKey()), manifest, ed25519.Sign(vectorPrivate(), manifest)) {
		t.Error("a signature over the bare manifest, with no purpose, verifies")
	}
}

// handOffOfferKeyVector is HandOffOfferKey of "a hand-off code", which the web client's tests hold
// too, so the client origin proves its offers under the key the core derives.
const handOffOfferKeyVector = "4kr2Om59JFSPErbW1mQ4dnJuRTQiDyeFHb7U_kPBfxI"

// A hand-off's offer key is the vector, and never the key a session of the same text would have.
func TestHandOffOfferKey_IsTheVectorAndNoSessionsKey(t *testing.T) {
	t.Parallel()
	key := HandOffOfferKey("a hand-off code")
	if got := base64.RawURLEncoding.EncodeToString(key); got != handOffOfferKeyVector {
		t.Errorf("HandOffOfferKey = %s; want %s", got, handOffOfferKeyVector)
	}
	if string(key) == string(SessionOfferKey("a hand-off code")) {
		t.Error("a hand-off's key is the key of a session whose token is the code")
	}
}

// guestGrantOfferKeyVector is GuestGrantOfferKey of "a guest grant", which the SDK's tests hold too,
// so a Google Cast device proves its first offer under the key the core derives.
const guestGrantOfferKeyVector = "Sp_nzXoDtDoRH33p4TcO25G-fMNNjngNGfcDbvoIVzY"

// A guest grant's offer key is the vector, and neither a session's key nor a hand-off's of the same
// text.
func TestGuestGrantOfferKey_IsTheVectorAndNoSessionsNorHandOffsKey(t *testing.T) {
	t.Parallel()
	key := GuestGrantOfferKey("a guest grant")
	if got := base64.RawURLEncoding.EncodeToString(key); got != guestGrantOfferKeyVector {
		t.Errorf("GuestGrantOfferKey = %s; want %s", got, guestGrantOfferKeyVector)
	}
	if string(key) == string(SessionOfferKey("a guest grant")) ||
		string(key) == string(HandOffOfferKey("a guest grant")) {
		t.Error("a guest grant's key is the key of a session or a hand-off of the same text")
	}
}
