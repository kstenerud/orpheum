// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/subtitles"
)

// SubtitleCandidatesInput asks for the subtitles that can be fetched for a file in a language.
type SubtitleCandidatesInput struct {
	AuthorizationHeader
	FileID   int64  `minimum:"1" path:"id"`
	Language string `doc:"BCP 47: en, pt-BR" maxLength:"35" minLength:"2" pattern:"^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$" query:"language" required:"true"` //nolint:lll // one struct tag
}

// SubtitleCandidatesOutput is what a person sees before choosing: every candidate unverified,
// those made for the file first, and the account's downloads left (D224).
type SubtitleCandidatesOutput struct {
	Body struct {
		Candidates []SubtitleCandidateBody `json:"candidates"`
		Allowance  AllowanceBody           `json:"allowance"`
		// DidAskByIDs and DidAskByOpensubtitlesHash say what the search asked by, so a client can say
		// why it found nothing: a file not identified yet is searched by its hash alone.
		DidAskByIDs               bool `doc:"Asked by the work's ids: subtitles made for any copy of it" json:"didAskByIds"`         //nolint:lll // one struct tag
		DidAskByOpensubtitlesHash bool `doc:"Asked by the file's hash: those made for these bytes" json:"didAskByOpensubtitlesHash"` //nolint:lll // one struct tag
	}
}

// SubtitleCandidateBody is one subtitle that can be fetched. None is verified against the audio
// in Cut A (D178 §4), and a client says so.
type SubtitleCandidateBody struct {
	ProviderFileID int64  `doc:"What POST /files/{id}/subtitles takes" json:"providerFileId"`
	ReleaseName    string `doc:"The uploader's name for what it was made for" json:"releaseName"`
	Language       string `json:"language"`
	// IsOpensubtitlesHashMatch is a subtitle uploaded for these exact bytes (D224 §3).
	IsOpensubtitlesHashMatch bool  `json:"isOpensubtitlesHashMatch"`
	IsHearingImpaired        bool  `json:"isHearingImpaired"`
	IsMachineTranslated      bool  `json:"isMachineTranslated"`
	DownloadCount            int   `json:"downloadCount"`
	UploadedAtMs             int64 `doc:"Unix milliseconds; absent when unknown" json:"uploadedAtMs,omitempty"`
}

// AllowanceBody is the server's downloads, as OpenSubtitles says (D224 §4): an account's, or with
// none set the application key's alone, counted for the server's address (D917).
type AllowanceBody struct {
	RemainingDownloads int  `doc:"0 when isCountKnown is false" json:"remainingDownloads"`
	AllowedDownloads   int  `doc:"0 when isCountKnown is false" json:"allowedDownloads"`
	IsVIP              bool `json:"isVip"`
	HasAccount         bool `doc:"Whether an admin set an OpenSubtitles account; without one, fewer downloads a day" json:"hasAccount"` //nolint:lll // one struct tag
	IsCountKnown       bool `doc:"Without an account, the count is known only after a download that day" json:"isCountKnown"`           //nolint:lll // one struct tag
}

// FetchSubtitleInput fetches the candidate a person chose.
type FetchSubtitleInput struct {
	AuthorizationHeader
	FileID int64 `minimum:"1" path:"id"`
	Body   struct {
		ProviderFileID int64  `json:"providerFileId" minimum:"1"`
		Language       string `json:"language" maxLength:"35" minLength:"2"`
	}
}

// FetchSubtitleOutput is the fetched subtitle, now the file's subtitle choice, and what is left.
type FetchSubtitleOutput struct {
	Body struct {
		FetchedSubtitleID  int64 `doc:"The new track; a playback started again offers it" json:"fetchedSubtitleId"`
		RemainingDownloads *int  `doc:"Absent when unknown: without an account, until a download that day" json:"remainingDownloads,omitempty"` //nolint:lll // one struct tag
		DownloadsResetAtMs int64 `doc:"When the count starts again, Unix milliseconds" json:"downloadsResetAtMs,omitempty"`                     //nolint:lll // one struct tag
	}
}

