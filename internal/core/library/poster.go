// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"maps"

	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// PosterArt is what a title shows in a poster's place, by the source SHA-256 /art/ names each with,
// "" for none: its poster, and, when it has none, the 16:9 picture drawn above the mark of a missing
// poster (D876).
type PosterArt struct {
	PosterSha256        string
	NoPosterStillSha256 string
}

// PosterTitle is a title posterArts decides for: its id, its kind (a list's or a title's: "movie",
// "series", "episode", "other", "extra") and, for an episode, its series; 0 when it has none.
type PosterTitle struct {
	ID       int64
	Kind     string
	SeriesID int64
}

// posterArts is the one rule for what each title shows in a poster's place, everywhere it is drawn
// (D876): its own poster; an episode's, which never has one, its series'. With no poster, the picture
// above the mark of a missing poster: a film's or series' backdrop, else a film's frame still or a
// series' first episode's still (noPosterStills, D362 §2); an episode's own still (D498 §1); an other
// video's or an extra's 16:9 picture (landscapes, D496). Read anew with each read, so a poster that
// arrives replaces the still at once.
func posterArts(ctx context.Context, queries *sqlcgen.Queries, titles []PosterTitle) (map[int64]PosterArt, error) {
	ids := make([]int64, 0, len(titles))
	var seriesIDs []int64
	for _, title := range titles {
		ids = append(ids, title.ID)
		if title.Kind == TitleKindEpisode && title.SeriesID != 0 {
			seriesIDs = append(seriesIDs, title.SeriesID)
		}
	}
	posters, err := shownArt(ctx, queries, ArtPoster, ids)
	if err != nil {
		return nil, err
	}
	seriesPosters, err := shownArt(ctx, queries, ArtPoster, seriesIDs)
	if err != nil {
		return nil, err
	}
	artByID := make(map[int64]PosterArt, len(titles))
	var posterless []PosterTitle
	for _, title := range titles {
		poster := posters[title.ID]
		if title.Kind == TitleKindEpisode {
			poster = cmp.Or(poster, seriesPosters[title.SeriesID])
		}
		artByID[title.ID] = PosterArt{PosterSha256: poster}
		if poster == "" {
			posterless = append(posterless, title)
		}
	}
	stills, err := posterlessStills(ctx, queries, posterless)
	if err != nil {
		return nil, err
	}
	for id, still := range stills {
		artByID[id] = PosterArt{NoPosterStillSha256: still}
	}
	return artByID, nil
}

// posterlessStills is, by id, the picture each of titles, none with a poster, shows above the mark
// of a missing poster, by its kind (posterArts).
func posterlessStills(ctx context.Context, queries *sqlcgen.Queries, titles []PosterTitle) (map[int64]string, error) {
	var films, series, episodes, wide []int64
	for _, title := range titles {
		switch title.Kind {
		case TitleKindMovie:
			films = append(films, title.ID)
		case string(ListSeries):
			series = append(series, title.ID)
		case TitleKindEpisode:
			episodes = append(episodes, title.ID)
		case TitleKindOther, TitleKindExtra:
			wide = append(wide, title.ID)
		}
	}
	stills, err := noPosterStills(ctx, queries, films, series)
	if err != nil {
		return nil, err
	}
	episodeStills, err := shownArt(ctx, queries, ArtStill, episodes)
	if err != nil {
		return nil, err
	}
	landscapeByID, err := landscapes(ctx, queries, wide)
	if err != nil {
		return nil, err
	}
	for _, more := range []map[int64]string{episodeStills, landscapeByID} {
		maps.Copy(stills, more)
	}
	return stills, nil
}

// PosterArtOf is what the title titleID of kind (FileWork.TitleKind) shows in a poster's place
// (posterArts), wherever one title is drawn alone: its page, the bar, a cast's row.
func (browser *Browser) PosterArtOf(ctx context.Context, titleID int64, kind string) (PosterArt, error) {
	title := PosterTitle{ID: titleID, Kind: kind}
	queries := browser.database.Read()
	if kind == TitleKindEpisode {
		place, err := store.OrNotFound(queries.GetEpisodePlace(ctx, titleID))
		switch {
		case err == nil:
			title.SeriesID = place.SequenceID
		case !errors.Is(err, store.ErrNotFound):
			return PosterArt{}, fmt.Errorf("read title %d's series: %w", titleID, err)
		}
	}
	artByID, err := posterArts(ctx, queries, []PosterTitle{title})
	if err != nil {
		return PosterArt{}, err
	}
	return artByID[titleID], nil
}

// withPosterArt is a title's page art with what it shows in a poster's place (PosterArtOf) as its
// PosterSha256 and NoPosterStillSha256: an episode's page and bar draw its series' poster.
func (browser *Browser) withPosterArt(ctx context.Context, titleID int64, kind string, art Art) (Art, error) {
	poster, err := browser.PosterArtOf(ctx, titleID, kind)
	if err != nil {
		return Art{}, err
	}
	art.PosterSha256, art.NoPosterStillSha256 = poster.PosterSha256, poster.NoPosterStillSha256
	return art, nil
}
