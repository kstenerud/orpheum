// SPDX-License-Identifier: AGPL-3.0-or-later

package identify

import (
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/textindex"
)

// pathSeeds are names from the corpus tests: films, episodes, ids in the name, scripts other than
// Latin, and the shapes a series library holds.
func pathSeeds() []string {
	return []string{
		"The Gold Rush (1925)/The Gold Rush (1925).mkv", "The.Gold.Rush.1925.1080p.BluRay.x264-GROUP.mkv",
		"Metropolis (1927)/movie.mkv", "1917.2019.1080p.mkv", "Metropolis [tt0234567].mkv",
		"[KESTREL.EX] Movie Name (2019) 1080p.mkv", "the ledger room s2 ep3 FINAL.mp4",
		"Lockfast (1989) SE7 - EP5.mkv", "Show Season 2 Episode 5.mkv", "Show S01E02-E03.mkv",
		"Show/Season 01/Show 1x02.mkv", "Show/Specials/Show - 01 - Its Name.mkv", "Metropolis-trailer.mkv",
		"Metropolis {tmdb-4801}.mkv", "Show (2024)/Season 2/Episode 5/movie.mkv", "",
	}
}

// Whatever a path is, ParsePath and ParseEpisodePath read it the same each time and never panic: a
// kind they know, no negative number, and a multi-episode file's last episode after its first.
func FuzzParsePath(f *testing.F) {
	for _, seed := range pathSeeds() {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, relative string) {
		for name, parse := range map[string]func(string) ParsedPath{
			"ParsePath": ParsePath, "ParseEpisodePath": ParseEpisodePath,
		} {
			parsed := parse(relative)
			if again := parse(relative); !reflect.DeepEqual(again, parsed) {
				t.Fatalf("%s(%q) = %+v, then %+v", name, relative, parsed, again)
			}
			if !slices.Contains([]string{"", KindMovie, "episode"}, parsed.Kind) {
				t.Errorf("%s(%q): the kind %q", name, relative, parsed.Kind)
			}
			if parsed.Year < 0 || parsed.Season < 0 || parsed.Episode < 0 || parsed.EpisodeEnd < 0 {
				t.Errorf("%s(%q) = %+v: a negative number", name, relative, parsed)
			}
			if parsed.EpisodeEnd != 0 && parsed.EpisodeEnd < parsed.Episode {
				t.Errorf("%s(%q) = %+v: the last episode before the first", name, relative, parsed)
			}
		}
	})
}

// Whatever an NFO holds, ParseNFO refuses it or reads it, and never panics; one it reads holds only
// text a display may show, as textindex cleans it, and no negative number.
func FuzzParseNFO(f *testing.F) {
	for _, seed := range []string{
		`<movie><title>Metropolis</title><plot>A city.</plot><runtime>170</runtime>` +
			`<premiered>1927-01-10</premiered><uniqueid type="imdb">tt0234567</uniqueid>` +
			`<lockedfields>Name|Overview|Genres</lockedfields></movie>https://example.invalid/movie/9019`,
		`<movie><genre>Action / Crime</genre><genre>crime</genre><actor><name>Ada Wexcombe</name>` +
			`<role>Tamsin Vell</role><order>0</order><thumb>http://x/a.jpg</thumb></actor>` +
			`<director>Mira Holloway-Pent</director><credits>Mira Holloway-Pent</credits></movie>`,
		`<movie><title>Arkons</title><year>1986</year><lockdata>true</lockdata></movie>`,
		`<episodedetails><title>Pilot</title><season>1</season><episode>2</episode>` +
			`<aired>2024-01-08</aired></episodedetails>`,
		"<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<tvshow>\n  <title>Test Show</title>\n" +
			"  <year>2024</year>\n  <tvdbid>81189</tvdbid>\n</tvshow>\n",
		`<movie><runtime>153722867280913</runtime><year>-5</year></movie>`, "<movie><title>unclosed", "plain text",
	} {
		f.Add([]byte(seed))
	}
	f.Fuzz(func(t *testing.T, body []byte) {
		nfo, err := ParseNFO(body)
		if err != nil {
			return
		}
		if nfo.Year < 0 || nfo.RuntimeMs < 0 || nfo.Season < 0 || nfo.Episode < 0 {
			t.Errorf("ParseNFO(%q) = %+v: a negative number", body, nfo)
		}
		if nfo.Plot != textindex.Prose(nfo.Plot) {
			t.Errorf("ParseNFO(%q): the plot %q is not clean", body, nfo.Plot)
		}
		for _, text := range nfoLines(nfo) {
			if text != textindex.Line(text) {
				t.Errorf("ParseNFO(%q): %q is not clean", body, text)
			}
		}
	})
}

// nfoLines are an NFO's one-line texts: every one it read but its plot.
func nfoLines(nfo NFO) []string {
	lines := []string{nfo.Title, nfo.OriginalTitle, nfo.SortTitle, nfo.Tagline, nfo.ReleaseDate}
	lines = append(lines, nfo.Genres...)
	for _, credit := range nfo.Credits {
		lines = append(lines, credit.Name, credit.Character, credit.PictureRef)
	}
	for _, id := range nfo.ProviderIDs {
		lines = append(lines, id)
	}
	return append(lines, strings.Join(nfo.LockedFields, " "))
}
