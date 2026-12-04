// SPDX-License-Identifier: AGPL-3.0-or-later

package identity

import (
	"crypto/ed25519"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"time"

	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// PendingKeyFileName is the key a re-key makes, kept beside identity.key in its format until the
// discovery has taken it; mode 0600, never in a backup (D617 §6.4).
const PendingKeyFileName = "identity-pending.key"

// RekeysFileName is the core's own chain of its key's changes, oldest first, and the statement of the
// change under way, if one is (D617 §6.3). It holds no secret.
const RekeysFileName = "identity-rekeys.json"

// Rekeys is RekeysFileName's contents.
type Rekeys struct {
	// Chain is every change the discovery took, oldest first: the last names the key in identity.key.
	Chain []proof.SignedRekey `json:"chain"`
	// Pending is the statement of the change under way, naming the key in identity-pending.key; nil
	// when none is.
	Pending *proof.SignedRekey `json:"pending,omitempty"`
}

// RekeyFiles are where the keys and the chain are kept: instancedir.Directories.
type RekeyFiles interface {
	Files
	RemovePersistentFile(name string) error
}

// Rekeying is a change under way: the new key and the statement both keys signed.
type Rekeying struct {
	Next      Key
	Statement proof.SignedRekey
}

// SignRekey signs a re-key statement's exact bytes under the purpose rekey (D617 §6.2).
func (key Key) SignRekey(statement []byte) []byte {
	return ed25519.Sign(key.private, proof.RekeyMessage(statement))
}

// LoadRekeys reads the core's chain; none before its first change.
func LoadRekeys(files Files) (Rekeys, error) {
	contents, err := files.ReadPersistentFile(RekeysFileName)
	if errors.Is(err, instancedir.ErrNotFound) {
		return Rekeys{}, nil
	}
	if err != nil {
		return Rekeys{}, fmt.Errorf("read %s: %w", RekeysFileName, err)
	}
	var rekeys Rekeys
	if err = strictjson.Unmarshal(contents, &rekeys); err != nil {
		return Rekeys{}, fmt.Errorf("%s: %w", RekeysFileName, err)
	}
	return rekeys, nil
}

func keepRekeys(files Files, rekeys Rekeys) error {
	contents, err := json.Marshal(rekeys)
	if err != nil {
		return fmt.Errorf("encode %s: %w", RekeysFileName, err)
	}
	if err = files.WritePersistentFile(RekeysFileName, contents); err != nil {
		return fmt.Errorf("keep %s: %w", RekeysFileName, err)
	}
	return nil
}

// BeginRekey is the change from held for the core coreID: the one under way when its key and its
// statement are kept and its old key is held, so a change whose answer was lost is sent again as it
// was; otherwise a new key, kept in identity-pending.key before its statement is, of the next
// sequence. The core's identity.key is untouched: the old key stays the core's until the discovery
// took the new (D617 §6.4).
func BeginRekey(files RekeyFiles, held Key, coreID string, now time.Time, random io.Reader) (Rekeying, error) {
	rekeys, err := LoadRekeys(files)
	if err != nil {
		return Rekeying{}, err
	}
	under, isUnder, err := pendingOf(files, rekeys)
	if err != nil {
		return Rekeying{}, err
	}
	if isUnder {
		change, readErr := proof.ReadRekey(under.Statement)
		switch {
		case readErr == nil && change.Old.Equal(held.Public()):
			return under, nil
		case readErr == nil && change.New.Equal(held.Public()):
			// The core stopped as it completed the change: its chain is finished first.
			if completeErr := CompleteRekey(files, under); completeErr != nil {
				return Rekeying{}, completeErr
			}
			return BeginRekey(files, held, coreID, now, random)
		default:
			return Rekeying{}, errors.New("the key change under way is not from the core's key")
		}
	}
	next, err := GenerateKey(random)
	if err != nil {
		return Rekeying{}, err
	}
	statement, err := proof.Rekey{
		CoreID: coreID, Sequence: int64(len(rekeys.Chain)) + 1, Old: held.Public(), New: next.Public(), Made: now,
	}.Statement()
	if err != nil {
		return Rekeying{}, err
	}
	signed := proof.SignedRekey{
		Statement: statement, OldSignature: held.SignRekey(statement), NewSignature: next.SignRekey(statement),
	}
	if err = files.WritePersistentFile(PendingKeyFileName, next.EncodeKeyFile()); err != nil {
		return Rekeying{}, fmt.Errorf("keep %s: %w", PendingKeyFileName, err)
	}
	rekeys.Pending = &signed
	if err := keepRekeys(files, rekeys); err != nil {
		return Rekeying{}, err
	}
	return Rekeying{Next: next, Statement: signed}, nil
}

// PendingRekey is the change under way, if one is.
func PendingRekey(files Files) (Rekeying, bool, error) {
	rekeys, err := LoadRekeys(files)
	if err != nil {
		return Rekeying{}, false, err
	}
	return pendingOf(files, rekeys)
}

func pendingOf(files Files, rekeys Rekeys) (Rekeying, bool, error) {
	if rekeys.Pending == nil {
		return Rekeying{}, false, nil
	}
	contents, err := files.ReadPersistentFile(PendingKeyFileName)
	if errors.Is(err, instancedir.ErrNotFound) {
		return Rekeying{}, false, nil
	}
	if err != nil {
		return Rekeying{}, false, fmt.Errorf("read %s: %w", PendingKeyFileName, err)
	}
	next, err := ParseKeyFile(contents)
	if err != nil {
		return Rekeying{}, false, err
	}
	return Rekeying{Next: next, Statement: *rekeys.Pending}, true, nil
}

// CompleteRekey makes the change the discovery took the core's: the new key into identity.key, its
// statement onto the chain, and only then the pending key's file removed. Each step done again
// changes nothing, so a core stopped between them completes on its next try.
func CompleteRekey(files RekeyFiles, taken Rekeying) error {
	if err := files.WritePersistentFile(KeyFileName, taken.Next.EncodeKeyFile()); err != nil {
		return fmt.Errorf("keep %s: %w", KeyFileName, err)
	}
	rekeys, err := LoadRekeys(files)
	if err != nil {
		return err
	}
	if !rekeys.holds(taken.Statement) {
		rekeys.Chain = append(rekeys.Chain, taken.Statement)
	}
	rekeys.Pending = nil
	if err := keepRekeys(files, rekeys); err != nil {
		return err
	}
	return removeIfThere(files, PendingKeyFileName)
}

// AbandonRekey drops the change under way, which the discovery refused or cannot take: its key's
// file and its statement. The core's identity.key was never touched.
func AbandonRekey(files RekeyFiles) error {
	if err := removeIfThere(files, PendingKeyFileName); err != nil {
		return err
	}
	rekeys, err := LoadRekeys(files)
	if err != nil || rekeys.Pending == nil {
		return err
	}
	rekeys.Pending = nil
	return keepRekeys(files, rekeys)
}

func (rekeys Rekeys) holds(statement proof.SignedRekey) bool {
	for _, kept := range rekeys.Chain {
		if string(kept.Statement) == string(statement.Statement) {
			return true
		}
	}
	return false
}

func removeIfThere(files RekeyFiles, name string) error {
	if err := files.RemovePersistentFile(name); err != nil {
		return fmt.Errorf("remove %s: %w", name, err)
	}
	return nil
}

// KeyChangedAt is when the core's key last changed: the time the last change the discovery took was
// made; the zero time before the first. The certificates and the ACME account made before it are
// made again (D618 §2).
func KeyChangedAt(files Files) (time.Time, error) {
	rekeys, err := LoadRekeys(files)
	if err != nil || len(rekeys.Chain) == 0 {
		return time.Time{}, err
	}
	last, err := proof.ReadRekey(rekeys.Chain[len(rekeys.Chain)-1])
	if err != nil {
		return time.Time{}, fmt.Errorf("%s: %w", RekeysFileName, err)
	}
	return last.Made, nil
}
