// SPDX-License-Identifier: AGPL-3.0-or-later

package failedfiles_test

import (
	"log/slog"
	"slices"
	"strconv"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/failedfiles"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/core/unexpected"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
	"github.com/kstenerud/orpheum/internal/store/rowstest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

var started = time.Date(2026, 11, 29, 9, 0, 0, 0, time.UTC)

type fixture struct {
	database *store.Database
	cache    *store.Cache
	clock    *clocktest.Fake
	recorder *unexpected.Recorder
	lister   *failedfiles.Lister
}

// newFixture is a server on v0.9.0 with a node and two files, 7 at /m/a.mkv with the bytes 0x0a and
// 8 at /m/b.mkv with the bytes 0x0b.
func newFixture(t *testing.T) *fixture {
	t.Helper()
	database, cache := storetest.OpenMigrated(t), storetest.OpenCache(t)
	storetest.ExecRaw(t, database.Path(),
		rowstest.Node(rowstest.NodeSpec{ID: 1}),
		rowstest.File(rowstest.FileSpec{ID: 7, NodeID: 1, Path: "/m/a.mkv", PayloadHash: []byte{0x0a}}),
		rowstest.File(rowstest.FileSpec{ID: 8, NodeID: 1, Path: "/m/b.mkv", PayloadHash: []byte{0x0b}}))
	fakeClock := clocktest.NewFake(started)
	recorder, err := unexpected.New(t.Context(), unexpected.Parts{
		Database: database, Settings: settingstest.Seeded(t, database), Clock: fakeClock,
		Logger: slog.New(slog.DiscardHandler), Version: "v0.9.0", StartID: "aa",
	})
	if err != nil {
		t.Fatal(err)
	}
	return &fixture{
		database: database, cache: cache, clock: fakeClock, recorder: recorder,
		lister: failedfiles.NewLister(failedfiles.Parts{
			Database: database, Cache: cache, Unknown: recorder, Clock: fakeClock, Version: "v0.9.0",
		}),
	}
}

func (fixture *fixture) fail(t *testing.T, kind, subject, said string) {
	t.Helper()
	failure := unexpected.Failure{Kind: kind, Subject: subject, Error: said}
	if err := fixture.recorder.Record(t.Context(), failure); err != nil {
		t.Fatal(err)
	}
}

func (fixture *fixture) list(t *testing.T) []failedfiles.Row {
	t.Helper()
	rows, err := fixture.lister.List(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	return rows
}

func TestList_AFailureOfUnknownCauseIsListedUnderTheFileItsSubjectNames(t *testing.T) {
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
	admin := storetest.InsertUser(t, fixture.database, "alice", "admin")
	storetest.ExecRaw(t, fixture.database.Path(), `INSERT INTO fetched_subtitle
		(id, video_file, provider, provider_file_id, language, format, body_gzip, fetched_by_user_id, fetched_at_ms)
		VALUES (4, 7, 'p', 'f', 'en', 'srt', X'00', `+strconv.FormatInt(admin, 10)+`, 1)`)

	fixture.fail(t, "read_through", "file 7", "the read stopped")
	fixture.clock.Advance(time.Minute)
	fixture.fail(t, "read_through", "file 7", "the read stopped again")
	fixture.clock.Advance(time.Minute)
	fixture.fail(t, "make_chunks", "chunk store "+strconv.FormatInt(chunkStoreID, 10), "the encoder exited")
	fixture.clock.Advance(time.Minute)
	fixture.fail(t, "convert_fetched_subtitle", "fetched subtitle 4", "no cues")
	fixture.fail(t, "fetch_metadata", "item 12", "the provider said what was not understood")
	fixture.fail(t, "backup", "the server", "no room")
	fixture.fail(t, "make_chunks", "chunk store 999", "a store that is gone")

	want := []failedfiles.Row{
		{
			FileID: 7, What: failedfiles.WhatSubtitles, Kind: "convert_fetched_subtitle", Error: "no cues",
			Version: "v0.9.0", FirstAt: started.Add(3 * time.Minute), LastAt: started.Add(3 * time.Minute), Count: 1,
			Path: "/m/a.mkv",
		},
		{
			FileID: 8, What: failedfiles.WhatPlay, Kind: "make_chunks", Error: "the encoder exited",
			Version: "v0.9.0", FirstAt: started.Add(2 * time.Minute), LastAt: started.Add(2 * time.Minute), Count: 1,
			Path: "/m/b.mkv",
		},
		{
			FileID: 7, What: failedfiles.WhatScan, Kind: "read_through", Error: "the read stopped again",
			Version: "v0.9.0", FirstAt: started, LastAt: started.Add(time.Minute), Count: 2, Path: "/m/a.mkv",
		},
	}
	got := fixture.list(t)
	if !slices.EqualFunc(got, want, sameRow) {
		t.Errorf("list =\n%+v\nwant\n%+v", got, want)
	}
}

func sameRow(a, b failedfiles.Row) bool {
	firstA, lastA, firstB, lastB := a.FirstAt, a.LastAt, b.FirstAt, b.LastAt
	a.FirstAt, a.LastAt, b.FirstAt, b.LastAt = time.Time{}, time.Time{}, time.Time{}, time.Time{}
	return a == b && firstA.Equal(firstB) && lastA.Equal(lastB)
}

func TestList_AFailureKeptAsAFactIsListedUnderEachLiveFileOfItsBytes(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	// File 9 has file 7's bytes; file 8's pictures failed at version 1 and 2; file 7's failed at
	// version 1 and were made at version 2.
	storetest.ExecRaw(t, fixture.database.Path(),
		rowstest.File(rowstest.FileSpec{ID: 9, NodeID: 1, Path: "/m/c.mkv", PayloadHash: []byte{0x0a}}),
		`INSERT INTO loudness (payload_hash, stream_index, measured_mix, recipe, failure, measured_at_ms) VALUES
			(X'0b', 1, 'multichannel', 1, 'no sound was read', 1000),
			(X'0b', 1, 'stereo', 1, 'no sound was read at all', 3000)`,
		`INSERT INTO subtitle_text (source_hash, stream_index, failure, made_at_ms) VALUES (X'0a', 2, 'no cues', 5000)`,
		`INSERT INTO video_timeline (payload_hash, video_stream_index, read_failure, made_at_ms)
			VALUES (X'0b', 0, 'the read failed', 4000)`,
		`INSERT INTO whole_file_hash (file_id, failure, hashed_at_ms) VALUES (8, 'the disk went away', 6000)`)
	pictures := func(hash byte, version int64, failure string) {
		t.Helper()
		row := cachegen.UpsertTrickplayParams{PayloadHash: []byte{hash}, Version: version}
		if failure == "" {
			doneAt := int64(1)
			row.DoneAt = &doneAt
		} else {
			row.Failure = &failure
		}
		if err := fixture.cache.Write(t.Context(), func(queries *cachegen.Queries) error {
			return queries.UpsertTrickplay(t.Context(), row)
		}); err != nil {
			t.Fatal(err)
		}
	}
	pictures(0x0b, 1, "no frame, the first time")
	pictures(0x0b, 2, "no frame")
	pictures(0x0a, 1, "no frame")
	pictures(0x0a, 2, "")

	atMilli := time.UnixMilli
	want := []failedfiles.Row{
		{
			FileID: 8, What: failedfiles.WhatScan, Error: "the disk went away",
			FirstAt: atMilli(4000), LastAt: atMilli(6000), Count: 2, Path: "/m/b.mkv",
		},
		{
			FileID: 7, What: failedfiles.WhatSubtitles, Error: "no cues",
			FirstAt: atMilli(5000), LastAt: atMilli(5000), Count: 1, Path: "/m/a.mkv",
		},
		{
			FileID: 9, What: failedfiles.WhatSubtitles, Error: "no cues",
			FirstAt: atMilli(5000), LastAt: atMilli(5000), Count: 1, Path: "/m/c.mkv",
		},
		{
			FileID: 8, What: failedfiles.WhatSound, Error: "no sound was read at all",
			FirstAt: atMilli(1000), LastAt: atMilli(3000), Count: 2, Path: "/m/b.mkv",
		},
		{FileID: 8, What: failedfiles.WhatPictures, Error: "no frame", Count: 2, Path: "/m/b.mkv"},
	}
	got := fixture.list(t)
	if !slices.EqualFunc(got, want, sameRow) {
		t.Errorf("list =\n%+v\nwant\n%+v", got, want)
	}
}

func TestList_AFileNoLongerThereIsLeftOut(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	fixture.fail(t, "read_through", "file 7", "the read stopped")
	fixture.fail(t, "read_through", "file 8", "the read stopped")
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO whole_file_hash (file_id, failure, hashed_at_ms) VALUES (7, 'the disk went away', 6000)`)
	if got := fixture.list(t); len(got) != 3 {
		t.Fatalf("list = %+v, want three rows while both files are there", got)
	}
	storetest.ExecRaw(t, fixture.database.Path(), `UPDATE place SET removed_at_ms = 9000 WHERE file_id = 7`)
	got := fixture.list(t)
	if len(got) != 1 || got[0].FileID != 8 {
		t.Errorf("list = %+v, want file 8's row alone once file 7 is removed", got)
	}
}

func TestUnseen_CountsWhatFailedAfterTheLookAndTheUndatedRowsNotSeen(t *testing.T) {
	t.Parallel()
	looked := started
	rows := []failedfiles.Row{
		{FileID: 7, What: failedfiles.WhatScan, Kind: "read_through", LastAt: looked.Add(time.Second)},
		{FileID: 7, What: failedfiles.WhatSound, LastAt: looked},
		{FileID: 8, What: failedfiles.WhatSound, LastAt: looked.Add(-time.Hour)},
		{FileID: 7, What: failedfiles.WhatPictures},
		{FileID: 8, What: failedfiles.WhatPictures},
	}
	if got := failedfiles.Unseen(rows, time.Time{}, nil); got != 5 {
		t.Errorf("unseen before any look = %d, want all 5", got)
	}
	if got := failedfiles.Unseen(rows, looked, []string{rows[3].Key()}); got != 2 {
		t.Errorf("unseen = %d, want 2: the failure after the look, and the undated row not seen", got)
	}
	if got := failedfiles.Unseen(rows, looked.Add(time.Minute), failedfiles.UndatedKeys(rows)); got != 0 {
		t.Errorf("unseen after a look at them all = %d, want 0", got)
	}
}

// A fact kept with the version it failed on lists that version, the newest failure's when a file's
// thing failed more than once, and pictures kept with a time list it: they sort by it and count as
// seen by it, not among the undated rows (D583 §2).
func TestList_AFailureKeptWithItsVersionAndTimeListsThemAndIsSeenByTime(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO loudness (payload_hash, stream_index, measured_mix, recipe, failure, failed_on_version,
			measured_at_ms) VALUES
			(X'0b', 1, 'multichannel', 1, 'no sound was read', 'v0.8.9', 1000),
			(X'0b', 1, 'stereo', 1, 'no sound was read at all', 'v0.9.0', 3000)`)
	pictures := func(version, failedAt int64, on string) {
		t.Helper()
		failure := "no frame"
		row := cachegen.UpsertTrickplayParams{
			PayloadHash: []byte{0x0a}, Version: version, Failure: &failure, FailedAt: &failedAt, FailedOnVersion: &on,
		}
		if err := fixture.cache.Write(t.Context(), func(queries *cachegen.Queries) error {
			return queries.UpsertTrickplay(t.Context(), row)
		}); err != nil {
			t.Fatal(err)
		}
	}
	pictures(1, 500, "v0.8.9")
	pictures(2, 2000, "v0.9.0")

	atMilli := time.UnixMilli
	want := []failedfiles.Row{
		{
			FileID: 8, What: failedfiles.WhatSound, Error: "no sound was read at all", Version: "v0.9.0",
			FirstAt: atMilli(1000), LastAt: atMilli(3000), Count: 2, Path: "/m/b.mkv",
		},
		{
			FileID: 7, What: failedfiles.WhatPictures, Error: "no frame", Version: "v0.9.0",
			FirstAt: atMilli(500), LastAt: atMilli(2000), Count: 2, Path: "/m/a.mkv",
		},
	}
	got := fixture.list(t)
	if !slices.EqualFunc(got, want, sameRow) {
		t.Fatalf("list =\n%+v\nwant\n%+v", got, want)
	}
	if keys := failedfiles.UndatedKeys(got); len(keys) != 0 {
		t.Errorf("the undated keys = %v; want none, the pictures keep when they failed", keys)
	}
	if got := failedfiles.Unseen(got, atMilli(2500), nil); got != 1 {
		t.Errorf("unseen after a look between the failures = %d; want 1, the sound alone", got)
	}
}
