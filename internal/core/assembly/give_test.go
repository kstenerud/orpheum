// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import (
	"fmt"
	"log/slog"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/identify"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// D671 §8: the server's library admin service owes both libraries of a give their identification
// passes, which file what changed hands; libraryAdmin wires them to identify's owed passes.
func TestLibraryAdmin_AGiveOwesBothLibrariesTheirPasses(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	nodeID := librarytest.Node(t, database, "nas")
	films := librarytest.LibraryOn(t, database, nodeID,
		librarytest.Library{Name: "Films", Kind: "movie", MetadataSource: "nfo", Root: "/media/films"})
	kids := librarytest.LibraryOn(t, database, nodeID,
		librarytest.Library{Name: "Kids", Kind: "movie", MetadataSource: "nfo", Root: "/media/kids"})
	now := clocktest.NewFake(time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC))
	config := settingstest.Seeded(t, database)
	pass := identify.NewPass(database, now, slog.New(slog.DiscardHandler), nil, config)
	services := &Services{pass: pass}
	admin := services.libraryAdmin(Parts{Database: database, Clock: now, Settings: config})
	if err := admin.GiveRoot(t.Context(), films, "nas", "/media/films", kids); err != nil {
		t.Fatal(err)
	}
	if passed, err := pass.IdentifyOwed(t.Context()); err != nil || passed != 2 {
		t.Errorf("after a give the owed passes ran %d, %v; want both libraries'", passed, err)
	}
}

// D671 §7, §8: a folder given between two libraries of one kind keeps its video the same item: its
// match, the date it was added, each person's progress and their watched mark, after both libraries'
// passes file what changed hands.
func TestLibraryAdmin_AGiveBetweenLibrariesOfOneKindKeepsTheSameItem(t *testing.T) {
	t.Parallel()
	world := newJobsWorld(t, time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC))
	world.addFilms(1, 1)
	world.runDue() // TMDB matches it
	ids := storetest.QueryRaw(t, world.database.Path(), "SELECT file_id FROM place")
	if len(ids) != 1 {
		t.Fatalf("places = %v; want the film's one", ids)
	}
	fileID, err := strconv.ParseInt(ids[0], 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	alice := storetest.InsertUser(t, world.database, "alice", "admin")
	bob := storetest.InsertUser(t, world.database, "bob", "user")
	librarytest.Watch(t, world.database, librarytest.WatchSpec{
		UserID: alice, FileID: fileID, PositionMs: 2_000, ReadAtMs: 1_700_000_000_000,
	})
	librarytest.Watch(t, world.database, librarytest.WatchSpec{
		UserID: bob, FileID: fileID, PositionMs: 4_900, ReadAtMs: 1_700_000_000_000,
	})
	kept := func() []string {
		t.Helper()
		return storetest.QueryRaw(t, world.database.Path(), fmt.Sprintf(
			`SELECT item.id, item.added_at_ms, item.followed_source, item.followed_source_id,
			        item.identification_state,
			        (SELECT group_concat(user_id || ':' || position_ms) FROM play_position WHERE file_id = %[1]d),
			        (SELECT group_concat(user_id || ':' || COALESCE(watched_at_ms, 'no'))
			           FROM work_watched WHERE work_id = item.id)
			 FROM file_filing JOIN version ON version.id = file_filing.version_id
			 JOIN item ON item.id = version.work_id AND item.removed_at_ms IS NULL
			 WHERE file_filing.file_id = %[1]d`, fileID))
	}
	before := kept()
	if len(before) != 1 || !strings.Contains(before[0], "|tmdb|") {
		t.Fatalf("the film before the give is %v; want one item matched at TMDB", before)
	}
	kids := librarytest.LibraryOn(t, world.database, world.nodeID,
		librarytest.Library{Name: "Kids", Kind: "movie", MetadataSource: "tmdb", Root: "/kids"})
	services := &Services{pass: world.pass}
	admin := services.libraryAdmin(Parts{Database: world.database, Clock: world.clock, Settings: world.config})
	if err := admin.GiveRoot(t.Context(), world.libraryID, "local", "/media", kids); err != nil {
		t.Fatal(err)
	}
	for _, libraryID := range []int64{world.libraryID, kids} {
		if _, err := world.pass.IdentifyLibrary(t.Context(), libraryID); err != nil {
			t.Fatalf("library %d's pass: %v", libraryID, err)
		}
	}
	owners := storetest.QueryRaw(t, world.database.Path(), fmt.Sprintf(
		"SELECT library_id FROM library_place JOIN place ON place.id = library_place.place_id WHERE place.file_id = %d",
		fileID))
	if after := kept(); !slices.Equal(after, before) ||
		!slices.Equal(owners, []string{strconv.FormatInt(kids, 10)}) {
		t.Errorf("the film given to Kids (%d), owned by %v, is %v; want one item kept as it was, %v",
			kids, owners, after, before)
	}
}
