// SPDX-License-Identifier: AGPL-3.0-or-later

package identify_test

import (
	"context"
	"errors"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/identify"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
)

const (
	nfoFilm      = "Metropolis (1927)/Metropolis (1927).mkv"
	nfoFilmNFO   = "Metropolis (1927)/movie.nfo"
	nfoOfFilm    = `<movie><title>Metropolis</title><year>1927</year><uniqueid type="tmdb">9019</uniqueid></movie>`
	nfoOfOther   = `<movie><title>Metropolis</title><year>1927</year><uniqueid type="tmdb">101</uniqueid></movie>`
	nfoByIMDb    = `<movie><title>Metropolis</title><year>1927</year><uniqueid type="imdb">tt0017136</uniqueid></movie>`
	nfoUnknown   = `<movie><title>Metropolis</title><year>1927</year><uniqueid type="tmdb">404</uniqueid></movie>`
	nfoNoIDs     = `<movie><title>Metropolis</title><year>1927</year></movie>`
	posterAtTMDB = "/metropolis-poster.jpg"
)

// metropolisWithImages is the film TMDB has, with a poster and a backdrop.
func metropolisWithImages() identify.Metadata {
	film := metropolis
	film.IDs = map[string]string{"imdb": "tt0017136"}
	film.Artwork = []identify.ImageRef{
		{Kind: library.ArtPoster, Ref: posterAtTMDB}, {Kind: library.ArtBackdrop, Ref: "/metropolis-backdrop.jpg"},
	}
	return film
}

// D849: a film its NFO identifies in a library of NFO files first, then TMDB, with no image beside
// it, is owed TMDB's images by the NFO's id; it keeps its NFO's details and its NFO match, and every
// later pass offers TMDB's images without asking again (a beta tester's film, 2026-12-25).
func TestMatch_AFilmItsNFOIdentifiedIsOwedItsProvidersImagesByTheNFOsID(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo_then_tmdb")
	lib.provider.Add(metropolisWithImages())
	report := lib.scan(videoRecord(nfoFilm), nfoRecord(nfoFilmNFO, nfoOfFilm))
	titleID := lib.titlesByPath()[nfoFilm].WorkID
	if !slices.Contains(report.AwaitingMatch, titleID) {
		t.Fatalf("awaiting %v; want the film, owed TMDB's images", report.AwaitingMatch)
	}
	var named []identify.NamedImages
	lib.pass.AfterPass(func(_ context.Context, report identify.Report) {
		named = append(named, report.NamedImages...)
	})
	if outcome := lib.matchFileTitle(nfoFilm); outcome != identify.OutcomeImagesFetched {
		t.Fatalf("outcome %s, want TMDB's images fetched", outcome)
	}
	if want := []string{"fetch 9019"}; !slices.Equal(lib.provider.Calls, want) {
		t.Errorf("calls %v, want %v: the NFO's id, no search", lib.provider.Calls, want)
	}
	if got := namedKinds(identify.Report{NamedImages: named}, "tmdb")[titleID]; !slices.Equal(got,
		[]string{library.ArtBackdrop, library.ArtPoster}) {
		t.Errorf("the fetch offered %v; want TMDB's poster and backdrop", got)
	}
	file := lib.titlesByPath()[nfoFilm]
	if got := namedKinds(report, "nfo")[titleID]; len(got) != 0 {
		t.Errorf("the NFO names %v; want none of its own", got)
	}
	if ptr.ValueOrZero(file.FollowedSource) != "nfo" {
		t.Errorf("the film follows %q; want its NFO still", ptr.ValueOrZero(file.FollowedSource))
	}

	report = lib.scan(videoRecord(nfoFilm), nfoRecord(nfoFilmNFO, nfoOfFilm))
	if slices.Contains(report.AwaitingMatch, titleID) {
		t.Errorf("the film is owed TMDB's images again once they are fetched")
	}
	bothKinds := []string{library.ArtBackdrop, library.ArtPoster}
	if got := namedKinds(report, "tmdb")[titleID]; !slices.Equal(got, bothKinds) {
		t.Errorf("the next pass offers %v of TMDB's; want its poster and backdrop, kept", got)
	}
	if len(lib.provider.Calls) != 1 {
		t.Errorf("calls %v; the pass asked TMDB again", lib.provider.Calls)
	}
}

func TestMatch_AFilmItsNFOIdentifiesByIMDbHasItsProvidersImages(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo_then_tmdb")
	lib.provider.Add(metropolisWithImages())
	lib.provider.TMDBIDsByOtherID["tt0017136"] = metropolis.ID
	lib.scan(videoRecord(nfoFilm), nfoRecord(nfoFilmNFO, nfoByIMDb))
	if outcome := lib.matchFileTitle(nfoFilm); outcome != identify.OutcomeImagesFetched {
		t.Fatalf("outcome %s, want TMDB's images fetched", outcome)
	}
	report := lib.scan(videoRecord(nfoFilm), nfoRecord(nfoFilmNFO, nfoByIMDb))
	titleID := lib.titlesByPath()[nfoFilm].WorkID
	bothKinds := []string{library.ArtBackdrop, library.ArtPoster}
	if got := namedKinds(report, "tmdb")[titleID]; !slices.Equal(got, bothKinds) {
		t.Errorf("the pass offers %v of TMDB's; want the work the NFO's IMDb id names", got)
	}
}

func TestMatch_AnNFOEditedToAnotherWorkHasItsImagesAskedForAgain(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo_then_tmdb")
	lib.provider.Add(metropolisWithImages())
	lib.provider.Add(theo)
	lib.scan(videoRecord(nfoFilm), nfoRecord(nfoFilmNFO, nfoOfFilm))
	lib.matchFileTitle(nfoFilm)
	report := lib.scan(videoRecord(nfoFilm), nfoRecord(nfoFilmNFO, nfoOfOther))
	titleID := lib.titlesByPath()[nfoFilm].WorkID
	if got := namedKinds(report, "tmdb")[titleID]; len(got) != 0 {
		t.Errorf("the pass offers %v of the work the NFO no longer names", got)
	}
	report = lib.scan(videoRecord(nfoFilm), nfoRecord(nfoFilmNFO, nfoOfOther))
	if !slices.Contains(report.AwaitingMatch, titleID) {
		t.Errorf("awaiting %v; want the film, owed the images of the work its NFO names now", report.AwaitingMatch)
	}
}

func TestMatch_AnNFOsIDTheProviderLacksIsTheFilmsOwnFailure(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo_then_tmdb")
	lib.scan(videoRecord(nfoFilm), nfoRecord(nfoFilmNFO, nfoUnknown))
	titleID := lib.titlesByPath()[nfoFilm].WorkID
	if _, err := lib.matcher.Match(t.Context(), titleID); !errors.Is(err, identify.ErrNoMatch) {
		t.Errorf("Match = %v, want ErrNoMatch, for the job to record as the film's own failure", err)
	}
}

func TestPass_NoProviderImagesAreOwedWithoutAnIDOrInALibraryOfNFOFilesAlone(t *testing.T) {
	t.Parallel()
	for _, each := range []struct{ source, body string }{
		{"nfo", nfoOfFilm},
		{"nfo_then_tmdb", nfoNoIDs},
	} {
		lib := newTestLibrary(t, "movie", each.source)
		lib.provider.Add(metropolisWithImages())
		report := lib.scan(videoRecord(nfoFilm), nfoRecord(nfoFilmNFO, each.body))
		if len(report.AwaitingMatch) != 0 {
			t.Errorf("%s library, NFO %s: awaiting %v; want nothing", each.source, each.body, report.AwaitingMatch)
		}
	}
}
