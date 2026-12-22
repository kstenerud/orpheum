// SPDX-License-Identifier: AGPL-3.0-or-later

package artwork

import (
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/jobs/jobstest"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// insert adds rows to the bench item's artwork, as stored or refused images.
func (bench *bench) insert(t *testing.T, rows ...sqlcgen.InsertArtworkParams) {
	t.Helper()
	for _, row := range rows {
		row.ItemID = bench.itemID
		err := bench.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
			_, err := queries.InsertArtwork(t.Context(), row)
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
	}
}

// liveImages are the bench item's live artwork, as "kind source", sorted.
func (bench *bench) liveImages(t *testing.T) []string {
	t.Helper()
	var live []string
	for _, row := range bench.rows(t) {
		live = append(live, row.Kind+" "+row.Source)
	}
	slices.Sort(live)
	return live
}

// queuedRefs are the refs each queued make_artwork_sizes job names, by its source.
func queuedRefs(t *testing.T, queue *jobstest.Queue) map[string][]Ref {
	t.Helper()
	refs := map[string][]Ref{}
	for _, job := range *queue {
		var args artworkJobArgs
		if err := json.Unmarshal([]byte(job.ArgsJSON), &args); err != nil {
			t.Fatal(err)
		}
		refs[args.ArtworkSource] = append(refs[args.ArtworkSource], args.Refs...)
	}
	return refs
}

func TestTake_QueuesOnlyTheImagesTheItemDoesNotHold(t *testing.T) {
	t.Parallel()
	bench := newBench(t, fakeFetcher{})
	queue := &jobstest.Queue{}
	bench.service.parts.Queue = queue
	poster := Ref{Kind: library.ArtPoster, SourceRef: "/metropolis-poster.jpg"}
	backdrop := Ref{Kind: library.ArtBackdrop, SourceRef: "/metropolis-back.jpg"}
	named := Found{Named: []ItemImages{{ItemID: bench.itemID, Source: "tmdb", Refs: []Ref{poster, backdrop}}}}
	bench.service.Take(t.Context(), named)
	if got := queuedRefs(t, queue)["tmdb"]; !slices.Equal(got, []Ref{poster, backdrop}) {
		t.Fatalf("queued %+v; want the film's poster and backdrop", got)
	}
	// The poster is stored; the backdrop was refused by the node, and is held with no hash.
	bench.insert(t,
		sqlcgen.InsertArtworkParams{
			Kind: library.ArtPoster, Source: "tmdb", SourceRef: &poster.SourceRef, SourceSha256: []byte{1},
		},
		sqlcgen.InsertArtworkParams{Kind: library.ArtBackdrop, Source: "tmdb", SourceRef: &backdrop.SourceRef},
	)
	*queue = nil
	bench.service.Take(t.Context(), named)
	if len(*queue) != 0 {
		t.Errorf("queued %+v once both are held; want nothing", *queue)
	}
	// The provider changed its poster: the new one is owed.
	changed := Ref{Kind: library.ArtPoster, SourceRef: "/metropolis-poster-2.jpg"}
	bench.service.Take(t.Context(),
		Found{Named: []ItemImages{{ItemID: bench.itemID, Source: "tmdb", Refs: []Ref{changed, backdrop}}}})
	if got := queuedRefs(t, queue)["tmdb"]; !slices.Equal(got, []Ref{changed}) {
		t.Errorf("queued %+v after the provider changed its poster; want only the new poster", got)
	}
}

func TestTake_ARematchRetiresTheEarlierWorksImagesTheNewOneLacks(t *testing.T) {
	t.Parallel()
	bench := newBench(t, fakeFetcher{})
	// Metropolis's poster and backdrop are stored, and a person chose a backdrop of their own.
	bench.insert(t,
		sqlcgen.InsertArtworkParams{
			Kind: library.ArtPoster, Source: "tmdb", SourceRef: new("/metropolis-poster.jpg"), SourceSha256: []byte{1},
		},
		sqlcgen.InsertArtworkParams{
			Kind: library.ArtBackdrop, Source: "tmdb", SourceRef: new("/metropolis-back.jpg"), SourceSha256: []byte{2},
		},
		sqlcgen.InsertArtworkParams{Kind: library.ArtBackdrop, Source: "user", SourceSha256: []byte{3}},
	)
	storetest.ExecRaw(t, bench.database.Path(), "UPDATE artwork SET is_chosen = 1 WHERE source = 'user'")
	leon := ItemImages{
		ItemID: bench.itemID, Source: "tmdb", Refs: []Ref{{Kind: library.ArtPoster, SourceRef: "/leon-poster.jpg"}},
	}
	bench.service.Take(t.Context(), Found{Rematched: []ItemImages{leon}, Named: []ItemImages{leon}})
	if live, want := bench.liveImages(t), []string{"backdrop user"}; !slices.Equal(live, want) {
		t.Errorf("after the rematch: %v live, want %v: none of Metropolis's images, the person's kept (D223 §9)",
			live, want)
	}
}

func TestTake_AnImageNoLongerBesideTheMediaIsRetired(t *testing.T) {
	t.Parallel()
	bench := newBench(t, fakeFetcher{})
	queue := &jobstest.Queue{}
	bench.service.parts.Queue = queue
	_, libraryID := librarytest.NodeWithLibrary(t, bench.database,
		librarytest.Library{Name: "L", Kind: "movie", MetadataSource: "nfo", Root: "/m"})
	storetest.ExecRaw(t, bench.database.Path(),
		fmt.Sprintf("UPDATE item SET filing_library_id = %d WHERE id = %d", libraryID, bench.itemID))
	poster := LocalImage{ItemID: bench.itemID, Kind: library.ArtPoster, FileID: 40, SizeBytes: 100, ModifiedAtMs: 7}
	found := Found{BesideTheMedia: &LocalImages{LibraryID: libraryID, Images: []LocalImage{poster}}}
	bench.service.Take(t.Context(), found)
	want := []Ref{{Kind: library.ArtPoster, SourceRef: "file:40:100:7"}}
	if got := queuedRefs(t, queue)[SourceLocal]; !slices.Equal(got, want) {
		t.Fatalf("queued %+v; want the poster beside the film, named by its file, size and time", got)
	}
	// The poster was stored, as the make_artwork_sizes job would have, and a person chose a backdrop.
	bench.insert(t,
		sqlcgen.InsertArtworkParams{
			Kind: library.ArtPoster, Source: SourceLocal, SourceRef: &want[0].SourceRef, SourceSha256: []byte{1},
		},
		sqlcgen.InsertArtworkParams{
			Kind: library.ArtBackdrop, Source: SourceLocal, SourceRef: new("file:41:1:1"), SourceSha256: []byte{2},
		},
	)
	storetest.ExecRaw(t, bench.database.Path(), "UPDATE artwork SET is_chosen = 1 WHERE kind = 'backdrop'")
	bench.service.Take(t.Context(), found)
	if live, want := bench.liveImages(t), []string{"backdrop local", "poster local"}; !slices.Equal(live, want) {
		t.Errorf("with the poster still beside the film: %v live, want %v", live, want)
	}
	bench.service.Take(t.Context(), Found{BesideTheMedia: &LocalImages{LibraryID: libraryID}}) // poster.jpg deleted
	if live, want := bench.liveImages(t), []string{"backdrop local"}; !slices.Equal(live, want) {
		t.Errorf("with poster.jpg gone: %v live, want %v: the person's choice, the poster retired", live, want)
	}
}

// inLibrary puts the bench item in a new library taking its data as metadataSource, with a node
// holding its root at /m, and returns the node and library.
func (bench *bench) inLibrary(t *testing.T, metadataSource string) (nodeID, libraryID int64) {
	t.Helper()
	nodeID, libraryID = librarytest.NodeWithLibrary(t, bench.database,
		librarytest.Library{Name: "L", Kind: "movie", MetadataSource: metadataSource, Root: "/m"})
	storetest.ExecRaw(t, bench.database.Path(),
		fmt.Sprintf("UPDATE item SET filing_library_id = %d WHERE id = %d", libraryID, bench.itemID))
	return nodeID, libraryID
}

func TestTake_InALibraryThatShowsTheMediasOwnImagesAProvidersOfAKindBesideItIsNotOwed(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		metadataSource string
		want           []Ref
	}{
		{"nfo_then_tmdb", []Ref{{Kind: library.ArtBackdrop, SourceRef: "/back.jpg"}}},
		{"tmdb", []Ref{
			{Kind: library.ArtPoster, SourceRef: "/poster.jpg"}, {Kind: library.ArtBackdrop, SourceRef: "/back.jpg"},
		}},
	} {
		t.Run(tc.metadataSource, func(t *testing.T) {
			t.Parallel()
			bench := newBench(t, fakeFetcher{})
			queue := &jobstest.Queue{}
			bench.service.parts.Queue = queue
			_, libraryID := bench.inLibrary(t, tc.metadataSource)
			poster := LocalImage{
				ItemID: bench.itemID, Kind: library.ArtPoster, FileID: 40, SizeBytes: 1, ModifiedAtMs: 1,
			}
			beside := &LocalImages{LibraryID: libraryID, Images: []LocalImage{poster}}
			named := []ItemImages{{ItemID: bench.itemID, Source: "tmdb", Refs: []Ref{
				{Kind: library.ArtPoster, SourceRef: "/poster.jpg"},
				{Kind: library.ArtBackdrop, SourceRef: "/back.jpg"},
			}}}
			// A pass finds the poster beside the film, and TMDB's poster and backdrop named.
			bench.service.Take(t.Context(), Found{BesideTheMedia: beside, Named: named})
			if got := queuedRefs(t, queue)["tmdb"]; !slices.Equal(got, tc.want) {
				t.Errorf("after a pass, TMDB images owed %+v, want %+v: a poster that would never show is not "+
					"fetched (D215)", got, tc.want)
			}
			// A match names them again, and finds no image beside the film of its own.
			*queue = nil
			bench.service.Take(t.Context(), Found{Named: named})
			if got := queuedRefs(t, queue)["tmdb"]; !slices.Equal(got, tc.want) {
				t.Errorf("after a match, TMDB images owed %+v, want %+v", got, tc.want)
			}
		})
	}
}

