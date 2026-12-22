// SPDX-License-Identifier: AGPL-3.0-or-later

package identify_test

import (
	"maps"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// alsoOver makes another library of kind over folder on the test library's node, and returns it.
func (lib *testLibrary) alsoOver(name, kind, folder string) int64 {
	lib.t.Helper()
	return librarytest.LibraryOn(lib.t, lib.database, lib.nodeID,
		librarytest.Library{Name: name, Kind: kind, MetadataSource: "nfo", Root: folder})
}

// passOf runs libraryID's identification pass.
func (lib *testLibrary) passOf(libraryID int64) {
	lib.t.Helper()
	if _, err := lib.pass.IdentifyLibrary(lib.t.Context(), libraryID); err != nil {
		lib.t.Fatal(err)
	}
}

// filings are how each kind of library filed the live videos: kind, filing, the title's kind and its
// name, one per filing.
func (lib *testLibrary) filings() []string {
	lib.t.Helper()
	return storetest.QueryRaw(lib.t, lib.database.Path(),
		`SELECT file_filing.library_kind, file_filing.filing, work.kind, coalesce(item_text.name, '')
		 FROM file_filing JOIN place ON place.id = file_filing.file_id AND place.removed_at_ms IS NULL
		 LEFT JOIN version ON version.id = file_filing.version_id
		 LEFT JOIN work ON work.id = version.work_id
		 LEFT JOIN item_text ON item_text.item_id = work.id AND item_text.is_original = 1
		 ORDER BY place.path, file_filing.library_kind`)
}

const metropolisNFO = `<movie><title>Metropolis</title><year>1927</year></movie>`

// D671 §1, §4: a place is the library's whose folder is deepest above it, of any kind. A film inside
// a films library's folder made another films library's is filed once, by the inner library, which
// lists it, and the outer lists it no more; a library of another kind over the folder above both
// gives it no item of its own (a copy elsewhere would, D671 §4).
func TestPass_ThePlaceIsTheInnerLibrarysAloneWhateverItsKind(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo")
	inner := lib.alsoOver("Metropolis alone", "movie", libraryRoot+"/Metropolis (1927)")
	other := lib.alsoOver("Everything", "other", "/media")
	lib.scan(nfoRecord("Metropolis (1927)/Metropolis (1927).nfo", metropolisNFO),
		videoRecord("Metropolis (1927)/Metropolis (1927).mkv"))
	lib.passOf(lib.libraryID)
	lib.passOf(inner)
	lib.passOf(other)
	want := []string{"movie|listed|movie|Metropolis"}
	if got := lib.filings(); !slices.Equal(got, want) {
		t.Errorf("the filings = %v; want the film once, and no other video: %v", got, want)
	}
	titles := storetest.QueryRaw(t, lib.database.Path(),
		"SELECT count(*) FROM work WHERE kind = 'movie'")
	if !slices.Equal(titles, []string{"1"}) {
		t.Errorf("films = %v; want one, which the inner library lists", titles)
	}
	for libraryID, wantListed := range map[int64]int{lib.libraryID: 0, inner: 1, other: 0} {
		rows, err := lib.database.Read().ListFileWorks(t.Context(), libraryID)
		if err != nil || len(rows) != wantListed || wantListed == 1 && titleName(rows[0]) != "Metropolis" {
			t.Errorf("library %d lists %+v, %v; want %d, Metropolis if one", libraryID, rows, err, wantListed)
		}
	}
}

// D671 §5: the library owning a place is the one whose NFO setting reads it. A film inside a library
// that reads NFO files, in a folder made a library that ignores them, is not named by its NFO: the
// inner library files it, by what it reads, and the outer's setting does not reach it.
func TestPass_ThePlaceIsReadByTheNFOSettingOfTheLibraryOwningIt(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo")
	inner := librarytest.LibraryOn(t, lib.database, lib.nodeID, librarytest.Library{
		Name: "Metropolis alone", Kind: "movie", MetadataSource: "tmdb", Root: libraryRoot + "/Metropolis (1927)",
	})
	lib.scan(nfoRecord("Metropolis (1927)/Metropolis (1927).nfo", metropolisWaveNFO),
		videoRecord("Metropolis (1927)/Metropolis (1927).mkv"))
	lib.passOf(lib.libraryID)
	lib.passOf(inner)
	filings := lib.filings()
	if len(filings) != 1 || strings.HasSuffix(filings[0], "|Metropolis Wave") {
		t.Errorf("the filings = %v; want the film once, not named by the NFO the inner library ignores", filings)
	}
}

// D363 §2, §8, §9; D664 §2: a file at two places whose NFO files disagree, each place scoring alike,
// is named by the NFO beside the place first in byte order, though the other was found first; the
// doctor lists the file at both places, and the item whose NFO files disagree.
func TestPass_OfTwoPlacesScoringAlikeThePathFirstInByteOrderSpeaks(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo")
	first, copied := "Z/Metropolis (1927).mkv", "A/Metropolis (1927).mkv" // the same length
	lib.atTwoPlaces(first, copied,
		nfoRecord("Z/Metropolis (1927).nfo", metropolisWaveNFO), nfoRecord("A/Metropolis (1927).nfo", metropolisNFO))
	if places := lib.livePlaces(); places[libraryRoot+"/"+first] >= places[libraryRoot+"/"+copied] {
		t.Fatalf("the places = %v; want the one in Z found first", places)
	}
	lib.passOf(lib.libraryID)
	if got, want := lib.filings(), []string{"movie|listed|movie|Metropolis"}; !slices.Equal(got, want) {
		t.Errorf("the filings = %v; want the file named by the NFO beside its place in A: %v", got, want)
	}
	admin := library.NewAdmin(lib.database, lib.clock, nil, nil, library.Retirement{Work: noWork{}})
	atPlaces, isMore, err := admin.FilesAtSeveralPlaces(t.Context())
	wantPaths := []string{libraryRoot + "/" + first, libraryRoot + "/" + copied} // the first found first
	if err != nil || isMore || len(atPlaces) != 1 || !slices.Equal(atPlaces[0].Paths, wantPaths) {
		t.Errorf("the files at several places = %+v, %v, %v; want the file at %v", atPlaces, isMore, err, wantPaths)
	}
	disagreeing, err := admin.ItemsWhoseNFOsDisagree(t.Context())
	if err != nil || len(disagreeing) != 1 || disagreeing[0].Name != "Metropolis" ||
		!slices.Equal(disagreeing[0].Paths, wantPaths) {
		t.Errorf("the items whose NFO files disagree = %+v, %v; want Metropolis, at %v", disagreeing, err, wantPaths)
	}
}

const metropolisWaveNFO = `<movie><title>Metropolis Wave</title><year>1927</year></movie>`

// namedMetropolisOnce is whether the filings are one, of a title named Metropolis.
func namedMetropolisOnce(filings []string) bool {
	return len(filings) == 1 && strings.HasSuffix(filings[0], "|Metropolis")
}

// D664 §2: of two places scoring alike whose paths differ in length, the shorter speaks, though it is
// last in byte order.
func TestPass_OfTwoPlacesScoringAlikeTheShorterPathSpeaks(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo")
	lib.atTwoPlaces("A longer/Metropolis (1927).mkv", "Z/Metropolis (1927).mkv",
		nfoRecord("A longer/Metropolis (1927).nfo", metropolisWaveNFO),
		nfoRecord("Z/Metropolis (1927).nfo", metropolisNFO))
	lib.passOf(lib.libraryID)
	if got := lib.filings(); !namedMetropolisOnce(got) {
		t.Errorf("the filings = %v; want the file named by the NFO beside its shorter place, Metropolis", got)
	}
}

// D664 §1: an NFO that names a provider's id outscores one that does not.
func TestPass_AnNFONamingAnIDOutscoresOneThatDoesNot(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo")
	lib.atTwoPlaces("A/Metropolis (1927).mkv", "B/Metropolis (1927).mkv",
		nfoRecord("A/Metropolis (1927).nfo", metropolisWaveNFO),
		nfoRecord("B/Metropolis (1927).nfo",
			`<movie><title>Metropolis</title><year>1927</year><uniqueid type="imdb">tt0017136</uniqueid></movie>`))
	lib.passOf(lib.libraryID)
	if got := lib.filings(); !namedMetropolisOnce(got) {
		t.Errorf("the filings = %v; want the file named by the NFO naming an id, Metropolis", got)
	}
}

// D664 §1: a name the library's kind reads whole outscores an image named for the video beside a name
// that is not whole.
func TestPass_ANameReadWholeOutscoresAnImage(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo")
	lib.atTwoPlaces("A/Sunrise.mkv", "B/Metropolis (1927).mkv", imageRecord("A/Sunrise-poster.jpg"))
	lib.passOf(lib.libraryID)
	if got := lib.filings(); !namedMetropolisOnce(got) {
		t.Errorf("the filings = %v; want the file named by its place whose name reads whole, Metropolis", got)
	}
}

// D664 §1: a film's own folder, named with its title and year, outscores a folder that says nothing.
func TestPass_AFilmsOwnFolderOutscoresAFolderThatSaysNothing(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo")
	lib.atTwoPlaces("A/Sunrise (1927).mkv", "Metropolis (1927)/Metropolis (1927).mkv")
	lib.passOf(lib.libraryID)
	if got := lib.filings(); !namedMetropolisOnce(got) {
		t.Errorf("the filings = %v; want the file named by its place in the film's own folder, Metropolis", got)
	}
}

// D664 §5: a place that makes the file a film's extra does not compete to name it, though its NFO
// would outscore the other.
func TestPass_APlaceThatMakesTheFileAnExtraDoesNotSpeak(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo")
	lib.atTwoPlaces("Metropolis (1927)/Trailers/Sunrise (1927).mkv", "Z/Metropolis (1927).mkv",
		nfoRecord("Metropolis (1927)/Trailers/Sunrise (1927).nfo", metropolisWaveNFO))
	lib.passOf(lib.libraryID)
	if got, want := lib.filings(), []string{"movie|unidentified|movie|Metropolis"}; !slices.Equal(got, want) {
		t.Errorf("the filings = %v; want the file a film of its own, named by its other place, which the "+
			"provider does not know: %v", got, want)
	}
}

// D664 §4: a video two libraries of a kind cover, each at a place of its own, is filed by the library
// covering the place that speaks for it, here the one with its NFO, though the other's folder is the
// shorter; the other's pass leaves it be.
func TestPass_TheLibraryCoveringThePlaceThatSpeaksFilesTheFile(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "other", "nfo")
	copies := lib.copiedIntoASiblingLibrary("other", nfoRecord(keptPlace+".nfo", metropolisNFO))
	lib.passOf(copies)
	lib.passOf(lib.libraryID)
	if got, want := lib.filings(), []string{"other|listed|other|Metropolis"}; !slices.Equal(got, want) {
		t.Errorf("the filings = %v; want the file named by the NFO beside the place that speaks: %v", got, want)
	}
	got, want := lib.filingLibraries("other"), []string{strconv.FormatInt(lib.libraryID, 10)}
	if !slices.Equal(got, want) {
		t.Errorf("the filing library = %v; want %v, which covers the place with the NFO", got, want)
	}
}

