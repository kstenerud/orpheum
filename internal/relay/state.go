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
	"github.com/kstenerud/orpheum/discovery/single"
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
	// CodeExpiresAtMs is when Code stops pairing, in Unix milliseconds.
	CodeExpiresAtMs int64 `json:"codeExpiresAtMs,omitempty"`
	// Cores are the cores paired, one a household (D604 §5).
	Cores []pairedCore `json:"cores"`
}

// pairedCore is a core paired to the relay: its household and the secret it makes credentials
// under. The secret's text is the key, as a line of the hosted relay's secrets file is.
type pairedCore struct {
	Household string `json:"household"`
	Secret    string `json:"secret"`
	// PairedAtMs is when the core paired, in Unix milliseconds.
	PairedAtMs int64 `json:"pairedAtMs"`
}

// UnmarshalJSON reads the record as it is written, or as a relay before this one wrote it, its
// code's expiry as codeExpiresAt (D783 §7): the next write keeps it as codeExpiresAtMs. The older
// reading goes after one release.
func (record *householdRecord) UnmarshalJSON(data []byte) error {
	type written householdRecord
	var read struct {
		written
		// Older name: read once from a file written before D783 §7; it goes after one release.
		CodeExpiresAt *int64 `json:"codeExpiresAt"`
	}
	if err := strictjson.Unmarshal(data, &read); err != nil {
		return fmt.Errorf("read the relay's record: %w", err)
	}
	*record = householdRecord(read.written)
	record.CodeExpiresAtMs = writtenOrOlder(record.CodeExpiresAtMs, read.CodeExpiresAt)
	return nil
}

// UnmarshalJSON reads a paired core as it is written, or as a relay before this one wrote it, its
// pairing's time as pairedAt (D783 §7): the next write keeps it as pairedAtMs. The older reading goes
// after one release.
func (core *pairedCore) UnmarshalJSON(data []byte) error {
	type written pairedCore
	var read struct {
		written
		// Older name: read once from a file written before D783 §7; it goes after one release.
		PairedAt *int64 `json:"pairedAt"`
	}
	if err := strictjson.Unmarshal(data, &read); err != nil {
		return fmt.Errorf("read a paired core: %w", err)
	}
	*core = pairedCore(read.written)
	core.PairedAtMs = writtenOrOlder(core.PairedAtMs, read.PairedAt)
	return nil
}

// writtenOrOlder is an instant as it is written, or, when it is not, as a relay before this one wrote
// it under its older key (D783 §7).
func writtenOrOlder(writtenMs int64, olderMs *int64) int64 {
	if writtenMs == 0 && olderMs != nil {
		return *olderMs
	}
	return writtenMs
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

// write writes record whole and durably, mode 0600, through the module's one whole-file writer
// (pkg/atomics, by discovery/single's WriteWhole, which opens the directory's root): a crash
// mid-write leaves the old record or the new one, never part of either. The caller holds the lock.
func (store stateStore) write(record householdRecord) error {
	contents, err := json.MarshalIndent(record, "", "  ")
	if err != nil {
		return fmt.Errorf("write the relay's state: %w", err)
	}
	if err = single.WriteWhole(store.path(), contents); err != nil {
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

// pairingPublicKey is the public half of record's pairing key, as discovery/proof reads a key, so
// its fingerprint is written as a core's is.
func pairingPublicKey(record householdRecord) proof.Key {
	key := ed25519.NewKeyFromSeed(record.PairingKey)
	publicKey, _ := key.Public().(ed25519.PublicKey) //nolint:errcheck // an Ed25519 key's is one
	parsed, err := proof.ParseKey(publicKey)
	if err != nil {
		return proof.Key{} // unreachable: an Ed25519 key's 32 bytes are always one
	}
	return parsed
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
		record.CodeExpiresAtMs = expires.UnixMilli()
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
