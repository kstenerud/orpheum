// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// TestTrickplayIndexes_AreStoredBesideTheSheetsByPayloadHashAndVersion: an index file is written whole
// at trickplay/index/<payload hex>-<version>.json, mode 0600, read and listed by its name, and is
// never listed as a sheet (D649 §5).
func TestTrickplayIndexes_AreStoredBesideTheSheetsByPayloadHashAndVersion(t *testing.T) {
	t.Parallel()
	directories := prepareTemporaryDirectories(t)
	name := TrickplayIndexName{PayloadHashHex: strings.Repeat("ab", 32), Version: 1001}
	if listed, err := directories.ListTrickplayIndexes(); err != nil || len(listed) != 0 {
		t.Fatalf("ListTrickplayIndexes before any = %v, %v; want none", listed, err)
	}
	if _, err := directories.ReadTrickplayIndex(name); !errors.Is(err, ErrNotFound) {
		t.Errorf("ReadTrickplayIndex before any = %v; want ErrNotFound", err)
	}
	if err := directories.WriteTrickplayIndex(name, []byte(`{"a":1}`)); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(filepath.Join(directories.cacheDirectory, "trickplay", "index",
		strings.Repeat("ab", 32)+"-1001.json"))
	if err != nil || info.Mode().Perm() != fileMode {
		t.Fatalf("the index's file = %v, %v; want it at trickplay/index/<payload>-<version>.json, mode 0600", info, err)
	}
	if got, readErr := directories.ReadTrickplayIndex(name); readErr != nil || string(got) != `{"a":1}` {
		t.Errorf("ReadTrickplayIndex = %q, %v", got, readErr)
	}
	listed, err := directories.ListTrickplayIndexes()
	if err != nil || !slices.Equal(listed, []TrickplayIndexName{name}) {
		t.Errorf("ListTrickplayIndexes = %v, %v; want %v", listed, err, name)
	}
	if sheets, err := directories.ListTrickplaySheets(); err != nil || len(sheets) != 0 {
		t.Errorf("ListTrickplaySheets = %v, %v; want no index taken for a sheet", sheets, err)
	}
}

// TestTrickplayIndexes_AreRemovedByName: an index removed is not found after, and removing it again
// is no error, as its rows' removal may come twice (D649 §5).
func TestTrickplayIndexes_AreRemovedByName(t *testing.T) {
	t.Parallel()
	directories := prepareTemporaryDirectories(t)
	name := TrickplayIndexName{PayloadHashHex: strings.Repeat("ab", 32), Version: 1001}
	if err := directories.WriteTrickplayIndex(name, []byte(`{"a":1}`)); err != nil {
		t.Fatal(err)
	}
	if err := directories.RemoveTrickplayIndex(name); err != nil {
		t.Fatal(err)
	}
	if _, err := directories.ReadTrickplayIndex(name); !errors.Is(err, ErrNotFound) {
		t.Errorf("ReadTrickplayIndex after its removal = %v; want ErrNotFound", err)
	}
	if err := directories.RemoveTrickplayIndex(name); err != nil {
		t.Errorf("removing it again = %v; want nil", err)
	}
}

// TestTrickplayIndexes_ANameOfAnythingElseIsRefused: an index is named by lower-case hex bytes and a
// version above 0, so no name reaches outside the index folder (D649 §5).
func TestTrickplayIndexes_ANameOfAnythingElseIsRefused(t *testing.T) {
	t.Parallel()
	directories := prepareTemporaryDirectories(t)
	for _, bad := range []TrickplayIndexName{
		{PayloadHashHex: "../art", Version: 1},
		{PayloadHashHex: "AB", Version: 1},
		{PayloadHashHex: "abc", Version: 1},
		{PayloadHashHex: "ab", Version: 0},
	} {
		if err := directories.WriteTrickplayIndex(bad, nil); !errors.Is(err, ErrBadTrickplayIndexName) {
			t.Errorf("WriteTrickplayIndex(%v) = %v; want ErrBadTrickplayIndexName", bad, err)
		}
	}
}