// D664 §4, §6: an NFO added beside a video's other place makes that place speak at the next pass, and
// the library covering it adopts the title, which keeps its id.
func TestPass_AnNFOAddedBesideTheOtherPlaceMovesTheFilingToItsLibrary(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "other", "nfo")
	copies := lib.copiedIntoASiblingLibrary("other")
	lib.passOf(lib.libraryID)
	lib.passOf(copies)
	got, want := lib.filingLibraries("other"), []string{strconv.FormatInt(lib.libraryID, 10)}
	if !slices.Equal(got, want) {
		t.Fatalf("the filing library = %v; want %v, whose place's path is the shorter", got, want)
	}
	titleIDs := storetest.QueryRaw(t, lib.database.Path(), "SELECT id FROM item WHERE kind = 'other'")

	copiedName := strings.TrimPrefix(copiedPlace, "Z/")
	lib.rescanAt(libraryRoot+"/Z", videoMoved(keptPlace+".mkv", copiedName+".mkv"),
		nfoRecord(copiedName+".nfo", metropolisNFO))

	lib.passOf(copies)
	lib.passOf(lib.libraryID)
	if got, want := lib.filingLibraries("other"), []string{strconv.FormatInt(copies, 10)}; !slices.Equal(got, want) {
		t.Errorf("the filing library = %v; want the copies' library %v, whose place now has an NFO", got, want)
	}
	if after := storetest.QueryRaw(t, lib.database.Path(), "SELECT id FROM item WHERE kind = 'other'"); !slices.Equal(
		after, titleIDs) {
		t.Errorf("the titles = %v; want the one before, %v, adopted", after, titleIDs)
	}
	if got, want := lib.filings(), []string{"other|listed|other|Metropolis"}; !slices.Equal(got, want) {
		t.Errorf("the filings = %v; want the file named by the NFO now beside it: %v", got, want)
	}
}