func TestTake_ARefusedImageBesideTheMediaIsOwedAgainOnceAScanHasSeenItsFile(t *testing.T) {
	t.Parallel()
	bench := newBench(t, fakeFetcher{})
	queue := &jobstest.Queue{}
	bench.service.parts.Queue = queue
	nodeID, libraryID := bench.inLibrary(t, "nfo")
	librarytest.File(t, bench.database, librarytest.FileSpec{
		ID: 40, LibraryID: libraryID, NodeID: nodeID, Path: "/m/Film/poster.jpg",
		Filing: "attached", FirstSeenAtMs: 1, LastSeenAtMs: 1000,
	})
	poster := LocalImage{ItemID: bench.itemID, Kind: library.ArtPoster, FileID: 40, SizeBytes: 1, ModifiedAtMs: 1}
	ref := localRef(poster)
	// The node could not read it at 2000: its disk was away, though no scan had found so yet.
	bench.insert(t, sqlcgen.InsertArtworkParams{
		Kind: library.ArtPoster, Source: SourceLocal, SourceRef: &ref, RefusedAtMs: new(int64(2000)),
		Refusal: new("the node refused it: no such file"),
	})
	found := Found{BesideTheMedia: &LocalImages{LibraryID: libraryID, Images: []LocalImage{poster}}}
	bench.service.Take(t.Context(), found)
	if len(*queue) != 0 {
		t.Fatalf("queued %+v; want the refusal held until a scan sees the file again", *queue)
	}
	storetest.ExecRaw(t, bench.database.Path(), "UPDATE place SET last_seen_at_ms = 3000 WHERE id = 40")
	bench.service.Take(t.Context(), found)
	if got := queuedRefs(t, queue)[SourceLocal]; !slices.Equal(got, []Ref{{Kind: library.ArtPoster, SourceRef: ref}}) {
		t.Errorf("queued %+v once a scan saw the file again; want the poster asked for once more (G9)", got)
	}
	if rows := bench.rows(t); len(rows) != 0 {
		t.Errorf("rows %+v; want the stale refusal retired", rows)
	}
}

