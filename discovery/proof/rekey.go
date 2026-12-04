// SPDX-License-Identifier: AGPL-3.0-or-later

package proof

import (
	"bytes"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/kstenerud/orpheum/discovery/trust"
)

// rekeyPurpose is the purpose both keys sign a re-key statement under (D617 §6.2).
const rekeyPurpose = "rekey"

// The re-key statement's lines (D617 §6.1), in the strict format of the signed objects (D393 §5).
const (
	rekeyType     = "core-rekey"
	rekeyFormat   = 1
	rekeyCore     = "core"
	rekeySequence = "sequence"
	rekeyOld      = "old"
	rekeyNew      = "new"
	rekeyMade     = "made"
)

// rekeySchema is the statement's lines, each once and each required.
func rekeySchema() trust.Schema {
	return trust.Schema{Type: rekeyType, Format: rekeyFormat, Fields: []trust.Field{
		{Name: rekeyCore, IsRequired: true},
		{Name: rekeySequence, IsRequired: true},
		{Name: rekeyOld, IsRequired: true},
		{Name: rekeyNew, IsRequired: true},
		{Name: rekeyMade, IsRequired: true},
	}}
}

// The refusals of a re-key statement.
var (
	// ErrRekeyNotSigned is a statement lacking the old key's signature or the new key's, or with
	// either not holding: the old vouches for the new, and the new proves it is held (D617 §6.2).
	ErrRekeyNotSigned = errors.New("the key change is not signed by both its old key and its new")
	// ErrRekeyNotTheHeldKey is a statement whose old key is not the key the core is held by.
	ErrRekeyNotTheHeldKey = errors.New("the key change's old key is not the core's key")
	// ErrRekeyAnotherCore is a statement naming another core.
	ErrRekeyAnotherCore = errors.New("the key change names another core")
	// ErrRekeyOutOfSequence is a statement whose sequence is not one more than the last held.
	ErrRekeyOutOfSequence = errors.New("the key change's sequence is not one more than the last")
	// ErrRekeyEquivocation is a second statement of a sequence already held, which the old key also
	// signed: the old key is in other hands (D617 §6.7).
	ErrRekeyEquivocation = errors.New("two different key changes of one sequence: the old key is in other hands")
	// ErrRekeyAlreadyTaken is the very statement already held, sent again.
	ErrRekeyAlreadyTaken = errors.New("the key change is held already")
	// ErrNotARekey is a statement that is not one, or names a key no algorithm takes.
	ErrNotARekey = errors.New("not a key change's statement")
)

// Rekey is a re-key statement's fields: the core, the change's sequence (1 for a core's first, one
// more each time), the old key and the new, and when it was made (D617 §6.1).
type Rekey struct {
	CoreID   string
	Sequence int64
	Old, New Key
	Made     time.Time
}

// SignedRekey is a statement as it travels and is kept: its exact bytes, and the old key's and the
// new key's signatures over them under the purpose rekey (D617 §6.2).
type SignedRekey struct {
	Statement    []byte `json:"statement"`
	OldSignature []byte `json:"oldSignature"`
	NewSignature []byte `json:"newSignature"`
}

// Statement is the statement's exact bytes, which both keys sign: each key as its encoding in
// base64url, so the new key's names its algorithm (D617 §1).
func (rekey Rekey) Statement() ([]byte, error) {
	switch {
	case rekey.Old.IsZero() || rekey.New.IsZero():
		return nil, fmt.Errorf("%w: a key change needs its old key and its new", ErrNotARekey)
	case rekey.Old.Equal(rekey.New):
		return nil, fmt.Errorf("%w: the new key is the old", ErrNotARekey)
	}
	statement, err := rekeySchema().Write(trust.Lines{
		rekeyCore: {rekey.CoreID}, rekeySequence: {strconv.FormatInt(rekey.Sequence, 10)},
		rekeyOld: {KeyLabel(rekey.Old)}, rekeyNew: {KeyLabel(rekey.New)},
		rekeyMade: {strconv.FormatInt(rekey.Made.UnixMilli(), 10)},
	})
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrNotARekey, err)
	}
	return statement, nil
}

// RekeyMessage is what each key signs: the statement's exact bytes after the purpose's line.
func RekeyMessage(statement []byte) []byte {
	return append([]byte(prefix+rekeyPurpose+"\n"), statement...)
}