// D664 §1, §3: an NFO scores nothing in a library set to ignore NFO files (D183 §2), so an image
// beside the other place outscores it; that place's library files the video, and takes the NFO the
// place lacks from the place that has one.
func TestPass_AnNFOInALibraryIgnoringThemScoresNothing(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "tmdb")
	copies := lib.copiedIntoASiblingLibrary("movie", nfoRecord(keptPlace+".nfo", metropolisNFO),
		imageRecord(copiedPlace+"-poster.jpg"))
	lib.passOf(lib.libraryID)
	lib.passOf(copies)
	if got, want := lib.filingLibraries("movie"), []string{strconv.FormatInt(copies, 10)}; !slices.Equal(got, want) {
		t.Errorf("the filing library = %v; want the copies' library %v, whose place has an image", got, want)
	}
	if got, want := lib.filings(), []string{"movie|listed|movie|Metropolis"}; !slices.Equal(got, want) {
		t.Errorf("the filings = %v; want the file named by the NFO beside its other place: %v", got, want)
	}
}

// filingLibraries are the libraries filing the live titles of kind.
func (lib *testLibrary) filingLibraries(kind string) []string {
	lib.t.Helper()
	return storetest.QueryRaw(lib.t, lib.database.Path(),
		"SELECT filing_library_id FROM item WHERE kind = '"+kind+"' AND removed_at_ms IS NULL")
}

