// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"crypto/rand"
	"fmt"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// keyFiles is a persistent directory in memory.
type keyFiles map[string][]byte

func (files keyFiles) ReadPersistentFile(name string) ([]byte, error) {
	contents, isFound := files[name]
	if !isFound {
		return nil, fmt.Errorf("%s: %w", name, instancedir.ErrNotFound)
	}
	return contents, nil
}

func (files keyFiles) WritePersistentFile(name string, contents []byte) error {
	files[name] = contents
	return nil
}

func (files keyFiles) RemovePersistentFile(name string) error {
	delete(files, name)
	return nil
}

// A rotation of secret.key re-seals both of a link's tokens, each for its own row, so the link
// works on under the new key.
func TestSealedTokens_ARotationResealsBothTokensOfALink(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	storetest.ExecRaw(t, database.Path(), `INSERT INTO user (id, name, role_id, created_at_ms) VALUES (1, 'owner',
		1, 1)`)
	key, err := secrets.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	now := clocktest.NewFake(time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC))
	sealer := secrets.NewStore(database, key, now, rand.Reader, nil)
	tokens := map[string]string{"access": fakeAccessToken, "refresh": fakeRefreshToken}
	sealed := map[string][]byte{}
	for which, token := range tokens {
		if sealed[which], err = sealer.SealBoundValue(identity(person, which), secrets.NewValue(token)); err != nil {
			t.Fatal(err)
		}
	}
	err = database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return queries.SetTraktLink(t.Context(), sqlcgen.SetTraktLinkParams{
			UserID: person, AccessToken: sealed["access"], RefreshToken: sealed["refresh"], ExpiresAtMs: 1,
			AccountName: "someone", LinkedAtMs: 1,
		})
	})
	if err != nil {
		t.Fatal(err)
	}
	files := keyFiles{secrets.KeyFileName: key.EncodeKeyFile()}
	keyFile := secrets.KeyFile{Files: files, Database: database, Tables: []secrets.BoundTable{SealedTokens{}}}
	if rotated, rotateErr := keyFile.Rotate(t.Context(), rand.Reader); rotateErr != nil || rotated.Resealed != 2 {
		t.Fatalf("Rotate = %+v, %v; want both tokens re-sealed", rotated, rotateErr)
	}
	rotatedKey, err := secrets.ParseKeyFile(files[secrets.KeyFileName])
	if err != nil {
		t.Fatal(err)
	}
	values, err := SealedTokens{}.BoundValues(t.Context(), database.Read())
	if err != nil {
		t.Fatal(err)
	}
	opener := secrets.NewStore(database, rotatedKey, now, rand.Reader, nil)
	for which, token := range tokens {
		opened, err := opener.OpenBoundValue(identity(person, which), values[identity(person, which)])
		if err != nil || opened.Reveal() != token {
			t.Errorf("the %s token does not open under the new key: %v", which, err)
		}
	}
}