// ReadRekey reads a signed statement: its lines, strict, and both keys' signatures over its exact
// bytes. A key of an algorithm this build does not know is refused by name (ErrUnknownKeyAlgorithm).
func ReadRekey(signed SignedRekey) (Rekey, error) {
	lines, err := rekeySchema().Parse(signed.Statement)
	if err != nil {
		return Rekey{}, fmt.Errorf("%w: %w", ErrNotARekey, err)
	}
	sequence, err := trust.ParseCount(lines.One(rekeySequence))
	if err != nil {
		return Rekey{}, fmt.Errorf("%w: %w", ErrNotARekey, err)
	}
	made, err := trust.ParseCount(lines.One(rekeyMade))
	if err != nil {
		return Rekey{}, fmt.Errorf("%w: %w", ErrNotARekey, err)
	}
	old, err := keyOfLabel(lines.One(rekeyOld))
	if err != nil {
		return Rekey{}, err
	}
	next, err := keyOfLabel(lines.One(rekeyNew))
	if err != nil {
		return Rekey{}, err
	}
	if old.Equal(next) {
		return Rekey{}, fmt.Errorf("%w: the new key is the old", ErrNotARekey)
	}
	message := RekeyMessage(signed.Statement)
	if !old.verifies(message, signed.OldSignature) || !next.verifies(message, signed.NewSignature) {
		return Rekey{}, ErrRekeyNotSigned
	}
	return Rekey{
		CoreID: lines.One(rekeyCore), Sequence: sequence, Old: old, New: next, Made: time.UnixMilli(made),
	}, nil
}

// keyOfLabel is the key a statement names by its encoding in base64url.
func keyOfLabel(label string) (Key, error) {
	encoding, err := base64.RawURLEncoding.DecodeString(label)
	if err != nil {
		return Key{}, fmt.Errorf("%w: a key that is not base64url", ErrNotARekey)
	}
	key, err := ParseKey(encoding)
	if errors.Is(err, ErrUnknownKeyAlgorithm) {
		return Key{}, err
	}
	if err != nil {
		return Key{}, fmt.Errorf("%w: %w", ErrNotARekey, err)
	}
	return key, nil
}

// CheckRekey is a holder's check of next, a statement for the core it holds as coreID under held,
// whose statements so far are chain, oldest first: both keys signed it, it names the core, its old
// key is held, and its sequence is one more than the last. The very statement held already is
// ErrRekeyAlreadyTaken, so a core that sends it again after a lost answer is answered as before; a
// different one of a sequence held is ErrRekeyEquivocation (D617 §6.4, §6.7).
func CheckRekey(held Key, coreID string, chain []SignedRekey, next SignedRekey) (Rekey, error) {
	rekey, err := ReadRekey(next)
	if err != nil {
		return Rekey{}, err
	}
	if rekey.CoreID != coreID {
		return Rekey{}, ErrRekeyAnotherCore
	}
	last := int64(0)
	for _, kept := range chain {
		if bytes.Equal(kept.Statement, next.Statement) {
			return rekey, ErrRekeyAlreadyTaken
		}
		keptRekey, keptErr := ReadRekey(kept)
		if keptErr != nil {
			return Rekey{}, fmt.Errorf("a key change held: %w", keptErr)
		}
		if keptRekey.Sequence == rekey.Sequence {
			return Rekey{}, ErrRekeyEquivocation
		}
		last = keptRekey.Sequence
	}
	if !rekey.Old.Equal(held) {
		return Rekey{}, ErrRekeyNotTheHeldKey
	}
	if rekey.Sequence != last+1 {
		return Rekey{}, fmt.Errorf("%w: %d after %d", ErrRekeyOutOfSequence, rekey.Sequence, last)
	}
	return rekey, nil
}

// CheckServedRekeys is a core's check of the chain served for it, served, against its own, chain
// (the statement of a change under way last, when one is), held being its key now. A statement of one
// of its own keys that its chain lacks is ErrRekeyEquivocation: a different one of a sequence it holds,
// or a change from the key it holds that it never made. Either way the key that signed it is in other
// hands (D618 §3). A statement that does not hold, or names another core, says nothing of the core's
// keys and is passed over.
func CheckServedRekeys(held Key, coreID string, chain, served []SignedRekey) error {
	for _, next := range served {
		_, err := CheckRekey(held, coreID, chain, next)
		switch {
		case err == nil:
			return fmt.Errorf("%w: a change from the key held that the core did not make", ErrRekeyEquivocation)
		case errors.Is(err, ErrRekeyEquivocation):
			return err
		}
	}
	return nil
}
