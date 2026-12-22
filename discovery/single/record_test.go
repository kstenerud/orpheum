// SPDX-License-Identifier: AGPL-3.0-or-later

package single

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A write puts a whole new file in the record's place, never rewrites the old one where it lies, so
// a crash mid-write leaves the old record readable, and leaves nothing else beside it.
func TestFileStore_AWriteReplacesTheRecordWithAWholeNewFile(t *testing.T) {
	t.Parallel()
	directory := t.TempDir()
	store := FileStore{Path: filepath.Join(directory, "discovery.json")}
	set := func(id string) {
		t.Helper()
		if err := store.Update(func(record *Record) error {
			record.Core = &Core{ID: id}
			return nil
		}); err != nil {
			t.Fatal(err)
		}
	}
	set("first")
	before, err := os.Stat(store.Path)
	if err != nil {
		t.Fatal(err)
	}
	set("second")
	after, err := os.Stat(store.Path)
	if err != nil {
		t.Fatal(err)
	}
	if os.SameFile(before, after) {
		t.Error("the record was rewritten in place; want a new file renamed over it")
	}
	if after.Mode().Perm() != 0o600 {
		t.Errorf("the record's mode is %v; want 0600", after.Mode().Perm())
	}
	record, err := store.Read()
	if err != nil || record.Core == nil || record.Core.ID != "second" {
		t.Errorf("the record reads %+v, %v; want the second write whole", record.Core, err)
	}
	listed, err := os.ReadDir(directory)
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range listed {
		if name := entry.Name(); name != "discovery.json" && name != "discovery.json.lock" {
			t.Errorf("the directory holds %s; want no temporary left", name)
		}
	}
}

// A record written before D786, its instants under their older names, reads as the same record,
// and is written back under the new names alone (D786 §4, D783 §7).
func TestFileStore_ARecordWrittenBeforeTheRenameReadsAndIsWrittenUnderTheNewNames(t *testing.T) {
	t.Parallel()
	store := FileStore{Path: filepath.Join(t.TempDir(), "discovery.json")}
	older := `{"core":{"id":"c","publicKey":null,"state":"pending","claimCode":"k",` +
		`"claimExpiresAt":5,"lastSeenAt":6},"key":{"verifier":null,"expiresAt":7}}`
	if err := os.WriteFile(store.Path, []byte(older), 0o600); err != nil {
		t.Fatal(err)
	}
	record, err := store.Read()
	if err != nil {
		t.Fatal(err)
	}
	if record.Core == nil || record.Core.ClaimExpiresAtMs != 5 || record.Core.LastSeenAtMs != 6 ||
		record.Key == nil || record.Key.ExpiresAtMs != 7 {
		t.Fatalf("the older record reads as %+v, key %+v; want its instants 5, 6 and 7", record.Core, record.Key)
	}
	if err = store.Update(func(*Record) error { return nil }); err != nil {
		t.Fatal(err)
	}
	written, err := os.ReadFile(store.Path)
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{`"claimExpiresAtMs": 5`, `"lastSeenAtMs": 6`, `"expiresAtMs": 7`} {
		if !strings.Contains(string(written), key) {
			t.Errorf("the record is written as %s; want %s", written, key)
		}
	}
	for _, key := range []string{`"claimExpiresAt":`, `"lastSeenAt":`, `"expiresAt":`} {
		if strings.Contains(string(written), key) {
			t.Errorf("the record is written as %s; want no %s", written, key)
		}
	}
}
