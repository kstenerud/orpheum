// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"encoding/binary"
	"errors"
	"fmt"
	"io"

	"golang.org/x/crypto/chacha20poly1305"
)

// A bound value is one sealed for a single row of another table rather than kept in the secret
// table: a person's own link, kept so their page can show it again (discovery-core.md K7; D224 §9's
// "a feature that needs one brings it back"). It is sealed under secret.key as every secret is, and
// bound to its row by the identity its owner names, so it opens nowhere else.

// boundKeyIDSize is the bytes of the key's id at the head of a bound value.
const boundKeyIDSize = 8

// ErrBoundUnopened is a bound value that does not open: sealed under another key, as after a
// restore without secret.key, or not the row's.
var ErrBoundUnopened = errors.New("the sealed value does not open under this key for this row")

// SealBound seals text for the row whose identity is given: the key's id, a nonce and the
// ciphertext, in one value its row keeps.
func (secrets *Store) SealBound(identity, text string) ([]byte, error) {
	return secrets.key.sealBound(secrets.random, identity, []byte(text))
}

// OpenBound opens a value SealBound sealed for the same identity; ErrBoundUnopened otherwise.
func (secrets *Store) OpenBound(identity string, sealed []byte) (string, error) {
	plain, err := secrets.key.openBound(identity, sealed)
	return string(plain), err
}

// sealBound seals plain under the key for the row whose identity is given, as SealBound does.
func (key Key) sealBound(random io.Reader, identity string, plain []byte) ([]byte, error) {
	nonce, sealed, err := key.seal(random, plain, boundAssociatedData(identity))
	if err != nil {
		return nil, fmt.Errorf("seal a bound value: %w", err)
	}
	head := binary.BigEndian.AppendUint64(nil, uint64(key.ID())) //nolint:gosec // the id's bits, kept whole
	return append(append(head, nonce...), sealed...), nil
}

// openBound opens a value sealBound sealed under the key for the same identity; ErrBoundUnopened
// otherwise.
func (key Key) openBound(identity string, sealed []byte) ([]byte, error) {
	if !key.sealedBound(sealed) {
		return nil, ErrBoundUnopened
	}
	head := boundKeyIDSize + chacha20poly1305.NonceSizeX
	plain, err := key.open(sealed[boundKeyIDSize:head], sealed[head:], boundAssociatedData(identity))
	if err != nil {
		return nil, ErrBoundUnopened
	}
	return plain, nil
}

// sealedBound is whether a bound value names the key as the one it was sealed under.
func (key Key) sealedBound(sealed []byte) bool {
	return len(sealed) >= boundKeyIDSize+chacha20poly1305.NonceSizeX &&
		int64(binary.BigEndian.Uint64(sealed)) == key.ID() //nolint:gosec // the id's bits, kept whole
}

// boundAssociatedData is a bound value's associated data: its row's identity, in a namespace of its
// own, so neither a server secret's ciphertext nor another row's opens as it.
func boundAssociatedData(identity string) []byte {
	return []byte("bound\x00" + identity)
}

// SealBoundValue is SealBound for a Value, so a caller holding a secret it must keep, a person's own
// token from a provider (D610 §2), never holds it as plain text: the audit of Trakt's plan found
// OpenBound's string guarded by neither the lint nor the canary (plans/trakt.md, finding 10).
func (secrets *Store) SealBoundValue(identity string, value Value) ([]byte, error) {
	return secrets.SealBound(identity, value.Reveal())
}

// OpenBoundValue is OpenBound answering a Value, which never prints; ErrBoundUnopened as OpenBound.
func (secrets *Store) OpenBoundValue(identity string, sealed []byte) (Value, error) {
	text, err := secrets.OpenBound(identity, sealed)
	if err != nil {
		return Value{}, err
	}
	return NewValue(text), nil
}
