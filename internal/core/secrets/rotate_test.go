// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets_test

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

const (
	canaryValue  = "CANARY-7f3a9c-secret-value"
	canaryLink   = "CANARY-7f3a9c-a-link"
	linkIdentity = "grant 0101010101010101010101010101010101010101010101010101010101010101"
)

var errStopped = errors.New("the rotation was stopped here")

// stoppingFiles is a persistent directory in memory whose writes and removals all fail from the
// stopAt'th on, as when the process is stopped there: a failed write leaves the file as it was, as
// the whole-file writer does.
type stoppingFiles struct {
	files   map[string][]byte
	changes int
	stopAt  int
}

func (files *stoppingFiles) ReadPersistentFile(name string) ([]byte, error) {
	contents, isFound := files.files[name]
	if !isFound {
		return nil, fmt.Errorf("%s: %w", name, instancedir.ErrNotFound)
	}
	return contents, nil
}

func (files *stoppingFiles) change() error {
	files.changes++
	if files.stopAt > 0 && files.changes >= files.stopAt {
		return errStopped
	}
	return nil
}

func (files *stoppingFiles) WritePersistentFile(name string, contents []byte) error {
	if err := files.change(); err != nil {
		return err
	}
	files.files[name] = append([]byte(nil), contents...)
	return nil
}

func (files *stoppingFiles) RemovePersistentFile(name string) error {
	if err := files.change(); err != nil {
		return err
	}
	delete(files.files, name)
	return nil
}

// failingTable is a bound table whose writes fail, so that the rotation's transaction rolls back.
type failingTable struct{ auth.SealedLinks }

func (failingTable) KeepBound(context.Context, *sqlcgen.Queries, map[string][]byte) error {
	return errStopped
}

type rotationFixture struct {
	database *store.Database
	settings *settings.Service
	files    *stoppingFiles
	old      secrets.Key
}

// newRotationFixture is an instance with a secret.key, a secret sealed under it in the secret table
// and a link sealed bound under it in a grant.
func newRotationFixture(t *testing.T) rotationFixture {
	t.Helper()
	database := storetest.OpenMigrated(t)
	key, err := secrets.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	fixture := rotationFixture{database: database, settings: settingstest.Seeded(t, database), old: key}
	sealer := fixture.sealer(key)
	if err = sealer.Set(t.Context(), secrets.TMDBAPIKey, secrets.NewValue(canaryValue), nil); err != nil {
		t.Fatal(err)
	}
	sealed, err := sealer.SealBound(linkIdentity, canaryLink)
	if err != nil {
		t.Fatal(err)
	}
	hash := make([]byte, 32)
	for index := range hash {
		hash[index] = 1
	}
	err = database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return queries.InsertGrant(t.Context(), sqlcgen.InsertGrantParams{
			SecretSha256: hash, Kind: "link", Scope: "own", IssuedAtMs: 1, LinkSealed: sealed,
		})
	})
	if err != nil {
		t.Fatal(err)
	}
	fixture.files = &stoppingFiles{files: map[string][]byte{secrets.KeyFileName: key.EncodeKeyFile()}}
	return fixture
}

func (fixture rotationFixture) sealer(key secrets.Key) *secrets.Store {
	now := clocktest.NewFake(time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC))
	return secrets.NewStore(fixture.database, key, now, rand.Reader, fixture.settings)
}

func (fixture rotationFixture) keyFile(tables ...secrets.BoundTable) secrets.KeyFile {
	if len(tables) == 0 {
		tables = []secrets.BoundTable{auth.SealedLinks{}}
	}
	return secrets.KeyFile{Files: fixture.files, Database: fixture.database, Tables: tables}
}

// loadsAndOpensEvery has the instance load its key as the server's start does and checks that every
// value opens under it and no file of the rotation is left; it returns the key.
func (fixture rotationFixture) loadsAndOpensEvery(t *testing.T) secrets.Key {
	t.Helper()
	fixture.files.stopAt = 0
	key, isFound, err := fixture.keyFile().Load(t.Context())
	if err != nil || !isFound {
		t.Fatalf("Load = %v, found %v; want the key", err, isFound)
	}
	sealer := fixture.sealer(key)
	if value, openErr := sealer.Open(t.Context(), secrets.TMDBAPIKey); openErr != nil || value.Reveal() != canaryValue {
		t.Errorf("the secret does not open under the loaded key: %v", err)
	}
	values, err := auth.SealedLinks{}.BoundValues(t.Context(), fixture.database.Read())
	if err != nil {
		t.Fatal(err)
	}
	if link, err := sealer.OpenBound(linkIdentity, values[linkIdentity]); err != nil || link != canaryLink {
		t.Errorf("the link does not open under the loaded key: %v", err)
	}
	for _, name := range []string{secrets.PendingKeyFileName, secrets.PreviousKeyFileName} {
		if _, isLeft := fixture.files.files[name]; isLeft {
			t.Errorf("%s is left after the key was loaded", name)
		}
	}
	return key
}

