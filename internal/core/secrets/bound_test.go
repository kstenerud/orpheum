// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"crypto/rand"
	"errors"
	"strings"
	"testing"
)

// A Value sealed bound opens as a Value for its own row and prints as redacted, so a provider's
// token is never plain text outside this package and the provider's client (plans/trakt.md, finding 10).
func TestStore_ABoundValueOpensAsAValueThatNeverPrints(t *testing.T) {
	t.Parallel()
	key, err := GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	sealer := &Store{key: key, random: rand.Reader}
	sealed, err := sealer.SealBoundValue("trakt_link:1:access", NewValue("a token"))
	if err != nil {
		t.Fatal(err)
	}
	opened, err := sealer.OpenBoundValue("trakt_link:1:access", sealed)
	if err != nil || opened.Reveal() != "a token" {
		t.Errorf("OpenBoundValue for its own row = %v; want the token", err)
	}
	if printed := opened.String(); strings.Contains(printed, "a token") {
		t.Errorf("the opened value prints as %q; want it redacted", printed)
	}
	if _, err := sealer.OpenBoundValue("trakt_link:2:access", sealed); !errors.Is(err, ErrBoundUnopened) {
		t.Errorf("OpenBoundValue for another row = %v; want ErrBoundUnopened", err)
	}
}

// A bound value opens for its own row under its own key, and nowhere else.
func TestStore_ABoundValueOpensOnlyForItsRowUnderItsKey(t *testing.T) {
	t.Parallel()
	key, err := GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	other, err := GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	sealer := &Store{key: key, random: rand.Reader}
	sealed, err := sealer.SealBound("grant 1", "a links secret")
	if err != nil {
		t.Fatal(err)
	}
	if opened, openErr := sealer.OpenBound("grant 1", sealed); openErr != nil || opened != "a links secret" {
		t.Errorf("OpenBound for its own row = %q, %v; want the secret", opened, openErr)
	}
	for name, open := range map[string]func() (string, error){
		"another row":  func() (string, error) { return sealer.OpenBound("grant 2", sealed) },
		"another key":  func() (string, error) { return (&Store{key: other}).OpenBound("grant 1", sealed) },
		"cut short":    func() (string, error) { return sealer.OpenBound("grant 1", sealed[:10]) },
		"altered byte": func() (string, error) { return sealer.OpenBound("grant 1", flipLast(sealed)) },
	} {
		if opened, openErr := open(); !errors.Is(openErr, ErrBoundUnopened) || opened != "" {
			t.Errorf("OpenBound under %s = %q, %v; want ErrBoundUnopened", name, opened, openErr)
		}
	}
}

func flipLast(sealed []byte) []byte {
	altered := append([]byte{}, sealed...)
	altered[len(altered)-1] ^= 1
	return altered
}
