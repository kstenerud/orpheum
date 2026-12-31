// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import (
	"cmp"
	"context"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// What the Watch Together hub reads of the library and the playbacks for a session: the film next or
// before, a film's name, and a castee playback's tracks.

// neighbourFor is the film a Watch Together next or previous puts on (D471 §2): the episode after or
// before, in the ordering the host watches its series in, as their own Up next and ⏮ play it; none
// that cannot be read now. The hub puts it on at 0:00 (the owner, 2026-12-04, amending D471 §2).
func neighbourFor(dependencies *api.Dependencies) together.Neighbour {
	return func(ctx context.Context, userID int64, from together.Played, isNext bool) (together.Played, bool) {
		reach, err := dependencies.Auth.ReachOfUser(ctx, userID)
		if err != nil {
			return together.Played{}, false
		}
		neighbours, err := dependencies.Browser.NeighboursOf(ctx, reach, userID,
			library.Opened{FileID: from.FileID, TitleID: from.ItemID})
		if err != nil {
			return together.Played{}, false
		}
		neighbour := neighbours.Previous
		if isNext && neighbours.Next != nil {
			neighbour = &neighbours.Next.NextUp
		} else if isNext {
			neighbour = nil
		}
		if neighbour == nil || neighbour.Unreadable != nil {
			return together.Played{}, false
		}
		return together.Played{FileID: neighbour.FileID, ItemID: neighbour.TitleID}, true
	}
}

// tracksListedBy finds a castee's playback's tracks as the playbacks kept them from its start, the one
// place they are made, for its remote (D905 §1): a subtitle's title its container's, else a fetched
// one's release.
func tracksListedBy(dependencies *api.Dependencies) together.ListsTracks {
	return func(playbackID int64) (together.FoundTracks, bool) {
		listed, isFound := dependencies.Playback.ListedOf(playbackID)
		if !isFound {
			return together.FoundTracks{}, false
		}
		found := together.FoundTracks{
			FileID:      listed.FileID,
			AudioTracks: make([]together.SoundTrack, 0, len(listed.AudioTracks)),
			Subtitles:   make([]together.SubtitleTrack, 0, len(listed.Subtitles)),
		}
		for _, track := range listed.AudioTracks {
			found.AudioTracks = append(found.AudioTracks, together.SoundTrack{
				StreamID: track.StreamID, Language: track.Language, ContainerTitle: track.ContainerTitle,
				Kind: string(track.Kind),
			})
		}
		for _, track := range listed.Subtitles {
			found.Subtitles = append(found.Subtitles, together.SubtitleTrack{
				StreamID: track.StreamID, FetchedSubtitleID: track.FetchedSubtitleID, Language: track.Language,
				Title: cmp.Or(track.ContainerTitle, track.ReleaseName), IsForced: track.IsForced,
				IsHearingImpaired: track.IsHearingImpaired,
			})
		}
		return found, true
	}
}

// filmNameFor names a film a session puts on as its host's libraries call it, with its title's poster,
// for a guest who cannot read the title (D762).
func filmNameFor(dependencies *api.Dependencies) together.NamesFilm {
	return func(ctx context.Context, userID int64, on together.Played) together.FilmName {
		reach, err := dependencies.Auth.ReachOfUser(ctx, userID)
		if err != nil {
			return together.FilmName{}
		}
		work, err := dependencies.Browser.WorkOfFile(ctx, reach, library.Opened{FileID: on.FileID, TitleID: on.ItemID})
		if err != nil {
			return together.FilmName{}
		}
		named := together.FilmName{Name: work.Name, DurationMs: work.DurationMs}
		if work.TitleID == 0 {
			return named
		}
		// A second line not read now leaves the bar its name alone, as a poster does.
		if line, err := dependencies.Browser.SecondLineOf(ctx, work.TitleID, work.TitleKind); err == nil {
			named.ShowName, named.SeasonNumber = line.ShowName, line.SeasonNumber
			named.EpisodeNumber = line.EpisodeNumber
			named.Year = line.Year
			copy(named.Genres[:], line.Genres)
		}
		// A poster not read now leaves the bar its name alone.
		if poster, err := dependencies.Browser.PosterArtOf(ctx, work.TitleID, work.TitleKind); err == nil {
			named.PosterSha256, named.StillSha256 = poster.PosterSha256, poster.NoPosterStillSha256
		}
		return named
	}
}