func TestRecordFailure_AnArtworkJobThatGaveUpHoldsItsImagesAsRefusedWithWhy(t *testing.T) {
	t.Parallel()
	bench := newBench(t, fakeFetcher{})
	stored := Ref{Kind: library.ArtPoster, SourceRef: "/poster.jpg"}
	failed := Ref{Kind: library.ArtBackdrop, SourceRef: "/back.jpg"}
	bench.insert(t, sqlcgen.InsertArtworkParams{
		Kind: stored.Kind, Source: "tmdb", SourceRef: &stored.SourceRef, SourceSha256: []byte{1},
	})
	if err := bench.service.RecordFailure(t.Context(), bench.job(stored, failed), "status 500"); err != nil {
		t.Fatal(err)
	}
	rows := bench.rows(t)
	var refused []sqlcgen.ListLiveArtworkRow
	for _, row := range rows {
		if row.SourceSha256 == nil {
			refused = append(refused, row)
		}
	}
	if len(rows) != 2 || len(refused) != 1 || refused[0].Kind != library.ArtBackdrop ||
		refused[0].RefusedAtMs == nil || *refused[0].RefusedAtMs != bench.clock.Now().UnixMilli() {
		t.Errorf("rows %+v; want the backdrop held as refused, when it was given up (D231 section 10)", rows)
	}
}

