// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"

	"golang.org/x/crypto/argon2"
	"golang.org/x/crypto/chacha20poly1305"

	"github.com/kstenerud/orpheum/internal/platform/randbytes"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// The keys' file beside the backup copies (D861 §4): the server's keys, sealed by a key Argon2id makes
// from a password an admin chose. The server keeps that key, never the password, as the secret
// BackupKeysKey, sealed under secret.key like any other, so a scheduled copy needs no one.
//
// The file is, in order: keysFileMagic; its version, one byte; the salt's length, one byte, and the
// salt; Argon2id's memory in KiB and its passes, four bytes each, big-endian, and its threads, one
// byte; the nonce, chacha20poly1305.NonceSizeX bytes; and the rest, XChaCha20-Poly1305's ciphertext of
// the files as JSON, every byte before the nonce its associated data, so a header altered fails to
// open.
const (
	keysFileMagic   = "orpheum-keys"
	keysFileVersion = 1
	keysSaltSize    = 16
	// The derivation's cost: above D861 §1's floor for passwords, as a file that leaves the machine can
	// be attacked offline for as long as anyone likes.
	keysMemoryKiB = 64 * 1024
	keysPasses    = 3
	keysThreads   = 1
	// The most a keys' file may ask of Argon2id, as its header says what to run: a run cannot be
	// stopped, and a file planted beside a backup must not wear out the server that opens it
	// (file-picker.md §10). Each is well above what keysMemoryKiB, keysPasses and keysThreads write.
	keysMemoryKiBCeiling = 256 * 1024
	keysPassesCeiling    = 4
	keysThreadsCeiling   = 4
	// The shortest password the keys' file takes, in bytes.
	keysPasswordMinimum = 12
)

var (
	// ErrKeysPasswordTooShort is a password for the keys' file shorter than keysPasswordMinimum.
	ErrKeysPasswordTooShort = fmt.Errorf("the password for the keys' file must be at least %d characters",
		keysPasswordMinimum)
	// ErrWrongKeysPassword is a keys' file the password given does not open, or one altered.
	ErrWrongKeysPassword = errors.New("the password does not open the keys' file, or the file was altered")
	// ErrNotAKeysFile is a file that is not a keys' file this release reads.
	ErrNotAKeysFile = errors.New("not a keys' file this release reads")
)

// keysDerivation is the key Argon2id made from the password, with what made it: what the server keeps
// as BackupKeysKey, as JSON.
type keysDerivation struct {
	Salt      []byte `json:"salt"`
	MemoryKiB uint32 `json:"memoryKiB"`
	Passes    uint32 `json:"passes"`
	Threads   uint8  `json:"threads"`
	Key       []byte `json:"key"`
}

// deriveKeysKey is the key Argon2id makes from password with the salt and parameters of derivation.
func deriveKeysKey(password Value, derivation keysDerivation) []byte {
	return argon2.IDKey([]byte(password.Reveal()), derivation.Salt, derivation.Passes, derivation.MemoryKiB,
		derivation.Threads, chacha20poly1305.KeySize)
}

// SetBackupKeysPassword makes the key the keys' file is sealed by from password, with a new salt, and
// keeps it, never the password (D861 §4). The keys' file must then be written again.
func (secrets *Store) SetBackupKeysPassword(ctx context.Context, password Value, setByUserID *int64) error {
	if len(password.Reveal()) < keysPasswordMinimum {
		return ErrKeysPasswordTooShort
	}
	salt, err := randbytes.Read(secrets.random, keysSaltSize)
	if err != nil {
		return err
	}
	derivation := keysDerivation{Salt: salt, MemoryKiB: keysMemoryKiB, Passes: keysPasses, Threads: keysThreads}
	derivation.Key = deriveKeysKey(password, derivation)
	encoded, err := json.Marshal(derivation)
	if err != nil {
		return fmt.Errorf("encode the keys' file's key: %w", err)
	}
	return secrets.Set(ctx, BackupKeysKey, NewValue(string(encoded)), setByUserID)
}

// HasBackupKeysPassword says whether an admin chose a password for the keys' file that the server can
// still use: false before one is chosen, and after a restore without secret.key, which leaves the key
// it kept sealed under another.
func (secrets *Store) HasBackupKeysPassword(ctx context.Context) (bool, error) {
	_, err := secrets.backupKeysDerivation(ctx)
	if errors.Is(err, ErrNotSet) || errors.Is(err, ErrNeedsReentry) {
		return false, nil
	}
	return err == nil, err
}