// A rotation stopped at any write of a file leaves an instance that starts and opens every value,
// all under the old key when it stopped before its transaction committed and all under the new one
// after.
func TestRotation_StoppedAnywhereLeavesEveryValueOpenUnderOneKey(t *testing.T) {
	t.Parallel()
	// The writes, in order: settling's removal of a previous key, the pending key, the previous key,
	// secret.key, and the removals of the pending and previous keys. The transaction commits
	// between the second and third.
	const writes, committedFrom = 6, 3
	for stopAt := 1; stopAt <= writes+1; stopAt++ {
		t.Run(fmt.Sprintf("stopped at write %d", stopAt), func(t *testing.T) {
			t.Parallel()
			fixture := newRotationFixture(t)
			fixture.files.stopAt = stopAt
			_, err := fixture.keyFile().Rotate(t.Context(), rand.Reader)
			if isStopped := stopAt <= writes; isStopped != errors.Is(err, errStopped) {
				t.Fatalf("Rotate = %v; want it stopped: %v", err, isStopped)
			}
			key := fixture.loadsAndOpensEvery(t)
			if isNew := key.ID() != fixture.old.ID(); isNew != (stopAt >= committedFrom) {
				t.Errorf("after a stop at write %d the key is new: %v; want %v", stopAt, isNew, stopAt >= committedFrom)
			}
		})
	}
}

// A rotation whose transaction fails changes nothing: secret.key is the old one and opens every
// value, and the new key is gone.
func TestRotation_AFailedTransactionKeepsTheOldKey(t *testing.T) {
	t.Parallel()
	fixture := newRotationFixture(t)
	_, err := fixture.keyFile(auth.SealedLinks{}, failingTable{}).Rotate(t.Context(), rand.Reader)
	if !errors.Is(err, errStopped) {
		t.Fatalf("Rotate = %v; want the table's failure", err)
	}
	if key := fixture.loadsAndOpensEvery(t); key.ID() != fixture.old.ID() {
		t.Error("after a failed transaction secret.key is another key; want the old one")
	}
}

// A rotation makes a new secret.key that opens every value the old one did, and leaves no other
// key beside it; a value the old key did not open is left as it was, counted.
func TestRotation_ResealsEveryValueUnderANewKey(t *testing.T) {
	t.Parallel()
	fixture := newRotationFixture(t)
	other, err := secrets.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	err = fixture.sealer(other).Set(t.Context(), secrets.DNSProviderToken, secrets.NewValue("another"), nil)
	if err != nil {
		t.Fatal(err)
	}
	rotated, err := fixture.keyFile().Rotate(t.Context(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	key := fixture.loadsAndOpensEvery(t)
	want := secrets.Rotated{OldKeyID: fixture.old.ID(), NewKeyID: key.ID(), Resealed: 2, Unopened: 1}
	if rotated != want || key.ID() == fixture.old.ID() {
		t.Errorf("Rotate = %+v, key %d; want %+v under a new key", rotated, key.ID(), want)
	}
	needing, err := fixture.sealer(key).NeedingReentry(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(needing) != 1 || needing[0].Name != secrets.DNSProviderToken {
		t.Errorf("after the rotation %v need re-entering; want the one the old key did not open", needing)
	}
	if len(fixture.files.files) != 1 {
		t.Errorf("the rotation left the files %v; want secret.key alone", namesOf(fixture.files.files))
	}
}

// A rotation refuses while a user's secret, which no release yet writes, is sealed under the key: it
// would be left under a key gone. Nothing changes: secret.key is the old one and opens every value.
func TestRotation_RefusesWhileAUsersSecretIsSealedUnderTheKey(t *testing.T) {
	t.Parallel()
	fixture := newRotationFixture(t)
	userID := storetest.InsertUser(t, fixture.database, "alice", "admin")
	err := fixture.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return queries.UpsertSealedSecret(t.Context(), sqlcgen.UpsertSealedSecretParams{
			Scope: "user", UserID: &userID, Name: "a_later_releases_secret", KeyID: fixture.old.ID(),
			Nonce: make([]byte, 24), Ciphertext: []byte("sealed by a later release"), SetAtMs: 1,
		})
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = fixture.keyFile().Rotate(t.Context(), rand.Reader); !errors.Is(err, secrets.ErrUserSecret) {
		t.Fatalf("Rotate = %v; want ErrUserSecret", err)
	}
	if key := fixture.loadsAndOpensEvery(t); key.ID() != fixture.old.ID() {
		t.Error("after a refused rotation secret.key is another key; want the old one")
	}
}

func namesOf(files map[string][]byte) []string {
	names := make([]string, 0, len(files))
	for name := range files {
		names = append(names, name)
	}
	return names
}

// A rotation of an instance that has no secret.key yet refuses, and writes none.
func TestRotation_RefusesWithoutAKey(t *testing.T) {
	t.Parallel()
	fixture := newRotationFixture(t)
	delete(fixture.files.files, secrets.KeyFileName)
	if _, err := fixture.keyFile().Rotate(t.Context(), rand.Reader); !errors.Is(err, secrets.ErrNoKey) {
		t.Errorf("Rotate without a key = %v; want ErrNoKey", err)
	}
	if len(fixture.files.files) != 0 {
		t.Errorf("the refused rotation wrote %v", namesOf(fixture.files.files))
	}
}