// twoPlaces are the records of a video at first and at copied.
func twoPlaces(first, copied string) []nodeproto.ScanRecord {
	return []nodeproto.ScanRecord{videoRecord(first), videoMoved(first, copied)}
}

// atTwoPlaces scans a video at first, and then the same file at first and at copied, with what lies
// beside them: one file at two places. Runs no pass after the second scan.
func (lib *testLibrary) atTwoPlaces(first, copied string, beside ...nodeproto.ScanRecord) {
	lib.t.Helper()
	lib.scan(videoRecord(first))
	lib.rescanAt(lib.rootPath, append(twoPlaces(first, copied), beside...)...)
	paths := lib.livePlaces()
	firstID, copyID := paths[libraryRoot+"/"+first], paths[libraryRoot+"/"+copied]
	storetest.ExecRaw(lib.t, lib.database.Path(),
		"DELETE FROM file_filing WHERE file_id = "+strconv.FormatInt(copyID, 10),
		"UPDATE place SET file_id = "+strconv.FormatInt(firstID, 10)+" WHERE id = "+strconv.FormatInt(copyID, 10),
		"DELETE FROM stream WHERE video_file = "+strconv.FormatInt(copyID, 10),
		"DELETE FROM file_probe WHERE file_id = "+strconv.FormatInt(copyID, 10),
		"DELETE FROM whole_file_hash WHERE file_id = "+strconv.FormatInt(copyID, 10),
		"DELETE FROM file WHERE id = "+strconv.FormatInt(copyID, 10))
}

// rescanAt ingests a complete scan of the folder root, of records. Runs no pass.
func (lib *testLibrary) rescanAt(root string, records ...nodeproto.ScanRecord) {
	lib.t.Helper()
	lib.clock.Advance(time.Minute)
	all := librarytest.Scan(nodeproto.ScanBegin{RootPath: root}, records, true)
	if err := lib.ingester.IngestScan(lib.t.Context(), lib.nodeID, root, all); err != nil {
		lib.t.Fatal(err)
	}
}

// The places of copiedIntoASiblingLibrary's video, without their extension.
const (
	keptPlace   = "Kept longer/Metropolis"
	copiedPlace = "Z/Metropolis reel (1927-01-10)"
)

// copiedIntoASiblingLibrary scans a video in the folder "Kept longer" and a copy of it in the folder
// "Z", with what lies beside them; makes the test library's folder "Kept longer" alone and adds
// another library of kind over "Z". In a library of other videos no name scores, so with
// nothing beside either the place in "Kept longer", its path the shorter, speaks (D664 §1, §2).
// Returns the other library's id.
func (lib *testLibrary) copiedIntoASiblingLibrary(kind string, beside ...nodeproto.ScanRecord) int64 {
	lib.t.Helper()
	lib.atTwoPlaces(keptPlace+".mkv", copiedPlace+".mkv", beside...)
	// The test library's folder becomes the first place's alone.
	storetest.ExecRaw(lib.t, lib.database.Path(), "UPDATE library_root SET node_path = node_path || '/Kept longer'")
	return lib.alsoOver("Copies", kind, libraryRoot+"/Z")
}

// D664 §3: a video two libraries cover is filed by the one covering the place that speaks for it, and
// the poster named for it beside its other place, in the other library's folder, is its poster, which
// the place that speaks lacks (the owner's library, 2026-12-10: such a video showed a frame of itself).
func TestPass_AnImageBesideAPlaceInAnotherLibrarysFolderIsTheVideos(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "other", "nfo")
	copies := lib.copiedIntoASiblingLibrary("other", imageRecord(keptPlace+"-poster.jpg"),
		nfoRecord(copiedPlace+".nfo", metropolisNFO))
	report, err := lib.pass.IdentifyLibrary(t.Context(), copies)
	if err != nil {
		t.Fatal(err)
	}
	found := localKinds(report)
	if len(found) != 1 || !slices.Equal(slices.Concat(slices.Collect(maps.Values(found))...), []string{"poster"}) {
		t.Errorf("the images found beside the copies' library's media = %v; want the video's poster", found)
	}
}

// livePlaces are the live places' ids by path.
func (lib *testLibrary) livePlaces() map[string]int64 {
	lib.t.Helper()
	rows, err := lib.database.Read().ListLiveFilesByNode(lib.t.Context(), lib.nodeID)
	if err != nil {
		lib.t.Fatal(err)
	}
	byPath := map[string]int64{}
	for _, row := range rows {
		byPath[row.Path] = row.ID
	}
	return byPath
}
