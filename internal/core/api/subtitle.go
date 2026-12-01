// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"
	"regexp"
	"strconv"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/decide"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/core/preferences"
	"github.com/kstenerud/orpheum/internal/core/subtitles"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// SubtitleTrackBody is one text subtitle track, in the two forms it is served in (cut-a §6).
type SubtitleTrackBody struct {
	StreamID int64 `doc:"A track inside the file, or a subtitle file beside it" json:"streamId,omitempty"`
	// FetchedSubtitleID is a subtitle fetched on request for the file; it is unverified (D224).
	FetchedSubtitleID int64  `doc:"A subtitle fetched on request; unverified" json:"fetchedSubtitleId,omitempty"`
	Language          string `doc:"BCP 47; empty when the file names none" json:"language"`
	ContainerTitle    string `doc:"The container's title for a track in or beside the file" json:"containerTitle,omitempty"`            //nolint:lll // one struct tag
	ReleaseName       string `doc:"The release a fetched subtitle was made for, as the provider names it" json:"releaseName,omitempty"` //nolint:lll // one struct tag
	IsDefault         bool   `json:"isDefault"`
	IsForced          bool   `json:"isForced"`
	IsHearingImpaired bool   `json:"isHearingImpaired"`
	ASSURL            string `doc:"The track as ASS, for JASSUB" json:"assUrl"`
	VTTURL            string `doc:"The track as WebVTT" json:"vttUrl"`
}

// LevellingBody is what brings a sound to the level (D226): its gain, once it is measured.
type LevellingBody struct {
	IsMeasured bool    `doc:"Absent a measurement, the sound plays as it is" json:"isMeasured"`
	GainDB     float64 `doc:"Applied after the player's volume; negative lowers a loud film" json:"gainDb"`
}

func levellingBody(levelling decide.Levelling) LevellingBody {
	return LevellingBody{IsMeasured: levelling.IsMeasured, GainDB: levelling.GainDB}
}

// SubtitleInput asks for one of a playback's subtitle tracks, in one form.
type SubtitleInput struct {
	MediaCredentials
	Token    string `doc:"The playback's media token" path:"token"`
	FileName string `doc:"<streamId>.ass or <streamId>.vtt, or f<fetchedSubtitleId>.ass or .vtt" path:"fileName"`
}

func (server *Server) registerSubtitles() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getSubtitle", Method: http.MethodGet, Path: "/bytes/media/sub/{token}/{fileName}",
		Summary: "One of a playback's subtitle tracks, as ASS or WebVTT (D217 §6)", Tags: []string{tagPlayback},
		Responses: map[string]*huma.Response{
			"200": {Description: "The track", Content: map[string]*huma.MediaType{
				assContentType: {}, vttContentType: {},
			}},
			"425": {Description: "Not extracted yet; ask again after Retry-After"},
		},
		Extensions: callableBy(capabilityMedia, schemeSession, schemeMedia, schemeMembership),
	}, server.getSubtitle)
}

// The subtitles' media types.
const (
	assContentType = "text/x-ssa; charset=utf-8"
	vttContentType = "text/vtt; charset=utf-8"
)

// subtitleFilePattern is the only shape a subtitle may be asked for by: its stream, or f and its
// fetched id, and its form.
var subtitleFilePattern = regexp.MustCompile(`^(f?)(\d{1,18})\.(ass|vtt)$`)

// subtitleTracks lists a playback's text tracks, each with its URL in both forms.
func subtitleTracks(started playback.Started) []SubtitleTrackBody {
	tracks := make([]SubtitleTrackBody, 0, len(started.Subtitles))
	for _, track := range started.Subtitles {
		name := strconv.FormatInt(track.StreamID, 10)
		if track.IsFetched() {
			name = "f" + strconv.FormatInt(track.FetchedSubtitleID, 10)
		}
		base := Prefix + "/bytes/media/sub/" + started.Token + "/" + name
		tracks = append(tracks, SubtitleTrackBody{
			StreamID: track.StreamID, FetchedSubtitleID: track.FetchedSubtitleID, Language: track.Language,
			ContainerTitle: track.ContainerTitle, ReleaseName: track.ReleaseName,
			IsDefault: track.IsDefault, IsForced: track.IsForced, IsHearingImpaired: track.IsHearingImpaired,
			ASSURL: base + ".ass", VTTURL: base + ".vtt",
		})
	}
	return tracks
}

// getSubtitle serves one of a playback's subtitle tracks from the core's own copy. While it is
// being extracted it is 425 with a Retry-After, as a rendition's file is.
func (server *Server) getSubtitle(ctx context.Context, input *SubtitleInput) (*huma.StreamResponse, error) {
	match := subtitleFilePattern.FindStringSubmatch(input.FileName)
	if match == nil {
		return nil, server.playbackError(ctx, "find a subtitle", subtitles.ErrNoSubtitle)
	}
	id, err := strconv.ParseInt(match[2], 10, 64)
	if err != nil {
		return nil, server.playbackError(ctx, "find a subtitle", subtitles.ErrNoSubtitle)
	}
	track := preferences.TrackRef{StreamID: id}
	if match[1] == "f" {
		track = preferences.TrackRef{FetchedSubtitleID: id}
	}
	format, contentType := subtitles.FormatASS, assContentType
	if match[3] == string(subtitles.FormatWebVTT) {
		format, contentType = subtitles.FormatWebVTT, vttContentType
	}
	dependencies, holder, err := server.mediaHolder(ctx, input.MediaCredentials)
	if err != nil {
		return nil, err
	}
	subtitleText, played, err := dependencies.Playback.Subtitle(ctx, input.Token, track, format, holder)
	if err != nil {
		return nil, server.playbackError(ctx, "find a subtitle", err)
	}
	switch subtitleText.Readiness {
	case jobs.ReadinessPreparing:
		return nil, tooEarly()
	case jobs.ReadinessFailed:
		// Said where the page's "subtitles didn't show" can find it: which file, which track, why.
		server.logger.InfoContext(ctx, "a subtitle could not be extracted",
			slogx.EventKey, "subtitleUnextracted", "fileId", played.FileID, "track", match[1]+match[2],
			"playbackId", played.PlaybackID, "failure", subtitleText.Failure)
		return nil, newError(http.StatusBadGateway, CodePrepareFailed,
			"this subtitle could not be extracted: "+subtitleText.Failure)
	case jobs.ReadinessComplete:
	}
	return &huma.StreamResponse{Body: func(stream huma.Context) {
		stream.SetHeader("Content-Type", contentType)
		stream.SetHeader("Content-Length", strconv.Itoa(len(subtitleText.Text)))
		stream.SetHeader("Cache-Control", cacheForADay)
		stream.SetStatus(http.StatusOK)
		// A player that stops reading ends the copy; there is nothing to report to it.
		_, _ = stream.BodyWriter().Write(subtitleText.Text) //nolint:errcheck // see above
	}}, nil
}
