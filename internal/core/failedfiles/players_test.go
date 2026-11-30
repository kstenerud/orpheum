// SPDX-License-Identifier: AGPL-3.0-or-later

package failedfiles_test

import (
	"slices"
	"strconv"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/failedfiles"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
)

// playerFailed has device report code of file in words, and fails t unless it was kept as kept.
func (fixture *fixture) playerFailed(t *testing.T, device, file int64, code string, kept bool) {
	t.Helper()
	isKept, err := fixture.lister.PlayerFailed(t.Context(), failedfiles.PlayerFailure{
		FileID: file, DeviceID: device, Code: code, Words: "mediaError " + code,
	})
	if err != nil {
		t.Fatal(err)
	}
	if isKept != kept {
		t.Errorf("device %d's %s of file %d kept = %v, want %v", device, code, file, isKept, kept)
	}
}

// D590 §1: a chunk the server could not make is the file's fault at once; a failure to decode only
// once a second device has failed so on the file; every other code never, nor a file that is not.
func TestPlayerFailed_ACannotMakeIsTheFilesFaultAtOnceADecodeOnceASecondDeviceFailsSo(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	for _, code := range []string{
		"network", "aborted", "tooBusy", "unsupported", "hlsUnsupported", "diskFull", "unknown", "aNewerCode",
	} {
		fixture.playerFailed(t, 1, 7, code, false)
		fixture.playerFailed(t, 2, 7, code, false)
	}
	fixture.playerFailed(t, 1, 99, failedfiles.CodeCannotMake, true) // no file 99: nothing is listed
	if got := fixture.list(t); len(got) != 0 {
		t.Fatalf("list = %+v, want nothing: no failure kept was the fault of a file there", got)
	}

	fixture.playerFailed(t, 1, 7, failedfiles.CodeCannotMake, true)
	fixture.playerFailed(t, 1, 8, failedfiles.CodeDecode, true)
	fixture.clock.Advance(time.Minute)
	fixture.playerFailed(t, 1, 8, failedfiles.CodeDecode, true)
	cannotMake := failedfiles.Row{
		FileID: 7, What: failedfiles.WhatPlay, Error: "cannotMake: mediaError cannotMake", Version: "v0.9.0",
		FirstAt: started, LastAt: started, Count: 1, Path: "/m/a.mkv",
	}
	if got := fixture.list(t); !slices.EqualFunc(got, []failedfiles.Row{cannotMake}, sameRow) {
		t.Fatalf("list = %+v, want file 7's chunk alone: one device's decode is the device's", got)
	}

	fixture.clock.Advance(time.Minute)
	fixture.playerFailed(t, 2, 8, failedfiles.CodeDecode, true)
	fixture.playerFailed(t, 1, 8, failedfiles.CodeDecode, true) // the first device again: still the file's
	decode := failedfiles.Row{
		FileID: 8, What: failedfiles.WhatPlay, Error: "decode: mediaError decode", Version: "v0.9.0",
		FirstAt: started, LastAt: started.Add(2 * time.Minute), Count: 4, Path: "/m/b.mkv",
	}
	if got := fixture.list(t); !slices.EqualFunc(got, []failedfiles.Row{decode, cannotMake}, sameRow) {
		t.Errorf("list =\n%+v\nwant\n%+v", got, []failedfiles.Row{decode, cannotMake})
	}
}

// D590 §1 with D583 §2: a player's failure of a file whose play the server already lists failing
// (its chunks' run) is counted in the server's row, not listed a second time; a file's two codes
// are one row of its play.
func TestList_APlayersFailureOfAFileTheServerListsAPlayOfIsCountedInTheServersRow(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	var chunkStoreID int64
	if err := fixture.cache.Write(t.Context(), func(queries *cachegen.Queries) (err error) {
		chunkStoreID, err = queries.EnsureChunkStore(t.Context(), cachegen.EnsureChunkStoreParams{
			SourceFile: 8, Stream: "v0", StoreKey: "key",
		})
		return err
	}); err != nil {
		t.Fatal(err)
	}
	fixture.fail(t, "make_chunks", "chunk store "+strconv.FormatInt(chunkStoreID, 10), "the encoder exited")
	fixture.clock.Advance(time.Minute)
	fixture.playerFailed(t, 1, 8, failedfiles.CodeCannotMake, true)
	fixture.playerFailed(t, 1, 7, failedfiles.CodeCannotMake, true)
	fixture.clock.Advance(time.Minute)
	fixture.playerFailed(t, 1, 7, failedfiles.CodeDecode, true)
	fixture.playerFailed(t, 2, 7, failedfiles.CodeDecode, true)

	want := []failedfiles.Row{
		{
			FileID: 7, What: failedfiles.WhatPlay, Error: "decode: mediaError decode", Version: "v0.9.0",
			FirstAt: started.Add(time.Minute), LastAt: started.Add(2 * time.Minute), Count: 3, Path: "/m/a.mkv",
		},
		{
			FileID: 8, What: failedfiles.WhatPlay, Kind: "make_chunks", Error: "the encoder exited",
			Version: "v0.9.0", FirstAt: started, LastAt: started.Add(time.Minute), Count: 2, Path: "/m/b.mkv",
		},
	}
	if got := fixture.list(t); !slices.EqualFunc(got, want, sameRow) {
		t.Errorf("list =\n%+v\nwant\n%+v", got, want)
	}
}
