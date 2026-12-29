// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"bytes"
	"context"
	"crypto/sha256"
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
//
// Version 2, sealed inside a backup (web-restore.md §5, D864), adds the SHA-256 of the backup's
// database after the threads, so the keys' file says which database it is for, and that too is
// associated data: keys moved beside another database are known (ErrKeysNotThisBackups).
const (
	keysFileMagic   = "orpheum-keys"
	keysFileVersion = 1
	// The version that names its backup's database.
	keysFileBoundVersion = 2
	keysSaltSize         = 16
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
	// ErrKeysNotThisBackups is a keys' file sealed for another backup's database than the one it is
	// opened for (web-restore.md §5).
	ErrKeysNotThisBackups = errors.New("the keys in this backup were sealed for another backup's database")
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
	return secrets.sealBackupKeys(ctx, files, nil)
}

// SealBackupKeysFor seals files as SealBackupKeys does, into a keys' file of the version that names the
// database it is for by databaseSHA256, to be sealed inside that backup (web-restore.md §5). No
// Argon2id runs: the key the server keeps seals it.
func (secrets *Store) SealBackupKeysFor(
	ctx context.Context, files map[string][]byte, databaseSHA256 [sha256.Size]byte,
) ([]byte, error) {
	return secrets.sealBackupKeys(ctx, files, databaseSHA256[:])
}

// sealBackupKeys seals files into a keys' file, of the version naming its database when
// databaseSHA256 is not nil.
func (secrets *Store) sealBackupKeys(
	ctx context.Context, files map[string][]byte, databaseSHA256 []byte,
) ([]byte, error) {
	derivation, err := secrets.backupKeysDerivation(ctx)
	if err != nil {
		return nil, err
	}
	plain, err := json.Marshal(files)
	if err != nil {
		return nil, fmt.Errorf("encode the keys: %w", err)
	}
	header := keysFileHeader(derivation, databaseSHA256)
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

// keysFileHeader is the keys' file's bytes before its nonce, as the file's format says: version 2,
// naming its database, when databaseSHA256 is not nil.
func keysFileHeader(derivation keysDerivation, databaseSHA256 []byte) []byte {
	version := byte(keysFileVersion)
	if databaseSHA256 != nil {
		version = keysFileBoundVersion
	}
	header := append([]byte(keysFileMagic), version, byte(len(derivation.Salt))) //nolint:gosec // keysSaltSize
	header = append(header, derivation.Salt...)
	header = binary.BigEndian.AppendUint32(header, derivation.MemoryKiB)
	header = binary.BigEndian.AppendUint32(header, derivation.Passes)
	header = append(header, derivation.Threads)
	return append(header, databaseSHA256...)
}

// OpenBackupKeys opens a keys' file of the first version, written beside the backups, with the
// password an admin chose for it: the server's keys by name. ErrWrongKeysPassword is a password that
// does not open it, or a file altered.
func OpenBackupKeys(file []byte, password Value) (map[string][]byte, error) {
	if len(file) > len(keysFileMagic) && file[len(keysFileMagic)] != keysFileVersion {
		return nil, ErrNotAKeysFile
	}
	files, _, err := openBackupKeys(file, password, nil)
	return files, err
}

// OpenBackupKeysFor opens a keys' file found with a backup whose database has databaseSHA256: one of
// the second version only when it names that database, else ErrKeysNotThisBackups, found before any
// Argon2id runs. One of the first version proves nothing about its database, which isBound false
// says (web-restore.md §5).
func OpenBackupKeysFor(
	file []byte, password Value, databaseSHA256 [sha256.Size]byte,
) (files map[string][]byte, isBound bool, err error) {
	return openBackupKeys(file, password, databaseSHA256[:])
}

// openBackupKeys opens a keys' file of either version; one of the second must name wantSHA256.
func openBackupKeys(file []byte, password Value, wantSHA256 []byte) (map[string][]byte, bool, error) {
	parsed, err := parseKeysFile(file, wantSHA256)
	if err != nil {
		return nil, false, err
	}
	cipher, err := chacha20poly1305.NewX(deriveKeysKey(password, parsed.derivation))
	if err != nil {
		return nil, false, err
	}
	plain, err := cipher.Open(nil, parsed.nonce, parsed.ciphertext, parsed.header)
	if err != nil {
		return nil, false, ErrWrongKeysPassword
	}
	files := map[string][]byte{}
	if err = strictjson.Unmarshal(plain, &files); err != nil {
		return nil, false, fmt.Errorf("read the keys' file: %w", err)
	}
	return files, parsed.isBound, nil
}

// parsedKeysFile is a keys' file taken apart, not yet opened.
type parsedKeysFile struct {
	derivation                keysDerivation
	isBound                   bool
	header, nonce, ciphertext []byte
}

// parseKeysFile takes a keys' file apart as the file's format says: ErrNotAKeysFile for one that is
// not one or asks Argon2id for more than the ceilings, and ErrKeysNotThisBackups for one of the second
// version naming another database than wantSHA256.
func parseKeysFile(file, wantSHA256 []byte) (parsedKeysFile, error) {
	rest, isMagic := bytes.CutPrefix(file, []byte(keysFileMagic))
	if !isMagic || len(rest) < 2 || (rest[0] != keysFileVersion && rest[0] != keysFileBoundVersion) {
		return parsedKeysFile{}, ErrNotAKeysFile
	}
	parsed := parsedKeysFile{isBound: rest[0] == keysFileBoundVersion}
	saltSize := int(rest[1])
	rest = rest[2:]
	parameterBytes := 4 + 4 + 1
	if parsed.isBound {
		parameterBytes += sha256.Size
	}
	if saltSize == 0 || len(rest) < saltSize+parameterBytes+chacha20poly1305.NonceSizeX {
		return parsedKeysFile{}, ErrNotAKeysFile
	}
	parsed.derivation = keysDerivation{Salt: rest[:saltSize]}
	rest = rest[saltSize:]
	parsed.derivation.MemoryKiB = binary.BigEndian.Uint32(rest)
	parsed.derivation.Passes = binary.BigEndian.Uint32(rest[4:])
	parsed.derivation.Threads = rest[8]
	if parsed.isBound && !bytes.Equal(rest[9:9+sha256.Size], wantSHA256) {
		return parsedKeysFile{}, ErrKeysNotThisBackups
	}
	rest = rest[parameterBytes:]
	if !isWithinCeilings(parsed.derivation) {
		return parsedKeysFile{}, ErrNotAKeysFile
	}
	parsed.header = file[:len(file)-len(rest)]
	parsed.nonce, parsed.ciphertext = rest[:chacha20poly1305.NonceSizeX], rest[chacha20poly1305.NonceSizeX:]
	return parsed, nil
}

// isWithinCeilings says whether derivation asks no more of Argon2id than the ceilings, and nothing
// absurd: a file that does is refused before it runs.
func isWithinCeilings(derivation keysDerivation) bool {
	return derivation.MemoryKiB >= 8 && derivation.MemoryKiB <= keysMemoryKiBCeiling &&
		derivation.Passes >= 1 && derivation.Passes <= keysPassesCeiling &&
		derivation.Threads >= 1 && derivation.Threads <= keysThreadsCeiling
}
