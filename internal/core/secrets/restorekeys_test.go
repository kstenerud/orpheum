// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"crypto/rand"
	"errors"
	"maps"
	"testing"
)

// A restore order's keys open under the key that sealed them and for that order alone, so an order
// written for one restore, or read by another server, installs nothing (file-picker.md §9.3).
func TestRestoreKeys_OpenOnlyUnderTheirKeyForTheirOrder(t *testing.T) {
	t.Parallel()
	ours, theirs := Key{material: [32]byte{1}}, Key{material: [32]byte{2}}
	files := map[string][]byte{KeyFileName: []byte("the key's file")}
	sealed, err := ours.SealRestoreKeys(rand.Reader, "order one", files)
	if err != nil {
		t.Fatal(err)
	}
	opened, err := ours.OpenRestoreKeys("order one", sealed)
	if err != nil || !maps.EqualFunc(opened, files, func(a, b []byte) bool { return string(a) == string(b) }) {
		t.Fatalf("the order's keys opened to %d files, %v", len(opened), err)
	}
	altered := append([]byte(nil), sealed...)
	altered[len(altered)-1] ^= 1
	bound := boundOf(t, ours)
	for name, open := range map[string]func() (map[string][]byte, error){
		"another order":  func() (map[string][]byte, error) { return ours.OpenRestoreKeys("order two", sealed) },
		"another key":    func() (map[string][]byte, error) { return theirs.OpenRestoreKeys("order one", sealed) },
		"altered":        func() (map[string][]byte, error) { return ours.OpenRestoreKeys("order one", altered) },
		"a bound value":  func() (map[string][]byte, error) { return ours.OpenRestoreKeys("order one", bound) },
		"nothing sealed": func() (map[string][]byte, error) { return ours.OpenRestoreKeys("order one", nil) },
	} {
		if _, openErr := open(); !errors.Is(openErr, ErrRestoreKeysUnopened) {
			t.Errorf("the order's keys opened for %s: %v", name, openErr)
		}
	}
}

// boundOf is a row's bound value whose identity is the order's id: it is not the order's keys.
func boundOf(t *testing.T, key Key) []byte {
	t.Helper()
	sealed, err := key.sealBound(rand.Reader, "order one", []byte(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	return sealed
}