func (server *Server) registerSubtitleFetch() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getSubtitleCandidates", Method: http.MethodGet, Path: "/files/{id}/subtitle-candidates",
		Summary:    "The subtitles OpenSubtitles can give for a file, each unverified, and the downloads left (D224)",
		Tags:       []string{tagPlayback},
		Extensions: callableBy(capabilitySignedIn, schemeSession, schemeMembership),
	}, server.getSubtitleCandidates)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "fetchFileSubtitle", Method: http.MethodPost, Path: "/files/{id}/subtitles",
		Summary:    "Fetch a subtitle for a file; spends one of the account's daily downloads (D224)",
		Tags:       []string{tagPlayback},
		Extensions: callableBy(capabilitySignedIn, schemeSession, schemeMembership),
	}, server.fetchFileSubtitle)
}

func (server *Server) getSubtitleCandidates(
	ctx context.Context, input *SubtitleCandidatesInput,
) (*SubtitleCandidatesOutput, error) {
	dependencies, _, err := server.requireSignedInOrViewingFile(ctx, input.Authorization, input.FileID)
	if err != nil {
		return nil, err
	}
	offer, err := dependencies.Subtitles.Candidates(ctx, input.FileID, input.Language)
	if err != nil {
		return nil, server.playbackError(ctx, "list subtitle candidates", err)
	}
	output := &SubtitleCandidatesOutput{}
	output.Body.Candidates = make([]SubtitleCandidateBody, 0, len(offer.Candidates))
	for _, candidate := range offer.Candidates {
		output.Body.Candidates = append(output.Body.Candidates, SubtitleCandidateBody{
			ProviderFileID: candidate.ProviderFileID, ReleaseName: candidate.ReleaseName, Language: candidate.Language,
			IsOpensubtitlesHashMatch: candidate.IsOpensubtitlesHashMatch,
			IsHearingImpaired:        candidate.IsHearingImpaired,
			IsMachineTranslated:      candidate.IsMachineTranslated, DownloadCount: candidate.DownloadCount,
			UploadedAtMs: unixMillisOrZero(candidate.UploadedAt),
		})
	}
	output.Body.DidAskByIDs, output.Body.DidAskByOpensubtitlesHash = offer.DidAskByIDs, offer.DidAskByOpensubtitlesHash
	output.Body.Allowance = AllowanceBody{
		RemainingDownloads: offer.Allowance.RemainingDownloads, AllowedDownloads: offer.Allowance.AllowedDownloads,
		IsVIP: offer.Allowance.IsVIP, HasAccount: offer.Allowance.HasAccount,
		IsCountKnown: offer.Allowance.IsCountKnown,
	}
	return output, nil
}

func (server *Server) fetchFileSubtitle(ctx context.Context, input *FetchSubtitleInput) (*FetchSubtitleOutput, error) {
	dependencies, reader, err := server.requireSignedInOrViewingFile(ctx, input.Authorization, input.FileID)
	if err != nil {
		return nil, err
	}
	request := subtitles.FetchRequest{ProviderFileID: input.Body.ProviderFileID, Language: input.Body.Language}
	var fetched subtitles.Fetched
	switch {
	case reader.UserID == 0:
		// A fetch is kept as the person who fetched it, and a guest by link is none.
		return nil, newError(http.StatusForbidden, CodeForbidden, "a guest by link cannot fetch a subtitle")
	case reader.IsViewer:
		// A guest's fetch becomes no choice of theirs: a guest keeps none (D471), and their person may
		// not reach the host's film.
		fetched, err = dependencies.Subtitles.Fetch(ctx, reader.UserID, input.FileID, request)
	default:
		fetched, err = dependencies.Playback.FetchSubtitle(ctx, reader.UserID, input.FileID, request)
	}
	if err != nil {
		return nil, server.playbackError(ctx, "fetch a subtitle", err)
	}
	output := &FetchSubtitleOutput{}
	output.Body.FetchedSubtitleID = fetched.Track.FetchedSubtitleID
	if fetched.IsCountKnown {
		output.Body.RemainingDownloads = &fetched.RemainingDownloads
	}
	output.Body.DownloadsResetAtMs = unixMillisOrZero(fetched.DownloadsResetAt)
	return output, nil
}

func unixMillisOrZero(at time.Time) int64 {
	if at.IsZero() {
		return 0
	}
	return at.UnixMilli()
}