// backupKeysDerivation is the key the server keeps for the keys' file.
func (secrets *Store) backupKeysDerivation(ctx context.Context) (keysDerivation, error) {
	value, err := secrets.Open(ctx, BackupKeysKey)
	if err != nil {
		return keysDerivation{}, err
	}
	var derivation keysDerivation
	if err = strictjson.Unmarshal([]byte(value.Reveal()), &derivation); err != nil {
		return keysDerivation{}, fmt.Errorf("read the keys' file's key: %w", err)
	}
	if len(derivation.Key) != chacha20poly1305.KeySize || len(derivation.Salt) == 0 || len(derivation.Salt) > 255 {
		return keysDerivation{}, errors.New("the keys' file's key the server keeps is malformed")
	}
	return derivation, nil
}

// SealBackupKeys seals files, the server's keys by name, into a keys' file, under the key the password
// an admin chose made; ErrNotSet, or ErrNeedsReentry, while there is none the server can use.
func (secrets *Store) SealBackupKeys(ctx context.Context, files map[string][]byte) ([]byte, error) {
	derivation, err := secrets.backupKeysDerivation(ctx)
	if err != nil {
		return nil, err
	}
	plain, err := json.Marshal(files)
	if err != nil {
		return nil, fmt.Errorf("encode the keys: %w", err)
	}
	header := keysFileHeader(derivation)
	nonce, err := randbytes.Read(secrets.random, chacha20poly1305.NonceSizeX)
	if err != nil {
		return nil, err
	}
	cipher, err := chacha20poly1305.NewX(derivation.Key)
	if err != nil {
		return nil, err
	}
	sealed := make([]byte, 0, len(header)+len(nonce)+len(plain)+cipher.Overhead())
	sealed = append(append(sealed, header...), nonce...)
	return cipher.Seal(sealed, nonce, plain, header), nil
}

// keysFileHeader is the keys' file's bytes before its nonce, as the file's format says.
func keysFileHeader(derivation keysDerivation) []byte {
	header := append([]byte(keysFileMagic), keysFileVersion, byte(len(derivation.Salt))) //nolint:gosec // keysSaltSize
	header = append(header, derivation.Salt...)
	header = binary.BigEndian.AppendUint32(header, derivation.MemoryKiB)
	header = binary.BigEndian.AppendUint32(header, derivation.Passes)
	return append(header, derivation.Threads)
}

// OpenBackupKeys opens a keys' file with the password an admin chose for it: the server's keys by
// name. ErrWrongKeysPassword is a password that does not open it, or a file altered.
func OpenBackupKeys(file []byte, password Value) (map[string][]byte, error) {
	rest, isMagic := bytes.CutPrefix(file, []byte(keysFileMagic))
	if !isMagic || len(rest) < 2 || rest[0] != keysFileVersion {
		return nil, ErrNotAKeysFile
	}
	saltSize := int(rest[1])
	rest = rest[2:]
	const parameterBytes = 4 + 4 + 1
	if saltSize == 0 || len(rest) < saltSize+parameterBytes+chacha20poly1305.NonceSizeX {
		return nil, ErrNotAKeysFile
	}
	derivation := keysDerivation{Salt: rest[:saltSize]}
	rest = rest[saltSize:]
	derivation.MemoryKiB = binary.BigEndian.Uint32(rest)
	derivation.Passes = binary.BigEndian.Uint32(rest[4:])
	derivation.Threads = rest[8]
	rest = rest[parameterBytes:]
	// A file asking for more than the ceilings, or an absurd derivation, is refused before it runs.
	if derivation.MemoryKiB < 8 || derivation.MemoryKiB > keysMemoryKiBCeiling || derivation.Passes < 1 ||
		derivation.Passes > keysPassesCeiling || derivation.Threads < 1 || derivation.Threads > keysThreadsCeiling {
		return nil, ErrNotAKeysFile
	}
	header := file[:len(file)-len(rest)]
	nonce, ciphertext := rest[:chacha20poly1305.NonceSizeX], rest[chacha20poly1305.NonceSizeX:]
	cipher, err := chacha20poly1305.NewX(deriveKeysKey(password, derivation))
	if err != nil {
		return nil, err
	}
	plain, err := cipher.Open(nil, nonce, ciphertext, header)
	if err != nil {
		return nil, ErrWrongKeysPassword
	}
	files := map[string][]byte{}
	if err = strictjson.Unmarshal(plain, &files); err != nil {
		return nil, fmt.Errorf("read the keys' file: %w", err)
	}
	return files, nil
}
