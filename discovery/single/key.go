// SPDX-License-Identifier: AGPL-3.0-or-later

package single

import (
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/safe32code"
)

// The key a household's own discovery claims its core by, which `orpheum discovery key` makes and the
// core's admin types on its Remote access page (the household discovery plan's §5): the paid
// service's shape, 16 safe32 characters of 80 bits, lasting an hour, with ten tries of a wrong key
// before it is spent.
const (
	keyChars = 16
	keyBytes = 10
	keyLasts = time.Hour
	keyTries = 10
)

// The refusals of a claim by key, worded as the paid service words them.
const (
	wrongKey   = "that key was not accepted: check it, or make a new one with `orpheum discovery key`"
	notWaiting = "the core is not waiting to be claimed"
)

// EnrolKey is the live key, kept as its SHA-256 verifier only, never the key itself (D194).
type EnrolKey struct {
	Verifier []byte `json:"verifier"`
	// ExpiresAtMs is when the key stops claiming, Unix ms.
	ExpiresAtMs int64 `json:"expiresAtMs"`
	// WrongTries is the wrong keys tried while it lives; at keyTries it is spent.
	WrongTries int `json:"wrongTries,omitempty"`
}

// MakeKey makes a new key, which replaces the one before, keeps its verifier in store, and returns it
// to be shown this once.
func MakeKey(store Store, now time.Time, random io.Reader) (string, error) {
	raw := make([]byte, keyBytes)
	if _, err := io.ReadFull(random, raw); err != nil {
		return "", fmt.Errorf("make a key: %w", err)
	}
	key, err := safe32code.WriteBytes(raw, keyChars)
	if err != nil {
		return "", fmt.Errorf("write a key: %w", err)
	}
	kept := &EnrolKey{Verifier: keyVerifier(key), ExpiresAtMs: now.Add(keyLasts).UnixMilli()}
	err = store.Update(func(record *Record) error {
		record.Key = kept
		return nil
	})
	if err != nil {
		return "", err
	}
	return key, nil
}

// keyVerifier is a key's verifier: a key of 80 random bits needs no slow hash.
func keyVerifier(key string) []byte {
	sum := sha256.Sum256([]byte(key))
	return sum[:]
}

// errNoLiveKey is a claim while no key lives: none made, expired, or spent.
var errNoLiveKey = errors.New(wrongKey)

// claimByKey claims the pending core by the live key its admin typed. The claim spends the key; a
// wrong one counts a try against it, and a wrong, expired or spent one is refused as the paid service
// refuses it.
func (discovery *Discovery) claimByKey(writer http.ResponseWriter, request *http.Request) {
	var claiming discoveryproto.ClaimRequest
	if !read(writer, request, &claiming) {
		return
	}
	typed, readErr := safe32code.Read(claiming.Key, keyChars)
	now := discovery.parts.Now()
	isWrong := false
	err := discovery.parts.Store.Update(func(record *Record) error {
		held, live := record.Core, record.Key
		switch {
		case held == nil || held.State != discoveryproto.StatePending:
			return ErrNotPending
		case live == nil || !now.Before(time.UnixMilli(live.ExpiresAtMs)):
			return errNoLiveKey
		case readErr != nil || subtle.ConstantTimeCompare(live.Verifier, keyVerifier(typed)) != 1:
			live.WrongTries++
			if live.WrongTries >= keyTries {
				record.Key = nil
			}
			isWrong = true
			return nil
		}
		held.State, held.ClaimCode, held.ClaimExpiresAtMs = discoveryproto.StateClaimed, "", 0
		record.Key = nil
		return nil
	})
	switch {
	case errors.Is(err, ErrNotPending):
		refuse(writer, http.StatusConflict, discoveryproto.RefusalNotClaimed, notWaiting)
	case isWrong || errors.Is(err, errNoLiveKey):
		refuse(writer, http.StatusForbidden, discoveryproto.RefusalWrongKey, wrongKey)
	case err != nil:
		discovery.fail(writer, request, err)
	default:
		discovery.parts.Logger.InfoContext(request.Context(), "discovery: the core was claimed by its key",
			eventKey, "discoveryCoreClaimedByKey")
		answer(writer, discoveryproto.ClaimResponse{})
	}
}
