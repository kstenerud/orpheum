// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// cancelledFiles is every file whose queued work the changes so far cancelled.
func (work *fakeWork) cancelledFiles() []int64 {
	var fileIDs []int64
	for _, retired := range work.cancelled {
		fileIDs = append(fileIDs, retired.FileIDs...)
	}
	return fileIDs
}

// requireUnownedRecord fails the test unless cache.db records as no library's the files recorded, and of
// them those kept is still kept at the moment asked.
func requireUnownedRecord(t *testing.T, cache *store.Cache, asked time.Time, recorded, kept []int64) {
	t.Helper()
	gotRecorded, err := cache.Read().ListUnownedFileRecords(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	gotKept, err := cache.Read().ListUnownedFilesNotYetEvictable(t.Context(), asked.UnixMilli())
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(gotRecorded, recorded) || !slices.Equal(gotKept, kept) {
		t.Errorf("recorded as no library's %v, kept at %v %v; want %v recorded and %v kept",
			gotRecorded, asked, gotKept, recorded, kept)
	}
}

// requireDone fails the test at once when a step it takes fails.
func requireDone(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

// unownedWorld is a shelf whose Films (1) holds In/i.mkv, which the library Shows owns from its own
// folder inside Films', and o.mkv, Films' alone; and a library Kids of Shows' kind elsewhere.
type unownedWorld struct {
	*shelf
	admin                  *Admin
	work                   *fakeWork
	cache                  *store.Cache
	shows, kids            int64
	innerFile, outerFile   int64
	innerRequest, kidsAsks CreateRequest
}

func newUnownedWorld(t *testing.T) *unownedWorld {
	t.Helper()
	world := &unownedWorld{shelf: newShelf(t), work: &fakeWork{}, cache: storetest.OpenCache(t)}
	world.scan([]nodeproto.ScanRecord{observedRecord("In/i.mkv", "i"), observedRecord("o.mkv", "o")}, true)
	nodes := &fakeNodes{id: world.nodeID, roots: []string{"/media"}}
	world.admin = NewAdmin(world.database, world.clock, nodes, nodes, retirementOf(world.work))
	world.admin.UseCache(world.cache)
	world.innerRequest = showsRequest("local", root+"/In")
	world.kidsAsks = showsRequest("local", "/media/kids")
	world.kidsAsks.Name = "Kids"
	var err error
	world.shows, err = world.admin.Create(t.Context(), world.innerRequest)
	requireDone(t, err)
	world.kids, err = world.admin.Create(t.Context(), world.kidsAsks)
	requireDone(t, err)
	for fileID, owners := range world.owners(t) {
		if _, isShows := owners[world.shows]; isShows {
			world.innerFile = fileID
		} else {
			world.outerFile = fileID
		}
	}
	return world
}

// D671 §9: a file one library leaves stays some library's when another, or an outer one, owns it:
// neither a folder given away nor an inner library removed cancels any work or records any file.
func TestUnowned_AFileAnotherLibraryOwnsIsNotUnowned(t *testing.T) {
	t.Parallel()
	world := newUnownedWorld(t)
	requireDone(t, world.admin.GiveRoot(t.Context(), world.shows, "local", root+"/In", world.kids))
	_, err := world.admin.Delete(t.Context(), world.kids)
	requireDone(t, err)
	if cancelled := world.work.cancelledFiles(); len(cancelled) != 0 {
		t.Errorf("cancelled %v as a folder was given and an inner library removed; want none", cancelled)
	}
	requireUnownedRecord(t, world.cache, world.clock.Now(), nil, nil)
}

// D671 §9: a file no library owns, its folder retired around an inner library's, keeps its rows and
// has its queued work cancelled at once; the record in cache.db keeps it a day from when it was last
// owned, a start with the record lost gives it a fresh day, and a library owning it again forgets it.
func TestUnowned_AFileNoLibraryOwnsHasItsWorkCancelledAndADayRecorded(t *testing.T) {
	t.Parallel()
	world := newUnownedWorld(t)
	outer := world.outerFile
	requireDone(t, world.admin.AddRoot(t.Context(), 1, "local", "/media/spare"))
	retiredAt := world.clock.Now()
	_, err := world.admin.RetireRoot(t.Context(), 1, "local", root)
	requireDone(t, err)
	if cancelled := world.work.cancelledFiles(); !slices.Equal(cancelled, []int64{outer}) {
		t.Errorf("cancelled %v as Films' folder was retired; want the file only it owned, %d (not %d)",
			cancelled, outer, world.innerFile)
	}
	aDay := retiredAt.Add(24 * time.Hour)
	requireUnownedRecord(t, world.cache, aDay.Add(-time.Millisecond), []int64{outer}, []int64{outer})
	requireUnownedRecord(t, world.cache, aDay, []int64{outer}, nil)
	unowned, err := world.database.Read().ListUnownedFiles(t.Context())
	if err != nil || !slices.Equal(unowned, []int64{outer}) {
		t.Errorf("files with a place no library owns = %v (%v); want %d's rows kept", unowned, err, outer)
	}

	// A start with the record lost, an hour on, gives it a fresh day.
	world.clock.Advance(time.Hour)
	fresh := storetest.OpenCache(t)
	world.admin.UseCache(fresh)
	requireDone(t, world.admin.RecordUnownedFiles(t.Context()))
	requireUnownedRecord(t, fresh, aDay, []int64{outer}, []int64{outer})

	// Owned again, it is forgotten.
	requireDone(t, world.admin.AddRoot(t.Context(), 1, "local", root))
	requireUnownedRecord(t, fresh, world.clock.Now(), nil, nil)
}

// D671 §9: a scan that places a file in a library, new, moved or brought back, brings cache.db's
// record of the files no library owns up to date, as a folder change does: a file recorded and
// owned again is forgotten. Here the record of a file Films owns is stale, as one left by a change
// whose record failed, and a scan adding a file to Films clears it.
func TestUnowned_AScanPlacingAFileInALibraryForgetsAFileOwnedAgain(t *testing.T) {
	t.Parallel()
	world := newUnownedWorld(t)
	world.ingester.UseCache(world.cache)
	stale := cachegen.RecordUnownedFileParams{FileID: world.outerFile, EvictableFrom: world.clock.Now().UnixMilli()}
	requireDone(t, world.cache.Write(t.Context(), func(queries *cachegen.Queries) error {
		return queries.RecordUnownedFile(t.Context(), stale)
	}))
	requireUnownedRecord(t, world.cache, world.clock.Now(), []int64{world.outerFile}, nil)
	world.scan([]nodeproto.ScanRecord{observedRecord("n.mkv", "n")}, false)
	requireUnownedRecord(t, world.cache, world.clock.Now(), nil, nil)
}
