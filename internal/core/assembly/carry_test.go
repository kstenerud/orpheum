// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import (
	"fmt"
	"slices"
	"strconv"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// D671 §7: serve's identification pass carries what a person watched to a video filed anew by a
// library of another kind; newMetadataJobs wires playback's carrier into it.
func TestMetadataJobs_ThePassCarriesWhatWasWatchedToAVideoFiledAsAnotherKind(t *testing.T) {
	t.Parallel()
	world := newJobsWorld(t, time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC))
	world.addFilms(1, 1)
	ids := storetest.QueryRaw(t, world.database.Path(), "SELECT file_id FROM place")
	if len(ids) != 1 {
		t.Fatalf("places = %v; want the film's one", ids)
	}
	fileID, err := strconv.ParseInt(ids[0], 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	personID := storetest.InsertUser(t, world.database, "alice", "admin")
	librarytest.Watch(t, world.database, librarytest.WatchSpec{
		UserID: personID, FileID: fileID, PositionMs: 5_000, ReadAtMs: 1_700_000_000_000,
	})
	storetest.ExecRaw(t, world.database.Path(),
		fmt.Sprintf("UPDATE library_root SET retired_at_ms = 1 WHERE library_id = %d", world.libraryID))
	other := librarytest.LibraryOn(t, world.database, world.nodeID,
		librarytest.Library{Name: "Everything else", Kind: "other", MetadataSource: "nfo", Root: "/media"})
	if _, err := world.pass.IdentifyLibrary(t.Context(), other); err != nil {
		t.Fatal(err)
	}
	plays := storetest.QueryRaw(t, world.database.Path(), fmt.Sprintf(
		`SELECT work_play.how FROM work_play
		 JOIN version ON version.work_id = work_play.work_id
		 JOIN file_filing ON file_filing.version_id = version.id AND file_filing.library_kind = 'other'
		 WHERE file_filing.file_id = %d AND work_play.user_id = %d`, fileID, personID))
	if !slices.Equal(plays, []string{"carried"}) {
		t.Errorf("the other video's plays = %v; want the film's watch carried", plays)
	}
}
