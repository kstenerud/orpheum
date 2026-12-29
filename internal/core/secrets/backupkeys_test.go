// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"bytes"
	"encoding/binary"
	"errors"
	"strings"
	"testing"
)

// The keys' file opens with the password an admin chose and no other; a file altered, header or
// ciphertext, is refused; the server keeps the key the password made, never the password; and a
// password too short is refused (D861 §4).
func TestBackupKeys_OpenOnlyWithThePasswordAndRefuseAFileAltered(t *testing.T) {
	t.Parallel()
	const password = "a password of some length"
	file := sealedAfterChoosing(t, password)
	if bytes.Contains(file, []byte(canary)) {
		t.Fatal("the keys' file holds a key in the clear")
	}
	opened, err := OpenBackupKeys(file, NewValue(password))
	if err != nil || !bytes.Equal(opened["secret.key"], []byte(canary)) {
		t.Fatalf("OpenBackupKeys with the password = %v, %v", opened, err)
	}
	if _, err = OpenBackupKeys(file, NewValue("another password")); !errors.Is(err, ErrWrongKeysPassword) {
		t.Errorf("another password: %v; want ErrWrongKeysPassword", err)
	}
	saltAt := len(keysFileMagic) + 2
	for name, at := range map[string]int{"the salt": saltAt, "the ciphertext": len(file) - 1} {
		altered := bytes.Clone(file)
		altered[at] ^= 1
		if _, err = OpenBackupKeys(altered, NewValue(password)); !errors.Is(err, ErrWrongKeysPassword) {
			t.Errorf("%s altered: %v; want ErrWrongKeysPassword", name, err)
		}
	}
	passesAt := saltAt + keysSaltSize + 4
	absurd := bytes.Clone(file)
	absurd[passesAt] = 0xff
	if _, err = OpenBackupKeys(absurd, NewValue(password)); !errors.Is(err, ErrNotAKeysFile) {
		t.Errorf("a file asking for absurd passes: %v; want ErrNotAKeysFile", err)
	}
	if _, err = OpenBackupKeys([]byte("orpheum-backup"), NewValue(password)); !errors.Is(err, ErrNotAKeysFile) {
		t.Errorf("another file: %v; want ErrNotAKeysFile", err)
	}
}

// A keys' file whose header asks Argon2id for more than the server would ever write, as one planted
// beside a backup could, is refused before the derivation runs, whatever the password; one at the
// ceilings is not refused for its cost (file-picker.md §10). The 4 GiB case comes last, so the test,
// run against a release without the ceilings, fails on a cheaper one first.
func TestBackupKeys_AFileAskingTooMuchOfArgon2IsRefusedBeforeItRuns(t *testing.T) {
	t.Parallel()
	const password = "a password of some length"
	file := sealedAfterChoosing(t, password)
	memoryAt := len(keysFileMagic) + 2 + keysSaltSize
	passesAt, threadsAt := memoryAt+4, memoryAt+8
	asking := func(memoryKiB, passes uint32, threads uint8) []byte {
		altered := bytes.Clone(file)
		binary.BigEndian.PutUint32(altered[memoryAt:], memoryKiB)
		binary.BigEndian.PutUint32(altered[passesAt:], passes)
		altered[threadsAt] = threads
		return altered
	}
	for _, refused := range []struct {
		name      string
		memoryKiB uint32
		passes    uint32
		threads   uint8
	}{
		{"five passes", 8, 5, 1},
		{"five threads", 8, 1, 5},
		{"a KiB past 256 MiB", 256*1024 + 1, 1, 1},
		{"4 GiB", 4 * 1024 * 1024, 1, 1},
	} {
		_, err := OpenBackupKeys(asking(refused.memoryKiB, refused.passes, refused.threads), NewValue(password))
		if !errors.Is(err, ErrNotAKeysFile) {
			t.Fatalf("a header asking for %s: %v; want ErrNotAKeysFile, unrun", refused.name, err)
		}
	}
	// At the ceilings for passes and threads the derivation runs, and the header, altered, fails the seal.
	if _, err := OpenBackupKeys(asking(8, 4, 4), NewValue(password)); !errors.Is(err, ErrWrongKeysPassword) {
		t.Errorf("a header asking for 4 passes and 4 threads: %v; want it run, then ErrWrongKeysPassword", err)
	}
}

// sealedAfterChoosing is a keys' file of the canary as secret.key, sealed once password is chosen,
// failing t where anything seals before, a password too short is taken, or the server keeps password.
func sealedAfterChoosing(t *testing.T, password string) []byte {
	t.Helper()
	fixture := newFixture(t)
	ctx := t.Context()
	keys := map[string][]byte{"secret.key": []byte(canary)}
	if _, err := fixture.secrets.SealBackupKeys(ctx, keys); !errors.Is(err, ErrNotSet) {
		t.Fatalf("sealed before a password was chosen: %v", err)
	}
	if isSet, err := fixture.secrets.HasBackupKeysPassword(ctx); isSet || err != nil {
		t.Fatalf("HasBackupKeysPassword before one was chosen = %v, %v", isSet, err)
	}
	if err := fixture.secrets.SetBackupKeysPassword(ctx, NewValue("too short"), &fixture.userID); !errors.Is(err,
		ErrKeysPasswordTooShort) {
		t.Fatalf("a short password: %v; want ErrKeysPasswordTooShort", err)
	}
	if err := fixture.secrets.SetBackupKeysPassword(ctx, NewValue(password), &fixture.userID); err != nil {
		t.Fatal(err)
	}
	if isSet, err := fixture.secrets.HasBackupKeysPassword(ctx); !isSet || err != nil {
		t.Fatalf("HasBackupKeysPassword once chosen = %v, %v", isSet, err)
	}
	kept, err := fixture.secrets.Open(ctx, BackupKeysKey)
	if err != nil || strings.Contains(kept.Reveal(), password) {
		t.Fatalf("the server keeps the password itself (%v)", err)
	}
	file, err := fixture.secrets.SealBackupKeys(ctx, keys)
	if err != nil {
		t.Fatal(err)
	}
	return file
}
