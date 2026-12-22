// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// soundOnly is observedRecord with no picture: a sound track and, when hasCover, a cover, which is a
// video stream that is no picture.
func soundOnly(path, content string, hasCover bool) nodeproto.ScanRecord {
	record := observedRecord(path, content)
	streams := []nodeproto.ProbeStream{{StreamIndex: 0, Kind: "audio", Codec: "aac"}}
	if hasCover {
		streams = append(streams, nodeproto.ProbeStream{
			StreamIndex: 1, Kind: "video", Codec: "mjpeg", Disposition: []string{"attached_pic"},
		})
	}
	record.Observed.Probe = nodeproto.Probe{Streams: streams}
	return record
}

// filingOf is a live place's filing and reason, its file's probe and streams kept, and the kinds of
// library that file it, as "filing|reason|probes|streams|filings".
func (world *harness) filingOf(path string) string {
	world.t.Helper()
	got := storetest.QueryRaw(world.t, world.database.Path(),
		"SELECT place.read_outcome, coalesce(place.filing_reason, ''), "+
			"(SELECT count(*) FROM file_probe WHERE file_probe.file_id = place.file_id), "+
			"(SELECT count(*) FROM stream WHERE stream.video_file = place.file_id), "+
			"(SELECT count(*) FROM file_filing WHERE file_filing.file_id = place.file_id) "+
			"FROM place WHERE place.removed_at_ms IS NULL AND place.path = '"+root+"/"+path+"'")
	if len(got) != 1 {
		world.t.Fatalf("the live places at %s = %v, want one", path, got)
	}
	return got[0]
}

// A file of a video's extension whose read finds no picture, sound alone or sound and a cover, is
// filed skipped for having none, as the problem the admin is shown, and is no video: nothing of its
// probe is kept and no kind of library files it, though its listing had it filed from its path. A
// file of an extension no library reads, an .mp3 among a film's extras, is skipped by its extension
// and never read (media-kinds-and-sets.md §11.2).
func TestIngest_AFileWithNoPictureIsFiledSoAndNoVideoAndOneOfNoVideosExtensionIsNeverRead(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	world.clock.Advance(time.Minute)
	all := []nodeproto.ScanRecord{
		{Type: nodeproto.RecordScanBegin, ScanBegin: &nodeproto.ScanBegin{
			RootPath: world.rootPath, FilesystemDevice: 7, IsMountPoint: true,
		}},
		listedDirectory("Arkon (1979)"),
		listedAt("Arkon (1979)/Arkon (1979).mkv", int64(len("arkon")), 40),
		listedDirectory("Arkon (1979)/extras"),
		listedAt("Arkon (1979)/extras/t.mp3", 5, 41),
		listedAt("s.mp4", int64(len("song")), 42),
		listedAt("u.m4v", int64(len("album")), 43),
		{Type: nodeproto.RecordScanComplete, ScanComplete: &nodeproto.ScanComplete{RootPath: world.rootPath}},
	}
	taken, err := world.ingester.TakeListing(t.Context(), world.nodeID, world.rootPath, wholeRoot, all, scanRules())
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"video Arkon (1979)/Arkon (1979).mkv", "video s.mp4", "video u.m4v"}
	got := examined(taken)
	slices.Sort(got)
	if !slices.Equal(got, want) {
		t.Fatalf("to read %v, want %v: the .mp3 is never read", got, want)
	}
	live := world.liveFilesByPath()
	err = world.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		for _, path := range []string{"s.mp4", "u.m4v"} {
			fileErr := FileAs(t.Context(), queries, live[root+"/"+path].ID, LibraryKindMovie, FilingUnidentified,
				notIdentifiedYet)
			if fileErr != nil {
				return fileErr
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	world.readThen(observedAt("Arkon (1979)/Arkon (1979).mkv", "arkon", 40),
		soundOnly("s.mp4", "song", false), soundOnly("u.m4v", "album", true))

	for path, want := range map[string]string{
		"Arkon (1979)/Arkon (1979).mkv": "read|" + notIdentifiedYet + "|1|2|0",
		"Arkon (1979)/extras/t.mp3":     "skipped|extension|0|0|0",
		"s.mp4":                         "skipped|noPicture|0|0|0",
		"u.m4v":                         "skipped|noPicture|0|0|0",
	} {
		if got := world.filingOf(path); got != want {
			t.Errorf("%s = %s, want %s", path, got, want)
		}
	}
}

// A film made of a file whose read then finds no picture leaves the shelf and search at that scan;
// the file read again with no picture stays so, what was kept of it as a video kept with its history,
// and the file that replaces it with a picture, or whose bytes later read with one, is a video as any
// new file is (media-kinds-and-sets.md §11.2).
func TestBrowse_AFilmOfAFileWithNoPictureLeavesTheShelfAndOneWithAPictureIsAVideo(t *testing.T) {
	t.Parallel()
	world := newShelf(t)
	world.scan([]nodeproto.ScanRecord{observedRecord("m.mkv", "m"), observedRecord("s.mp4", "song")}, true)
	world.fileAsFilm("Metropolis", "m.mkv")
	films := func() []string {
		t.Helper()
		page, err := world.browser.List(t.Context(), ListQuery{
			Reach: auth.EveryLibrary(), Kinds: []ListKind{ListFilms}, Sort: SortName, Limit: 10,
		})
		if err != nil {
			t.Fatal(err)
		}
		return entryNames(page)
	}
	if got := films(); !slices.Equal(got, []string{"Metropolis"}) {
		t.Fatalf("films = %v, want Metropolis", got)
	}
	before := world.liveFilesByPath()[root+"/m.mkv"].ID

	world.scan([]nodeproto.ScanRecord{soundOnly("m.mkv", "m", false), soundOnly("s.mp4", "song", true)}, true)
	if got := films(); len(got) != 0 {
		t.Errorf("films once its file has no picture = %v, want none", got)
	}
	if hits, err := world.browser.Search(t.Context(), auth.EveryLibrary(), "metropolis", 10); err != nil ||
		len(hits) != 0 {
		t.Errorf("Search(metropolis) once its file has no picture = %+v, %v; want nothing", hits, err)
	}
	world.scan([]nodeproto.ScanRecord{soundOnly("m.mkv", "m", false), soundOnly("s.mp4", "song", true)}, true)
	for _, path := range []string{"m.mkv", "s.mp4"} {
		if got := world.filingOf(path); got != "skipped|noPicture|1|2|0" {
			t.Errorf("%s read again with no picture = %s, want skipped for it, filed by no kind", path, got)
		}
	}

	world.scan([]nodeproto.ScanRecord{
		observedRecord("m.mkv", "m, with a picture"), observedRecord("s.mp4", "song"),
	}, true)
	live := world.liveFilesByPath()
	replaced, song := live[root+"/m.mkv"], live[root+"/s.mp4"]
	if replaced.ID == before || replaced.Filing != FilingVideo || *replaced.FilingReason != notIdentifiedYet {
		t.Errorf("the file replacing m.mkv = %+v, want a new video not identified yet (file %d kept its history)",
			replaced, before)
	}
	if song.Filing != FilingVideo || *song.FilingReason != notIdentifiedYet {
		t.Errorf("s.mp4 read with a picture = %+v, want a video not identified yet", song)
	}
}
