// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"bytes"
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
