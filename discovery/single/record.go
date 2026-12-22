// SPDX-License-Identifier: AGPL-3.0-or-later

package single

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"syscall"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/pkg/atomics"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// Core is the one core a single-target discovery holds.
type Core struct {
	ID        string               `json:"id"`
	PublicKey []byte               `json:"publicKey"`
	State     discoveryproto.State `json:"state"`
	// ClaimCode is the code its owner claims it by while it is pending, until ClaimExpiresAtMs (Unix
	// ms).
	ClaimCode        string `json:"claimCode,omitempty"`
	ClaimExpiresAtMs int64  `json:"claimExpiresAtMs,omitempty"`
	// Addresses is its last heartbeat, and LastSeenAtMs when it came (Unix ms); none before the first.
	Addresses    *discoveryproto.AddressesRequest `json:"addresses,omitempty"`
	LastSeenAtMs int64                            `json:"lastSeenAtMs,omitempty"`
	// HolderInstallationID is the installation that last held its realm, admitted at once when it
	// asks again; empty while none has, or the last was a core before D437 (D437 §5).
	HolderInstallationID string `json:"holderInstallationId,omitempty"`
	// Rekeys is the chain of its key's changes, oldest first, kept for its life: each statement both
	// its old key and its new signed, the last naming PublicKey (D617 §6.3, §6.8). None for a core
	// that never changed its key; a record written before re-keying has none.
	Rekeys []discoveryproto.SignedRekey `json:"rekeys,omitempty"`
}

// Record is what a single-target discovery keeps: its core, or none.
type Record struct {
	Core *Core `json:"core,omitempty"`
	// SaltKey is the secret the salt answered for a realm no core's heartbeat gave one for is derived
	// under, made at the first ask and kept, so the answer is the same across restarts (D527 §2.2).
	SaltKey []byte `json:"saltKey,omitempty"`
	// Key is the live key the core is claimed by, which `orpheum discovery key` made; none while none
	// lives.
	Key *EnrolKey `json:"key,omitempty"`
}

// UnmarshalJSON reads the core as the record holds it, or as a discovery before D786 kept it, its
// claim's expiry as claimExpiresAt and its last heartbeat's time as lastSeenAt (D786 §4, D783 §7):
// the next write keeps them under their new names alone. The older reading goes after one release.
func (core *Core) UnmarshalJSON(data []byte) error {
	type written Core
	var read struct {
		written
		// Older name: read once from a record written before D786; it goes after one release.
		ClaimExpiresAt *int64 `json:"claimExpiresAt"`
		// Older name: read once from a record written before D786; it goes after one release.
		LastSeenAt *int64 `json:"lastSeenAt"`
	}
	if err := strictjson.Unmarshal(data, &read); err != nil {
		return fmt.Errorf("read the discovery's core: %w", err)
	}
	*core = Core(read.written)
	core.ClaimExpiresAtMs = strictjson.WrittenOrOlder(core.ClaimExpiresAtMs, read.ClaimExpiresAt)
	core.LastSeenAtMs = strictjson.WrittenOrOlder(core.LastSeenAtMs, read.LastSeenAt)
	return nil
}

// UnmarshalJSON reads the live key as the record holds it, or as a discovery before D786 kept it,
// its expiry as expiresAt (D786 §4, D783 §7): the next write keeps it as expiresAtMs alone. The older
// reading goes after one release.
func (key *EnrolKey) UnmarshalJSON(data []byte) error {
	type written EnrolKey
	var read struct {
		written
		// Older name: read once from a record written before D786; it goes after one release.
		ExpiresAt *int64 `json:"expiresAt"`
	}
	if err := strictjson.Unmarshal(data, &read); err != nil {
		return fmt.Errorf("read the discovery's key: %w", err)
	}
	*key = EnrolKey(read.written)
	key.ExpiresAtMs = strictjson.WrittenOrOlder(key.ExpiresAtMs, read.ExpiresAt)
	return nil
}

// Store keeps the record. Update changes it under a lock, read and written whole; the server and
// `orpheum discovery claim`, two processes, change it through the same store.
type Store interface {
	Read() (Record, error)
	Update(change func(record *Record) error) error
}

// FileStore keeps the record in one JSON file, mode 0600, under an advisory lock on a file beside it.
type FileStore struct {
	Path string
}

// Read is the record as the file holds it; an absent file is no core.
func (store FileStore) Read() (Record, error) {
	var record Record
	err := store.locked(func() error {
		var readErr error
		record, readErr = store.read()
		return readErr
	})
	return record, err
}

// Update reads the record, changes it, and writes it back whole, the lock held throughout. A change
// that fails writes nothing.
func (store FileStore) Update(change func(record *Record) error) error {
	return store.locked(func() error {
		record, err := store.read()
		if err != nil {
			return err
		}
		if changeErr := change(&record); changeErr != nil {
			return changeErr
		}
		return store.write(record)
	})
}

func (store FileStore) read() (Record, error) {
	var record Record
	contents, err := os.ReadFile(store.Path)
	if errors.Is(err, fs.ErrNotExist) {
		return record, nil
	}
	if err != nil {
		return record, fmt.Errorf("read the discovery's record: %w", err)
	}
	if err = strictjson.Unmarshal(contents, &record); err != nil {
		return record, fmt.Errorf("read the discovery's record %s: %w", store.Path, err)
	}
	return record, nil
}

// write writes record whole, through a temporary file synced and renamed over it, so a crash leaves
// the old record or the whole new one, never one half written.
func (store FileStore) write(record Record) error {
	contents, err := json.MarshalIndent(record, "", "  ")
	if err != nil {
		return fmt.Errorf("write the discovery's record: %w", err)
	}
	if err = WriteWhole(store.Path, contents); err != nil {
		return fmt.Errorf("write the discovery's record: %w", err)
	}
	return nil
}

// WriteWhole writes contents to path whole and durably, mode 0600, through the module's atomics
// (pkg/atomics): the record, and the other files a discovery keeps beside it in its state directory.
func WriteWhole(path string, contents []byte) (err error) {
	root, err := os.OpenRoot(filepath.Dir(path))
	if err != nil {
		return fmt.Errorf("open the record's directory: %w", err)
	}
	defer func() { err = errors.Join(err, root.Close()) }()
	if err = atomics.WriteFile(root, filepath.Base(path), contents, 0o600); err != nil {
		return fmt.Errorf("write the record: %w", err)
	}
	return nil
}

// locked runs work holding an exclusive lock on the record's lock file.
func (store FileStore) locked(work func() error) error {
	if err := os.MkdirAll(filepath.Dir(store.Path), 0o700); err != nil {
		return fmt.Errorf("make the discovery's directory: %w", err)
	}
	lock, err := os.OpenFile(store.Path+".lock", os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return fmt.Errorf("open the discovery's lock: %w", err)
	}
	defer func() { _ = lock.Close() }() //nolint:errcheck // closing releases the lock; nothing was written
	if err = syscall.Flock(int(lock.Fd()), syscall.LOCK_EX); err != nil {
		return fmt.Errorf("lock the discovery's record: %w", err)
	}
	return work()
}
