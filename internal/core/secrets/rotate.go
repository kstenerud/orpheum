// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// A rotation replaces secret.key with a new key and re-seals every value under it. The database and
// the key's file cannot change in one step, so the database decides: the new key is written first,
// to PendingKeyFileName beside secret.key; every value is re-sealed under it in one transaction;
// only then does secret.key become it. A rotation stopped anywhere is settled when the key is next
// loaded, by the server's start or the next rotation: when any value is sealed under the pending
// key, the transaction committed and the rotation is completed; otherwise it is abandoned and
// secret.key, never touched, still opens every value.

// PendingKeyFileName is the key a rotation makes, kept beside secret.key in its format until
// secret.key is it; mode 0600, and a backup leaves it out unless asked for the keys.
const PendingKeyFileName = "secret-pending.key"

// PreviousKeyFileName is the key a rotation replaces, kept beside secret.key while secret.key is
// being replaced and removed once it has been; a backup leaves it out unless asked for the keys.
const PreviousKeyFileName = "secret-previous.key"

// ErrUserSecret is a rotation refused because a value sealed under secret.key is a user's: no
// release writes one (serverScope), so one is from a release later than this one, whose sealing this
// one does not know; re-sealed, it would not open, and left, it would be stranded under a key gone.
var ErrUserSecret = errors.New("a secret sealed under " + KeyFileName + " is a user's, which this release " +
	"cannot re-seal: run the rotation with the release that wrote it; nothing was changed")

// ErrNoKey is a rotation asked of an instance that has no secret.key yet.
var ErrNoKey = errors.New("there is no " + KeyFileName + " to rotate; the server writes one at its first start")

// KeyFiles are where secret.key and a rotation's files are kept: instancedir.Directories.
type KeyFiles interface {
	ReadPersistentFile(name string) ([]byte, error)
	WritePersistentFile(name string, contents []byte) error
	RemovePersistentFile(name string) error
}

// BoundTable is a table that keeps bound values (SealBound), which a rotation re-seals in its own
// transaction. It names each value by the identity it is bound to.
type BoundTable interface {
	// BoundValues is every value the table keeps sealed, by its identity.
	BoundValues(ctx context.Context, queries *sqlcgen.Queries) (map[string][]byte, error)
	// KeepBound writes each value re-sealed back to its row, by its identity; a value not named in
	// resealed stays as it is.
	KeepBound(ctx context.Context, queries *sqlcgen.Queries, resealed map[string][]byte) error
}

// KeyFile is secret.key with what a rotation of it re-seals: the database's secret table and every
// table that keeps bound values.
type KeyFile struct {
	Files    KeyFiles
	Database *store.Database
	Tables   []BoundTable
}

// Rotated is what a rotation did, in counts and the keys' ids: never a value.
type Rotated struct {
	OldKeyID, NewKeyID int64
	// Resealed is the values now sealed under the new key.
	Resealed int
	// Unopened is the values the old key did not open, sealed under another key already (after a
	// restore without secret.key) or not their row's: left as they were, needing re-entering as before.
	Unopened int
}

// Load reads secret.key, after settling a rotation that was stopped part way. It finds none at the
// server's first start, which writes one.
func (keyFile KeyFile) Load(ctx context.Context) (key Key, isFound bool, err error) {
	if settleErr := keyFile.settle(ctx); settleErr != nil {
		return Key{}, false, settleErr
	}
	contents, err := keyFile.Files.ReadPersistentFile(KeyFileName)
	if errors.Is(err, instancedir.ErrNotFound) {
		return Key{}, false, nil
	}
	if err != nil {
		return Key{}, false, fmt.Errorf("read %s: %w", KeyFileName, err)
	}
	key, err = ParseKeyFile(contents)
	return key, err == nil, err
}

// Rotate makes a new key, re-seals every value the current key opens under it in one transaction,
// and makes it secret.key. It runs with the server stopped, holding the instance's lock.
func (keyFile KeyFile) Rotate(ctx context.Context, random io.Reader) (Rotated, error) {
	current, isFound, err := keyFile.Load(ctx)
	if err != nil {
		return Rotated{}, err
	}
	if !isFound {
		return Rotated{}, ErrNoKey
	}
	next, err := GenerateKey(random)
	if err != nil {
		return Rotated{}, err
	}
	if err = keyFile.Files.WritePersistentFile(PendingKeyFileName, next.EncodeKeyFile()); err != nil {
		return Rotated{}, fmt.Errorf("keep %s: %w", PendingKeyFileName, err)
	}
	rotated, err := keyFile.reseal(ctx, resealing{from: current, to: next, random: random})
	if err != nil {
		// Whether it committed is the database's to say, as at the next start.
		return Rotated{}, errors.Join(err, keyFile.settle(ctx))
	}
	if err = keyFile.complete(next); err != nil {
		return Rotated{}, fmt.Errorf("every value is sealed under the new key, which %s is not yet: "+
			"start the server or rotate again to finish: %w", KeyFileName, err)
	}
	return rotated, nil
}

// settle finishes a rotation that was stopped part way, whichever way the database says it went.
func (keyFile KeyFile) settle(ctx context.Context) error {
	contents, err := keyFile.Files.ReadPersistentFile(PendingKeyFileName)
	if errors.Is(err, instancedir.ErrNotFound) {
		return keyFile.remove(PreviousKeyFileName)
	}
	if err != nil {
		return fmt.Errorf("read %s: %w", PendingKeyFileName, err)
	}
	pending, err := ParseKeyFile(contents)
	if err != nil {
		return fmt.Errorf("%s: %w", PendingKeyFileName, err)
	}
	isCommitted, err := keyFile.holdsAnyUnder(ctx, pending)
	if err != nil {
		return err
	}
	if isCommitted {
		return keyFile.complete(pending)
	}
	return errors.Join(keyFile.remove(PendingKeyFileName), keyFile.remove(PreviousKeyFileName))
}

