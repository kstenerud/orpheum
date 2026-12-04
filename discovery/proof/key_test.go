// SPDX-License-Identifier: AGPL-3.0-or-later

package proof

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"
)

// keyVectors are testdata/key-encoding.json, the vectors the SDK's parser reads too.
type keyVectors struct {
	TestAlgorithm struct {
		Word     string `json:"word"`
		KeyBytes int    `json:"keyBytes"`
	} `json:"testAlgorithm"`
	Keys []struct {
		Name        string `json:"name"`
		Encoding    string `json:"encoding"`
		Algorithm   string `json:"algorithm"`
		Fingerprint string `json:"fingerprint"`
		Refused     string `json:"refused"`
		Word        string `json:"word"`
	} `json:"keys"`
}

func readKeyVectors(t *testing.T) keyVectors {
	t.Helper()
	data, err := os.ReadFile("testdata/key-encoding.json")
	if err != nil {
		t.Fatal(err)
	}
	var vectors keyVectors
	if err := json.Unmarshal(data, &vectors); err != nil {
		t.Fatal(err)
	}
	return vectors
}

// testRegistry admits the vectors' test algorithm alone, which verifies nothing: no build admits it.
func testRegistry(vectors keyVectors) map[string]*algorithm {
	return map[string]*algorithm{vectors.TestAlgorithm.Word: {
		word: vectors.TestAlgorithm.Word, keyBytes: vectors.TestAlgorithm.KeyBytes, signatureBytes: 1,
		verify: func(_, _, _ []byte) bool { return false },
	}}
}

// keyOf is public as ParseKey reads it, for a test that has an Ed25519 key's bytes.
func keyOf(t *testing.T, public []byte) Key {
	t.Helper()
	parsed, err := ParseKey(public)
	if err != nil {
		t.Fatal(err)
	}
	return parsed
}

// typed is word and key as two SSH strings, a typed key's encoding.
func typed(word string, key []byte) []byte {
	encoding := binary.BigEndian.AppendUint32(nil, uint32(len(word))) //nolint:gosec // G115: a test's short word
	encoding = append(encoding, word...)
	encoding = binary.BigEndian.AppendUint32(encoding, uint32(len(key))) //nolint:gosec // G115: a test's short key
	return append(encoding, key...)
}

func decodeVector(t *testing.T, text string) []byte {
	t.Helper()
	decoded, err := base64.RawURLEncoding.DecodeString(text)
	if err != nil {
		t.Fatal(err)
	}
	return decoded
}

// Exactly 32 bytes are an Ed25519 key, whatever they are, even bytes that would parse as typed: no
// key is read two ways (D617 §1).
func TestParseKey_ThirtyTwoBytesAreEd25519(t *testing.T) {
	t.Parallel()
	looksTyped := typed("ab", make([]byte, 32-4-2-4))
	for name, encoding := range map[string][]byte{
		"zero bytes": make([]byte, 32), "the vector key": vectorKey(), "bytes that parse as typed": looksTyped,
	} {
		parsed, err := parseKey(encoding, map[string]*algorithm{"ab": {word: "ab", keyBytes: 22}})
		if err != nil || parsed.Algorithm() != Ed25519 || string(parsed.Encoding()) != string(encoding) {
			t.Errorf("%s: ParseKey = %q, %v; want an Ed25519 key, its encoding the bytes", name,
				parsed.Algorithm(), err)
		}
	}
	for _, length := range []int{0, 31, 33, 64} {
		if _, err := ParseKey(make([]byte, length)); !errors.Is(err, ErrNotAKey) {
			t.Errorf("%d zero bytes: %v; want not a key", length, err)
		}
	}
}

// A typed key naming ed25519 is refused: an Ed25519 key has one encoding, its 32 bytes (D617 §1).
func TestParseKey_ATypedEd25519KeyIsRefused(t *testing.T) {
	t.Parallel()
	_, err := parseKey(typed(Ed25519, vectorKey()), map[string]*algorithm{Ed25519: ed25519Algorithm()})
	if !errors.Is(err, ErrNotAKey) {
		t.Errorf("a typed ed25519 key: %v; want not a key, even were ed25519 a typed word", err)
	}
}