func TestTake_ASeasonsPosterIsOwedByItsSeasonApartFromItsSeriesOwn(t *testing.T) {
	t.Parallel()
	bench := newBench(t, fakeFetcher{})
	bench.becomeSeries(t)
	bench.season(t, 0)
	bench.season(t, 1)
	queue := &jobstest.Queue{}
	bench.service.parts.Queue = queue
	// TMDB often names one image as the series' poster and its first season's: each is owed apart.
	bench.insert(t, sqlcgen.InsertArtworkParams{
		Kind: library.ArtPoster, Source: "tmdb", SourceRef: new("/f.jpg"), SourceSha256: []byte{1},
	})
	own := Ref{Kind: library.ArtPoster, SourceRef: "/f.jpg"}
	first := Ref{Kind: library.ArtPoster, GroupNumber: new(int64(1)), SourceRef: "/f.jpg"}
	specials := Ref{Kind: library.ArtPoster, GroupNumber: new(int64(0)), SourceRef: "/s0.jpg"}
	named := Found{Named: []ItemImages{{ItemID: bench.itemID, Source: "tmdb", Refs: []Ref{own, first, specials}}}}
	bench.service.Take(t.Context(), named)
	if got := seasonsOf(queuedRefs(t, queue)["tmdb"]); !slices.Equal(got, []string{"1 /f.jpg", "0 /s0.jpg"}) {
		t.Fatalf("queued %v; want both seasons' posters, the series' own held (D379)", got)
	}
	// Season 1's poster is stored: only the specials' is owed.
	bench.insert(t, sqlcgen.InsertArtworkParams{
		Kind: library.ArtPoster, GrpID: bench.season(t, 1), Source: "tmdb", SourceRef: new("/f.jpg"),
		SourceSha256: []byte{1},
	})
	*queue = nil
	bench.service.Take(t.Context(), named)
	if got := seasonsOf(queuedRefs(t, queue)["tmdb"]); !slices.Equal(got, []string{"0 /s0.jpg"}) {
		t.Errorf("queued %v once season 1's is held; want only the specials'", got)
	}
}

