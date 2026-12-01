// SPDX-License-Identifier: AGPL-3.0-or-later

package relay

import (
	"crypto/ed25519"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"syscall"
	"time"

	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/relay/relaypair"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// stateFile is the household relay's record in its state directory, beside its lock.
const stateFile = "relay.json"

// ErrStateOpen is a state file others may read: it holds the pairing key and each core's secret.
var ErrStateOpen = errors.New("the relay's state file is open to others: chmod 600 it")

// householdRecord is what a household relay keeps (the plan's §5, Config): the key it proves
// itself to a pairing core with, the one pairing code open, and each core paired to it. It is
// written only under the state's lock.
type householdRecord struct {
	// PairingKey is the Ed25519 seed of the key the pairing's TLS is served under; a core pins it.
	PairingKey []byte `json:"pairingKey"`
	// Code is the pairing code open, or "" when none is: a code is cleared once it pairs.
	Code string `json:"code,omitempty"`
	// CodeExpiresAt is when Code stops pairing, in Unix milliseconds.
	CodeExpiresAt int64 `json:"codeExpiresAt,omitempty"`
	// Cores are the cores paired, one a household (D604 §5).
	Cores []pairedCore `json:"cores"`
}

// pairedCore is a core paired to the relay: its household and the secret it makes credentials
// under. The secret's text is the key, as a line of the hosted relay's secrets file is.
type pairedCore struct {
	Household string `json:"household"`
	Secret    string `json:"secret"`
	// PairedAt is when the core paired, in Unix milliseconds.
	PairedAt int64 `json:"pairedAt"`
}

// stateStore is a household relay's state directory.
type stateStore struct{ directory string }

// path is the record's file.
func (store stateStore) path() string { return filepath.Join(store.directory, stateFile) }

// locked runs work holding an exclusive lock on the record, so `orpheum relay code` and a pairing
// in the running relay never write over each other.
func (store stateStore) locked(work func() error) error {
	if err := os.MkdirAll(store.directory, 0o700); err != nil {
		return fmt.Errorf("make the relay's state directory: %w", err)
	}
	lock, err := os.OpenFile(store.path()+".lock", os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return fmt.Errorf("open the relay's state lock: %w", err)
	}
	defer func() { _ = lock.Close() }() //nolint:errcheck // closing releases the lock; nothing was written
	if err = syscall.Flock(int(lock.Fd()), syscall.LOCK_EX); err != nil {
		return fmt.Errorf("lock the relay's state: %w", err)
	}
	return work()
}

// read is the record, or an empty one when there is none yet; the caller holds the lock.
func (store stateStore) read() (householdRecord, error) {
	var record householdRecord
	info, err := os.Stat(store.path())
	if errors.Is(err, fs.ErrNotExist) {
		return record, nil
	}
	if err != nil {
		return record, fmt.Errorf("read the relay's state: %w", err)
	}
	if info.Mode().Perm()&0o077 != 0 {
		return record, fmt.Errorf("%s: %w", store.path(), ErrStateOpen)
	}
	contents, err := os.ReadFile(store.path())
	if err != nil {
		return record, fmt.Errorf("read the relay's state: %w", err)
	}
	if err = strictjson.Unmarshal(contents, &record); err != nil {
		return record, fmt.Errorf("read the relay's state %s: %w", store.path(), err)
	}
	return record, nil
}

// write writes record over the file, mode 0600, and syncs it; the caller holds the lock. It writes
// in place: the relay may not rename (forbidigo [delete]), so a crash mid-write can leave the file
// unread, and the relay then refuses to start until it is paired afresh.
func (store stateStore) write(record householdRecord) (err error) {
	contents, err := json.MarshalIndent(record, "", "  ")
	if err != nil {
		return fmt.Errorf("write the relay's state: %w", err)
	}
	file, err := os.OpenFile(store.path(), os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return fmt.Errorf("write the relay's state: %w", err)
	}
	defer func() { err = errors.Join(err, file.Close()) }()
	if _, err = file.Write(contents); err != nil {
		return fmt.Errorf("write the relay's state: %w", err)
	}
	if err = file.Sync(); err != nil {
		return fmt.Errorf("write the relay's state: %w", err)
	}
	return nil
}

// withKey is record with a pairing key, made from random when it had none, and whether it made one.
func withKey(record householdRecord, random io.Reader) (householdRecord, bool, error) {
	if len(record.PairingKey) == ed25519.SeedSize {
		return record, false, nil
	}
	if len(record.PairingKey) != 0 {
		return record, false, errors.New("the relay's pairing key is not an Ed25519 key")
	}
	_, key, err := ed25519.GenerateKey(random)
	if err != nil {
		return record, false, fmt.Errorf("make the relay's pairing key: %w", err)
	}
	record.PairingKey = key.Seed()
	return record, true, nil
}

// loadState is the record, with the pairing key made and written at the relay's first start.
func (store stateStore) loadState(random io.Reader) (householdRecord, error) {
	var record householdRecord
	err := store.locked(func() error {
		read, err := store.read()
		if err != nil {
			return err
		}
		var made bool
		if record, made, err = withKey(read, random); err != nil || !made {
			return err
		}
		return store.write(record)
	})
	return record, err
}

// pairingPublicKey is the public half of record's pairing key.
func pairingPublicKey(record householdRecord) ed25519.PublicKey {
	key := ed25519.NewKeyFromSeed(record.PairingKey)
	publicKey, _ := key.Public().(ed25519.PublicKey) //nolint:errcheck // an Ed25519 key's is one
	return publicKey
}

// PairingCode is a code `orpheum relay code` prints, and what a person checks the pairing by.
type PairingCode struct {
	// Code is the one-time code, good until ExpiresAt; the one sanctioned print of it is the command's.
	Code      string
	ExpiresAt time.Time
	// FingerprintText is the relay's pairing key's fingerprint as a person reads it.
	FingerprintText string
}

// IssueCode opens a new pairing code in the household relay's state directory, good for an hour,
// in place of any open before (the plan's §5); the relay running on that directory pairs by it.
func IssueCode(stateDirectory string, wall clock.Clock, random io.Reader) (PairingCode, error) {
	store := stateStore{directory: stateDirectory}
	var issued PairingCode
	err := store.locked(func() error {
		read, err := store.read()
		if err != nil {
			return err
		}
		record, _, err := withKey(read, random)
		if err != nil {
			return err
		}
		if record.Code, err = relaypair.NewCode(random); err != nil {
			return err
		}
		expires := wall.Now().Add(relaypair.CodeLifetime)
		record.CodeExpiresAt = expires.UnixMilli()
		if writeErr := store.write(record); writeErr != nil {
			return writeErr
		}
		issued = PairingCode{
			Code: record.Code, ExpiresAt: expires, FingerprintText: proof.FingerprintText(pairingPublicKey(record)),
		}
		return nil
	})
	return issued, err
}