// A well-formed key of a word this build does not know is refused by name, so a person is told to
// update rather than that the key is bad (D617 §3); a malformed word is no key at all.
func TestParseKey_AnUnknownWordIsRefusedByName(t *testing.T) {
	t.Parallel()
	_, err := ParseKey(typed("mldsa65", make([]byte, 1952)))
	if !errors.Is(err, ErrUnknownKeyAlgorithm) || !strings.Contains(err.Error(), "(mldsa65)") {
		t.Errorf("a key of mldsa65, reserved but not admitted: %v; want the unknown algorithm, named", err)
	}
	for name, word := range map[string]string{
		"empty": "", "upper case": "MLDSA65", "a dot": "ml.dsa", "33 characters": strings.Repeat("a", 33),
	} {
		if _, err := ParseKey(typed(word, make([]byte, 40))); !errors.Is(err, ErrNotAKey) {
			t.Errorf("a word %s: %v; want not a key", name, err)
		}
	}
	if _, err := ParseKey(typed("a", make([]byte, MaxKeyEncodingBytes))); !errors.Is(err, ErrNotAKey) {
		t.Errorf("an encoding over %d bytes: %v; want not a key", MaxKeyEncodingBytes, err)
	}
}

// A typed key is its two strings and nothing more: a byte after them, or a string cut short, is no
// key, and an admitted word's key must be its algorithm's length (D617 §1).
func TestParseKey_ATrailingByteIsRefused(t *testing.T) {
	t.Parallel()
	vectors := readKeyVectors(t)
	registry := testRegistry(vectors)
	key := make([]byte, vectors.TestAlgorithm.KeyBytes)
	whole := typed(vectors.TestAlgorithm.Word, key)
	if _, err := parseKey(whole, registry); err != nil {
		t.Fatalf("the whole typed key: %v", err)
	}
	for name, encoding := range map[string][]byte{
		"a byte after it":   append(append([]byte{}, whole...), 0),
		"its key cut short": whole[:len(whole)-1],
		"a key too long":    typed(vectors.TestAlgorithm.Word, make([]byte, vectors.TestAlgorithm.KeyBytes+1)),
	} {
		if _, err := parseKey(encoding, registry); !errors.Is(err, ErrNotAKey) {
			t.Errorf("%s: %v; want not a key", name, err)
		}
	}
}

// An Ed25519 key's fingerprint is today's, the SHA-256 of its 32 bytes, so every link and QR made
// before keys were typed still names its core (D617 §1).
func TestFingerprint_AnEd25519KeysIsTodays(t *testing.T) {
	t.Parallel()
	public := vectorKey()
	digest := sha256.Sum256(public)
	if got := Fingerprint(keyOf(t, public)); got != base64.RawURLEncoding.EncodeToString(digest[:]) ||
		got != "Vkdap1RjR0wChd9dvyvKtz2mUTWIOem3dIGy6rEHcIw" {
		t.Errorf("Fingerprint(the vector key) = %s; want the SHA-256 of its 32 bytes", got)
	}
	if got := KeyLabel(keyOf(t, public)); got != base64.RawURLEncoding.EncodeToString(public) {
		t.Errorf("KeyLabel(the vector key) = %s; want its 32 bytes in base64url", got)
	}
}

// A typed key's fingerprint is the SHA-256 of its whole encoding, word and all, 43 characters like
// an Ed25519 key's; the vectors are the ones the SDK reads (D617 §1).
func TestFingerprint_ATypedKeysIsTheHashOfItsEncoding(t *testing.T) {
	t.Parallel()
	vectors := readKeyVectors(t)
	registry := testRegistry(vectors)
	for _, vector := range vectors.Keys {
		parsed, err := parseKey(decodeVector(t, vector.Encoding), registry)
		switch vector.Refused {
		case "":
			if err != nil || parsed.Algorithm() != vector.Algorithm || Fingerprint(parsed) != vector.Fingerprint ||
				KeyLabel(parsed) != vector.Encoding {
				t.Errorf("%s: %q, %s, %v; want %s, %s", vector.Name, parsed.Algorithm(), Fingerprint(parsed), err,
					vector.Algorithm, vector.Fingerprint)
			}
		case "not-a-key":
			if !errors.Is(err, ErrNotAKey) {
				t.Errorf("%s: %v; want not a key", vector.Name, err)
			}
		case "unknown-algorithm":
			if !errors.Is(err, ErrUnknownKeyAlgorithm) || !strings.Contains(err.Error(), "("+vector.Word+")") {
				t.Errorf("%s: %v; want the unknown algorithm %s, named", vector.Name, err, vector.Word)
			}
		default:
			t.Errorf("%s: refused %q is no outcome the vectors name", vector.Name, vector.Refused)
		}
	}
	if len(Fingerprint(keyOf(t, ed25519.PublicKey(make([]byte, 32))))) != 43 {
		t.Error("a fingerprint is not 43 characters")
	}
}