// complete makes next secret.key, keeping the key it replaces as PreviousKeyFileName until it has,
// then removes the rotation's files. Each step done again changes nothing, so a rotation stopped
// between them completes on its next try.
func (keyFile KeyFile) complete(next Key) error {
	contents := next.EncodeKeyFile()
	current, err := keyFile.Files.ReadPersistentFile(KeyFileName)
	if err != nil && !errors.Is(err, instancedir.ErrNotFound) {
		return fmt.Errorf("read %s: %w", KeyFileName, err)
	}
	if !bytes.Equal(current, contents) {
		if err == nil {
			if err = keyFile.Files.WritePersistentFile(PreviousKeyFileName, current); err != nil {
				return fmt.Errorf("keep %s: %w", PreviousKeyFileName, err)
			}
		}
		if err = keyFile.Files.WritePersistentFile(KeyFileName, contents); err != nil {
			return fmt.Errorf("keep %s: %w", KeyFileName, err)
		}
	}
	if removeErr := keyFile.remove(PendingKeyFileName); removeErr != nil {
		return removeErr
	}
	return keyFile.remove(PreviousKeyFileName)
}

func (keyFile KeyFile) remove(name string) error {
	if err := keyFile.Files.RemovePersistentFile(name); err != nil {
		return fmt.Errorf("remove %s: %w", name, err)
	}
	return nil
}

// holdsAnyUnder is whether any value the database keeps is sealed under key.
func (keyFile KeyFile) holdsAnyUnder(ctx context.Context, key Key) (bool, error) {
	queries := keyFile.Database.Read()
	rows, err := queries.ListSealedSecretsUnderKey(ctx, key.ID())
	if err != nil {
		return false, fmt.Errorf("list secrets: %w", err)
	}
	if len(rows) > 0 {
		return true, nil
	}
	for _, table := range keyFile.Tables {
		values, err := table.BoundValues(ctx, queries)
		if err != nil {
			return false, err
		}
		for _, sealed := range values {
			if key.sealedBound(sealed) {
				return true, nil
			}
		}
	}
	return false, nil
}

// resealing is one rotation's change: from the current key to the next.
type resealing struct {
	from, to Key
	random   io.Reader
}

// reseal re-seals every value from opens under to, in one transaction.
func (keyFile KeyFile) reseal(ctx context.Context, change resealing) (Rotated, error) {
	var rotated Rotated
	err := keyFile.Database.Write(ctx, func(queries *sqlcgen.Queries) error {
		rotated = Rotated{OldKeyID: change.from.ID(), NewKeyID: change.to.ID()}
		if err := change.resealSecrets(ctx, queries, &rotated); err != nil {
			return err
		}
		for _, table := range keyFile.Tables {
			if err := change.resealTable(ctx, queries, resealedInto{table: table, rotated: &rotated}); err != nil {
				return err
			}
		}
		return nil
	})
	return rotated, err
}

// resealSecrets re-seals the secret table's rows.
func (change resealing) resealSecrets(ctx context.Context, queries *sqlcgen.Queries, rotated *Rotated) error {
	every, err := queries.ListAllSealedSecrets(ctx)
	if err != nil {
		return fmt.Errorf("list secrets: %w", err)
	}
	rows, err := queries.ListSealedSecretsUnderKey(ctx, change.from.ID())
	if err != nil {
		return fmt.Errorf("list secrets: %w", err)
	}
	rotated.Unopened += len(every) - len(rows)
	for _, row := range rows {
		if row.Scope != serverScope || row.UserID != nil {
			return fmt.Errorf("%w: %s", ErrUserSecret, row.Name)
		}
		plain, openErr := change.from.open(row.Nonce, row.Ciphertext, associatedData(Name(row.Name)))
		if openErr != nil {
			rotated.Unopened++
			continue
		}
		nonce, sealed, err := change.to.seal(change.random, plain, associatedData(Name(row.Name)))
		if err != nil {
			return fmt.Errorf("re-seal %s: %w", row.Name, err)
		}
		err = queries.UpsertSealedSecret(ctx, sqlcgen.UpsertSealedSecretParams{
			Scope: row.Scope, UserID: row.UserID, Name: row.Name, KeyID: change.to.ID(), Nonce: nonce,
			Ciphertext: sealed, LastChars: row.LastChars, SetByUserID: row.SetByUserID, SetAtMs: row.SetAtMs,
		})
		if err != nil {
			return fmt.Errorf("keep %s re-sealed: %w", row.Name, err)
		}
		rotated.Resealed++
	}
	return nil
}

// resealedInto is a bound table and the count its values add to.
type resealedInto struct {
	table   BoundTable
	rotated *Rotated
}

// resealTable re-seals one table's bound values.
func (change resealing) resealTable(ctx context.Context, queries *sqlcgen.Queries, into resealedInto) error {
	values, err := into.table.BoundValues(ctx, queries)
	if err != nil {
		return err
	}
	resealed := make(map[string][]byte, len(values))
	for identity, sealed := range values {
		plain, openErr := change.from.openBound(identity, sealed)
		if openErr != nil {
			into.rotated.Unopened++
			continue
		}
		if resealed[identity], err = change.to.sealBound(change.random, identity, plain); err != nil {
			return err
		}
		into.rotated.Resealed++
	}
	return into.table.KeepBound(ctx, queries, resealed)
}