func TestTake_ASeasonsPosterIsOwedWhereTheSeriesShowsAPosterBesideItsMedia(t *testing.T) {
	t.Parallel()
	bench := newBench(t, fakeFetcher{})
	bench.becomeSeries(t)
	bench.season(t, 2)
	queue := &jobstest.Queue{}
	bench.service.parts.Queue = queue
	_, libraryID := bench.inLibrary(t, "nfo_then_tmdb")
	poster := LocalImage{ItemID: bench.itemID, Kind: library.ArtPoster, FileID: 40, SizeBytes: 1, ModifiedAtMs: 1}
	named := []ItemImages{{ItemID: bench.itemID, Source: "tmdb", Refs: []Ref{
		{Kind: library.ArtPoster, SourceRef: "/poster.jpg"},
		{Kind: library.ArtPoster, GroupNumber: new(int64(2)), SourceRef: "/s2.jpg"},
	}}}
	bench.service.Take(t.Context(), Found{
		BesideTheMedia: &LocalImages{LibraryID: libraryID, Images: []LocalImage{poster}}, Named: named,
	})
	if got := seasonsOf(queuedRefs(t, queue)["tmdb"]); !slices.Equal(got, []string{"2 /s2.jpg"}) {
		t.Errorf("TMDB images owed %v; want season 2's poster: no image beside the media is a season's", got)
	}
}

// A season's poster whose season its series has no group for could not be recorded (identify
// makes the groups, D426 section 5), so it is not owed: were it, each pass would fetch and encode it
// again. Once identify makes the group, it is owed.
func TestTake_ASeasonsPosterWhoseSeasonHasNoGroupIsNotFetchedEachPass(t *testing.T) {
	t.Parallel()
	bench := newBench(t, fakeFetcher{})
	bench.becomeSeries(t)
	queue := &jobstest.Queue{}
	bench.service.parts.Queue = queue
	provider := &failingFetcher{err: ErrNoImage}
	bench.service.parts.Fetchers["tmdb"] = provider
	third := Ref{Kind: library.ArtPoster, GroupNumber: new(int64(3)), SourceRef: "/s3.jpg"}
	named := Found{Named: []ItemImages{{ItemID: bench.itemID, Source: "tmdb", Refs: []Ref{third}}}}
	pass := func() {
		t.Helper()
		*queue = nil
		bench.service.Take(t.Context(), named)
		for index, request := range *queue {
			job := jobs.Job{
				ID: int64(index + 1), Kind: request.Kind, Target: request.Target, ArgsJSON: request.ArgsJSON,
			}
			if err := bench.run(t, job); err != nil {
				t.Fatal(err)
			}
		}
	}
	pass()
	pass()
	if provider.callCount != 0 {
		t.Errorf("TMDB asked %d times over two passes; want none, season 3 having no group", provider.callCount)
	}
	bench.season(t, 3)
	pass()
	if provider.callCount != 1 {
		t.Errorf("TMDB asked %d times once season 3 has its group; want its poster fetched once", provider.callCount)
	}
}

// seasonsOf names each ref by its season, "own" for an item's own image, and its source's reference.
func seasonsOf(refs []Ref) []string {
	var named []string
	for _, ref := range refs {
		season := "own"
		if ref.GroupNumber != nil {
			season = strconv.FormatInt(*ref.GroupNumber, 10)
		}
		named = append(named, season+" "+ref.SourceRef)
	}
	return named
}

// A rescan that discards what was made retires every image of an item, a provider's, a frame still,
// one beside the media, as never stored, so each is fetched or made again; the one a person chose
// stays (D535 §6, D357 §3).
func TestDiscardImages_RetiresEveryImageButAPersonsChoice(t *testing.T) {
	t.Parallel()
	bench := newBench(t, fakeFetcher{})
	bench.insert(t,
		sqlcgen.InsertArtworkParams{
			Kind: library.ArtPoster, Source: "tmdb", SourceRef: new("/p.jpg"), SourceSha256: []byte{1},
		},
		sqlcgen.InsertArtworkParams{Kind: library.ArtBackdrop, Source: "frame", SourceSha256: []byte{2}},
		sqlcgen.InsertArtworkParams{Kind: library.ArtBackdrop, Source: "user", SourceSha256: []byte{3}},
	)
	storetest.ExecRaw(t, bench.database.Path(), "UPDATE artwork SET is_chosen = 1 WHERE source = 'user'")
	if err := bench.service.DiscardImages(t.Context(), bench.itemID); err != nil {
		t.Fatal(err)
	}
	if live, want := bench.liveImages(t), []string{"backdrop user"}; !slices.Equal(live, want) {
		t.Errorf("after the discard: %v live, want %v: every image thrown out but the person's choice", live, want)
	}
}
