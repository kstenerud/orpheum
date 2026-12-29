// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"bytes"
	"crypto/sha256"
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

// The keys sealed inside a backup open for the database they were sealed with and refuse another's,
// before any Argon2id runs, so real keys put beside a planted database prove nothing; the database's
// hash, altered, fails the seal; the first version, beside an older copy, still opens and is not bound
// (web-restore.md §5, file-picker.md §10).
func TestBackupKeysFor_OpenOnlyForTheDatabaseTheyWereSealedFor(t *testing.T) {
	t.Parallel()
	const password = "a password of some length"
	fixture := newFixture(t)
	ctx := t.Context()
	if err := fixture.secrets.SetBackupKeysPassword(ctx, NewValue(password), &fixture.userID); err != nil {
		t.Fatal(err)
	}
	keys := map[string][]byte{"secret.key": []byte(canary)}
	database, another := sha256.Sum256([]byte("database")), sha256.Sum256([]byte("another database"))
	file, err := fixture.secrets.SealBackupKeysFor(ctx, keys, database)
	if err != nil {
		t.Fatal(err)
	}
	opened, isBound, err := OpenBackupKeysFor(file, NewValue(password), database)
	if err != nil || !isBound || !bytes.Equal(opened["secret.key"], []byte(canary)) {
		t.Fatalf("the keys opened for their own database = %v, %t, %v", opened, isBound, err)
	}
	if _, _, err = OpenBackupKeysFor(file, NewValue(password), another); !errors.Is(err, ErrKeysNotThisBackups) {
		t.Errorf("the keys opened for another database: %v; want ErrKeysNotThisBackups", err)
	}
	shaAt := len(keysFileMagic) + 2 + keysSaltSize + 9
	altered := bytes.Clone(file)
	copy(altered[shaAt:], another[:])
	if _, _, err = OpenBackupKeysFor(altered, NewValue(password), another); !errors.Is(err, ErrWrongKeysPassword) {
		t.Errorf("the keys with their database's hash rewritten: %v; want ErrWrongKeysPassword", err)
	}
	if _, err = OpenBackupKeys(file, NewValue(password)); !errors.Is(err, ErrNotAKeysFile) {
		t.Errorf("the bound version opened as a keys' file beside the copies: %v; want ErrNotAKeysFile", err)
	}
	beside, err := fixture.secrets.SealBackupKeys(ctx, keys)
	if err != nil {
		t.Fatal(err)
	}
	if opened, isBound, err = OpenBackupKeysFor(beside, NewValue(password), database); err != nil || isBound ||
		!bytes.Equal(opened["secret.key"], []byte(canary)) {
		t.Errorf("the first version = %v, %t, %v; want it opened and not bound", opened, isBound, err)
	}
}

// A backup's mark is this server's key's for the database and kind it was made for alone: another
// database, another kind, another server's key or another mark is not this server's (file-picker.md
// §10).
func TestBackupMark_IsThisServersForItsDatabaseAndKindAlone(t *testing.T) {
	t.Parallel()
	ours, theirs := Key{material: [32]byte{1}}, Key{material: [32]byte{2}}
	database, another := sha256.Sum256([]byte("database")), sha256.Sum256([]byte("another database"))
	mark := ours.MarkBackup("hourly", database)
	if !ours.IsBackupMarkOf("hourly", database, mark) {
		t.Fatal("this server's own mark is not called its own")
	}
	for name, isOurs := range map[string]bool{
		"another database":     ours.IsBackupMarkOf("hourly", another, mark),
		"another kind":         ours.IsBackupMarkOf("by-admin", database, mark),
		"another server's key": ours.IsBackupMarkOf("hourly", database, theirs.MarkBackup("hourly", database)),
		"no mark":              ours.IsBackupMarkOf("hourly", database, nil),
	} {
		if isOurs {
			t.Errorf("a mark for %s is called this server's", name)
		}
	}
}
