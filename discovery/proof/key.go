// SPDX-License-Identifier: AGPL-3.0-or-later

package proof

import (
	"bytes"
	"crypto/ed25519"
	"encoding/binary"
	"errors"
	"fmt"
)

// The bounds of a core's key and its signatures, whatever the algorithm; each admitted algorithm then
// checks its own exact lengths (D617 §1).
const (
	// MaxKeyEncodingBytes is the longest encoding of a key taken. The OpenAPI's publicKey takes its
	// base64, 5,464 characters.
	MaxKeyEncodingBytes = 4096
	maxSignatureBytes   = 8192
	maxWordChars        = 32
	// A typed encoding's length prefix, lengthBytes, is 4 bytes, big-endian, as SSH writes a
	// string (RFC 4251 §5).
	lengthBytes = 4
)

// Ed25519 is the algorithm of a key whose encoding is its 32 bytes, bare: the only one admitted now,
// and the only one with no typed form (D617 §1, §9).
const Ed25519 = "ed25519"

// ErrNotAKey is an encoding that is no core's key: of a length or a form no algorithm takes.
var ErrNotAKey = errors.New("not a core's key")

// ErrUnknownKeyAlgorithm is a key of an algorithm this build does not know; the error names it, so a
// person is told to update rather than that the key is bad (D617 §3).
var ErrUnknownKeyAlgorithm = errors.New("the server's key is of an algorithm this version does not know")

// algorithm is one the registry admits: its word, its key's and its signature's exact lengths, and
// its check.
type algorithm struct {
	word                     string
	keyBytes, signatureBytes int
	verify                   func(public, message, signature []byte) bool
}

// ed25519Algorithm is Ed25519, whose key is sent bare.
func ed25519Algorithm() *algorithm {
	return &algorithm{
		word: Ed25519, keyBytes: ed25519.PublicKeySize, signatureBytes: ed25519.SignatureSize,
		verify: func(public, message, signature []byte) bool {
			return ed25519.Verify(ed25519.PublicKey(public), message, signature)
		},
	}
}

// typedAlgorithms are the words a typed key may name: a closed set, grown only by a decision, as the
// signature purposes are. None is admitted now; mldsa65 and ed25519-mldsa65 are reserved (D617 §2, §9).
func typedAlgorithms() map[string]*algorithm { return map[string]*algorithm{} }

// Key is a core's public identity key, as its encoding: an Ed25519 key's 32 bytes, bare, or any other
// algorithm's word and key, typed (D617 §1). It is made only by ParseKey, so every key a check takes
// has one encoding, an algorithm the registry admits, and the lengths that algorithm takes. The zero
// Key is no key: it verifies nothing.
type Key struct {
	algorithm *algorithm
	// encoding is the key as sent and kept; public, the algorithm's own key bytes within it.
	encoding, public []byte
}

// ParseKey reads a core's key from its encoding: 32 bytes are Ed25519, whatever they are; any other
// length is two SSH strings, the algorithm's word and its key, with nothing after them, of a word the
// registry admits. A typed key naming ed25519 is refused, so no key has two encodings, and a word
// this build does not know is refused by name (ErrUnknownKeyAlgorithm).
func ParseKey(encoding []byte) (Key, error) {
	return parseKey(encoding, typedAlgorithms())
}

// parseKey is ParseKey under the typed words of typed.
func parseKey(encoding []byte, typed map[string]*algorithm) (Key, error) {
	if len(encoding) == ed25519.PublicKeySize {
		kept := bytes.Clone(encoding)
		return Key{algorithm: ed25519Algorithm(), encoding: kept, public: kept}, nil
	}
	if len(encoding) > MaxKeyEncodingBytes {
		return Key{}, fmt.Errorf("%w: its encoding is %d bytes, more than %d", ErrNotAKey, len(encoding),
			MaxKeyEncodingBytes)
	}
	word, rest, isRead := readString(encoding)
	if !isRead {
		return Key{}, fmt.Errorf("%w: %d bytes, neither Ed25519's 32 nor a typed key", ErrNotAKey, len(encoding))
	}
	public, rest, isRead := readString(rest)
	if !isRead || len(rest) != 0 {
		return Key{}, fmt.Errorf("%w: a typed key whose key is cut short or followed by more", ErrNotAKey)
	}
	if !isWord(word) {
		return Key{}, fmt.Errorf("%w: a typed key whose algorithm is not a word", ErrNotAKey)
	}
	if string(word) == Ed25519 {
		return Key{}, fmt.Errorf("%w: an Ed25519 key is its 32 bytes, never typed", ErrNotAKey)
	}
	admitted, isAdmitted := typed[string(word)]
	if !isAdmitted {
		return Key{}, fmt.Errorf("%w (%s); update it", ErrUnknownKeyAlgorithm, word)
	}
	if len(public) != admitted.keyBytes {
		return Key{}, fmt.Errorf("%w: a %s key of %d bytes, not %d", ErrNotAKey, word, len(public),
			admitted.keyBytes)
	}
	kept := bytes.Clone(encoding)
	return Key{algorithm: admitted, encoding: kept, public: kept[len(kept)-len(public):]}, nil
}

// readString is the SSH string at the head of data, its bytes and what follows it, and whether there
// was one.
func readString(data []byte) (value, rest []byte, isRead bool) {
	if len(data) < lengthBytes {
		return nil, nil, false
	}
	length := binary.BigEndian.Uint32(data)
	data = data[lengthBytes:]
	if uint64(length) > uint64(len(data)) {
		return nil, nil, false
	}
	return data[:length], data[length:], true
}

// isWord is whether word is an algorithm's word: 1 to 32 characters of a-z, 0-9 and "-".
func isWord(word []byte) bool {
	if len(word) == 0 || len(word) > maxWordChars {
		return false
	}
	for _, each := range word {
		if (each < 'a' || each > 'z') && (each < '0' || each > '9') && each != '-' {
			return false
		}
	}
	return true
}

// Encoding is the key as it is sent and kept: what publicKey carries on the wire, what a discovery's
// record holds, and what the fingerprint hashes.
func (key Key) Encoding() []byte { return bytes.Clone(key.encoding) }

// Algorithm is the key's algorithm's word, Ed25519 for a bare key; "" for the zero Key.
func (key Key) Algorithm() string {
	if key.algorithm == nil {
		return ""
	}
	return key.algorithm.word
}

// Equal is whether key and other are one key: the same encoding.
func (key Key) Equal(other Key) bool { return bytes.Equal(key.encoding, other.encoding) }

// IsZero is whether key is the zero Key, no key.
func (key Key) IsZero() bool { return key.algorithm == nil }

// verifies is whether signature is key's over message: of its algorithm's exact length, and holding.
// The zero Key verifies nothing.
func (key Key) verifies(message, signature []byte) bool {
	if key.algorithm == nil || len(signature) > maxSignatureBytes ||
		len(signature) != key.algorithm.signatureBytes {
		return false
	}
	return key.algorithm.verify(key.public, message, signature)
}
