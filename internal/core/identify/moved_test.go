// SPDX-License-Identifier: AGPL-3.0-or-later

package identify_test

import (
	"fmt"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

const (
	movedFolder = "Metropolis (1927)"
	movedVideo  = movedFolder + "/Metropolis (1927).mkv"
	watchedAtMs = 1_700_000_000_000
)

// watchedMoved scans the film, has a person watch it to its end, and returns the person and the file.
func (lib *testLibrary) watchedMoved() (personID, fileID int64) {
	lib.t.Helper()
	lib.scan(nfoRecord(movedFolder+"/Metropolis (1927).nfo", metropolisNFO), videoRecord(movedVideo))
	personID = storetest.InsertUser(lib.t, lib.database, "alice", "admin")
	placeID := lib.livePlaces()[libraryRoot+"/"+movedVideo]
	ids := storetest.QueryRaw(lib.t, lib.database.Path(),
		fmt.Sprintf("SELECT file_id FROM place WHERE id = %d", placeID))
	fileID, err := strconv.ParseInt(ids[0], 10, 64)
	if err != nil {
		lib.t.Fatal(err)
	}
	librarytest.Watch(lib.t, lib.database, librarytest.WatchSpec{
		UserID: personID, FileID: fileID, PositionMs: 5_000, ReadAtMs: watchedAtMs,
	})
	return personID, fileID
}

// keptOf is what the file's item of kind keeps, one row: its id, when it was added and found, its
// filing library, its name, each person's watched mark and the file's positions.
func (lib *testLibrary) keptOf(fileID int64, kind string) []string {
	lib.t.Helper()
	return storetest.QueryRaw(lib.t, lib.database.Path(), fmt.Sprintf(
		`SELECT item.id, item.added_at_ms, item.found_at_ms, coalesce(item.filing_library_id, 0),
		   coalesce(item_text.name, ''),
		   coalesce((SELECT group_concat(user_id || ':' || coalesce(watched_at_ms, '')) FROM work_watched
		     WHERE work_id = item.id), ''),
		   coalesce((SELECT group_concat(user_id || ':' || position_ms) FROM play_position
		     WHERE file_id = %[1]d), '')
		 FROM file_filing JOIN version ON version.id = file_filing.version_id
		 JOIN item ON item.id = version.work_id
		 LEFT JOIN item_text ON item_text.item_id = item.id AND item_text.is_original = 1
		 WHERE file_filing.file_id = %[1]d AND file_filing.library_kind = '%[2]s'`, fileID, kind))
}

// D671 §7: between libraries of one kind a moved video is the same item. A film made an inner
// library's keeps its item, its match, when it was added, a person's watched mark and position, and
// only its filing library changes; the inner library's folder retired, it is the outer's again, as
// it was.
func TestPass_AVideoMovedBetweenLibrariesOfOneKindIsTheSameItem(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo")
	personID, fileID := lib.watchedMoved()
	before := lib.keptOf(fileID, "movie")
	if len(before) != 1 {
		t.Fatalf("the film's item = %v; want one", before)
	}
	inner := lib.alsoOver("Metropolis alone", "movie", libraryRoot+"/"+movedFolder)
	lib.passOf(inner)
	lib.passOf(lib.libraryID)
	fields := strings.Split(before[0], "|")
	fields[3] = strconv.FormatInt(inner, 10)
	want := []string{strings.Join(fields, "|")}
	if got := lib.keptOf(fileID, "movie"); !slices.Equal(got, want) || fields[4] != "Metropolis" ||
		fields[5] != fmt.Sprintf("%d:%d", personID, watchedAtMs) {
		t.Errorf("made the inner library's, the film's item = %v; want %v, filed by the inner library", got, want)
	}
	storetest.ExecRaw(t, lib.database.Path(),
		fmt.Sprintf("UPDATE library_root SET retired_at_ms = 1 WHERE library_id = %d", inner))
	lib.passOf(lib.libraryID)
	if got := lib.keptOf(fileID, "movie"); !slices.Equal(got, before) {
		t.Errorf("the inner folder retired, the film's item = %v; want it as it was, %v", got, before)
	}
}

// D671 §7: to a library of another kind the file is filed anew as that kind's item, and what a person
// watched is carried to it, with one carried play; their position is the file's and stays, and the
// old kind's item is kept.
func TestPass_AVideoMovedToALibraryOfAnotherKindCarriesWhatWasWatched(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo")
	personID, fileID := lib.watchedMoved()
	inner := lib.alsoOver("Metropolis alone", "other", libraryRoot+"/"+movedFolder)
	lib.passOf(inner)
	other := lib.keptOf(fileID, "other")
	wantMarks := fmt.Sprintf("%d:%d|%d:5000", personID, watchedAtMs, personID)
	if len(other) != 1 || len(other[0]) < len(wantMarks) || other[0][len(other[0])-len(wantMarks):] != wantMarks {
		t.Errorf("the file's other video = %v; want one, watched as the film was and at the position, %s",
			other, wantMarks)
	}
	plays := storetest.QueryRaw(t, lib.database.Path(), fmt.Sprintf(
		`SELECT work_play.how, work_play.played_at_ms FROM work_play
		 JOIN version ON version.work_id = work_play.work_id
		 JOIN file_filing ON file_filing.version_id = version.id AND file_filing.library_kind = 'other'
		 WHERE file_filing.file_id = %d AND work_play.user_id = %d`, fileID, personID))
	if !slices.Equal(plays, []string{fmt.Sprintf("carried|%d", watchedAtMs)}) {
		t.Errorf("the other video's plays = %v; want one carried, at the film's watch", plays)
	}
	if film := lib.keptOf(fileID, "movie"); len(film) != 1 {
		t.Errorf("the film's item = %v; want it kept", film)
	}
}

// D671 §7, D622 §8: a watched mark carried to a video filed anew is no play made here, so it queues
// nothing for the person's Trakt, though they are linked and the film it lands on is one Trakt can be
// told of.
func TestPass_AWatchCarriedToAnotherKindQueuesNothingForTrakt(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "other", "nfo")
	personID, fileID := lib.watchedMoved()
	storetest.ExecRaw(t, lib.database.Path(), fmt.Sprintf(
		`INSERT INTO trakt_link (user_id, access_token, refresh_token, expires_at_ms, account_name, linked_at_ms)
		 VALUES (%d, X'01', X'02', 1, 'someone', %d)`, personID, watchedAtMs+1))
	// The NFO now names the film's id at TMDB, read by the films library alone.
	lib.clock.Advance(time.Minute)
	records := librarytest.Scan(nodeproto.ScanBegin{RootPath: lib.rootPath}, []nodeproto.ScanRecord{
		nfoRecord(movedFolder+"/Metropolis (1927).nfo",
			`<movie><title>Metropolis</title><year>1927</year><uniqueid type="tmdb">19</uniqueid></movie>`),
		videoRecord(movedVideo),
	}, true)
	if err := lib.ingester.IngestScan(t.Context(), lib.nodeID, lib.rootPath, records); err != nil {
		t.Fatal(err)
	}
	inner := lib.alsoOver("Metropolis alone", "movie", libraryRoot+"/"+movedFolder)
	lib.passOf(inner)
	film := lib.keptOf(fileID, "movie")
	if len(film) != 1 {
		t.Fatalf("the file's film = %v; want one", film)
	}
	filmID, err := strconv.ParseInt(strings.Split(film[0], "|")[0], 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	plays := storetest.QueryRaw(t, lib.database.Path(), fmt.Sprintf(
		"SELECT how FROM work_play WHERE user_id = %d AND work_id = %d", personID, filmID))
	if !slices.Equal(plays, []string{"carried"}) {
		t.Fatalf("the film's plays = %v; want the other video's watch carried", plays)
	}
	due, err := lib.database.Read().GetTraktWriteDue(t.Context(),
		sqlcgen.GetTraktWriteDueParams{UserID: personID, WorkID: filmID})
	if err != nil || due != 1 {
		t.Fatalf("the film is due at the person's Trakt = %d, %v; want 1, or an empty queue proves nothing",
			due, err)
	}
	queued := storetest.QueryRaw(t, lib.database.Path(), fmt.Sprintf(
		"SELECT work_id || ':' || action FROM trakt_write WHERE user_id = %d", personID))
	if len(queued) != 0 {
		t.Errorf("the person's queue to Trakt = %v; want it empty: a carried mark sends nothing", queued)
	}
}
