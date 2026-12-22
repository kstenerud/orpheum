// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/identify"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
)

const tagIdentification = "Identification"

// FetchFailureBody is a film's or series' own failure to be fetched, not its provider's being
// down (D231 §4): its page shows it, and a refresh, "try again", clears it.
type FetchFailureBody struct {
	Failure    string `doc:"What the provider or the job said" json:"failure"`
	FailedAtMs int64  `json:"failedAtMs"`
}

// fetchFailureBody is a failure as a row holds it, or nil.
func fetchFailureBody(failure *string, failedAt *int64) *FetchFailureBody {
	if failure == nil {
		return nil
	}
	return &FetchFailureBody{Failure: *failure, FailedAtMs: ptr.ValueOrZero(failedAt)}
}

// ItemInput names one title or series.
type ItemInput struct {
	AuthorizationHeader
	ID int64 `path:"id"`
}

// CandidateBody is one search result a person may choose (D172).
type CandidateBody struct {
	ProviderID         string `json:"providerId"`
	Name               string `json:"name"`
	OriginalName       string `json:"originalName,omitempty"`
	Year               int    `json:"year,omitempty"`
	ProviderPosterPath string `doc:"The provider's path for the poster" json:"providerPosterPath,omitempty"`
}

// CandidatesOutput is a film's or series' candidates, best first.
type CandidatesOutput struct {
	Body struct {
		Provider   string          `json:"provider,omitempty"`
		Candidates []CandidateBody `json:"candidates"`
	}
}

// MatchInput is a person's choice of match.
type MatchInput struct {
	AuthorizationHeader
	ID   int64 `path:"id"`
	Body struct {
		Provider   string `example:"tmdb" json:"provider"`
		ProviderID string `json:"providerId"      minLength:"1"`
	}
}

// CandidatesInput names an item, and, for a person's own search, the name and year to search for.
type CandidatesInput struct {
	AuthorizationHeader
	ID   int64  `path:"id"`
	Name string `doc:"A name to search for instead of the item's; empty searches as the item is named, or lists what was found before" query:"name"`   //nolint:lll // one struct tag
	Year int    `doc:"The year to search in with name; 0 for any"                                                                        query:"year"` //nolint:lll // one struct tag
}

// MatchByLinkInput is a pasted address or id of a work at TMDB or IMDb.
type MatchByLinkInput struct {
	AuthorizationHeader
	ID   int64 `path:"id"`
	Body struct {
		Link string `doc:"A TMDB address or id, or an IMDb address or tt id" example:"https://www.imdb.com/title/tt0234567/" json:"link" minLength:"1"` //nolint:lll // one struct tag
	}
}

// OverrideInput names one field of an item.
type OverrideInput struct {
	AuthorizationHeader
	ID    int64  `path:"id"`
	Field string `enum:"name,overview,tagline,year,runtimeMs,recordedAt" path:"field"`
}

// PutOverrideInput sets a field to a person's value.
type PutOverrideInput struct {
	AuthorizationHeader
	ID    int64  `path:"id"`
	Field string `enum:"name,overview,tagline,year,runtimeMs,recordedAt" path:"field"`
	Body  struct {
		Value string `doc:"The value; year, runtimeMs and recordedAt (an other video's, Unix milliseconds) are whole numbers" json:"value"` //nolint:lll // one struct tag
	}
}

// RefreshOutput says whether a refresh was queued, or one was already waiting.
type RefreshOutput struct {
	Status int
	Body   struct {
		IsQueued bool `doc:"False when a fetch for it was already waiting" json:"isQueued"`
		// WaitingFor says, while TMDB is not answering, what the refresh waits for and since when;
		// absent when it is answering (D231 §12).
		WaitingFor *DestinationBody `json:"waitingFor,omitempty"`
	}
}

func (server *Server) registerIdentification() {
	tags := []string{tagIdentification}
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getItemCandidates", Method: http.MethodGet, Path: "/items/{id}/candidates",
		Summary: "An ambiguous film's or series' search results, to choose from, or those of a person's own " +
			"search", Tags: tags,
		Extensions: callableBy(capabilityEditMetadata),
	}, server.getItemCandidates)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "matchItemByLink", Method: http.MethodPost, Path: "/items/{id}/match-by-link",
		DefaultStatus: http.StatusNoContent, Tags: tags,
		Summary:    "Choose a film's or series' match by its address or id at TMDB or IMDb; permanent",
		Extensions: callableBy(capabilityEditMetadata),
	}, server.matchItemByLink)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "matchItem", Method: http.MethodPost, Path: "/items/{id}/match",
		DefaultStatus: http.StatusNoContent, Tags: tags,
		Summary:    "Choose a film's or series' match; permanent",
		Extensions: callableBy(capabilityEditMetadata),
	}, server.matchItem)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "confirmItemMatch", Method: http.MethodPost, Path: "/items/{id}/confirm-match",
		DefaultStatus: http.StatusNoContent, Tags: tags,
		Summary:    "Confirm a guessed match as it stands, \"Identified correctly\"; permanent (D301 §4)",
		Extensions: callableBy(capabilityEditMetadata),
	}, server.confirmItemMatch)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "setOverride", Method: http.MethodPut, Path: "/items/{id}/overrides/{field}",
		DefaultStatus: http.StatusNoContent, Tags: tags,
		Summary:    "Set a field to a person's value, kept over every source",
		Extensions: callableBy(capabilityEditMetadata),
	}, server.setOverride)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "clearOverride", Method: http.MethodDelete, Path: "/items/{id}/overrides/{field}",
		DefaultStatus: http.StatusNoContent, Tags: tags,
		Summary:    "Remove a field's override, so it follows its source again",
		Extensions: callableBy(capabilityEditMetadata),
	}, server.clearOverride)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "refreshItem", Method: http.MethodPost, Path: "/items/{id}/refresh",
		DefaultStatus: http.StatusAccepted, Tags: tags,
		Summary: "Fetch a film's or series' data and its missing images again, whenever a person likes " +
			"(D213)",
		Extensions: callableBy(capabilityEditMetadata),
	}, server.refreshItem)
}

func (server *Server) getItemCandidates(ctx context.Context, input *CandidatesInput) (*CandidatesOutput, error) {
	dependencies, _, err := server.requireMetadataEditorReaching(ctx, input.Authorization, input.ID)
	if err != nil {
		return nil, err
	}
	var candidates []identify.Candidate
	var provider string
	if strings.TrimSpace(input.Name) == "" {
		candidates, provider, err = dependencies.Chooser.Candidates(ctx, input.ID)
	} else {
		candidates, provider, err = dependencies.Chooser.SearchAs(ctx, input.ID, input.Name, input.Year)
	}
	if err != nil {
		return nil, server.identifyError(ctx, "list candidates", err)
	}
	output := &CandidatesOutput{}
	output.Body.Provider = provider
	output.Body.Candidates = make([]CandidateBody, 0, len(candidates))
	for _, candidate := range candidates {
		output.Body.Candidates = append(output.Body.Candidates, CandidateBody{
			ProviderID: candidate.ID, Name: candidate.Name, OriginalName: candidate.OriginalName,
			Year: candidate.Year, ProviderPosterPath: candidate.ProviderPosterPath,
		})
	}
	return output, nil
}

func (server *Server) matchItem(ctx context.Context, input *MatchInput) (*struct{}, error) {
	dependencies, _, err := server.requireMetadataEditorReaching(ctx, input.Authorization, input.ID)
	if err != nil {
		return nil, err
	}
	err = dependencies.Chooser.Choose(ctx, input.ID, input.Body.Provider, input.Body.ProviderID)
	return &struct{}{}, server.identifyError(ctx, "choose a match", err)
}

func (server *Server) confirmItemMatch(ctx context.Context, input *ItemInput) (*struct{}, error) {
	dependencies, _, err := server.requireMetadataEditorReaching(ctx, input.Authorization, input.ID)
	if err != nil {
		return nil, err
	}
	err = dependencies.Chooser.ConfirmGuess(ctx, input.ID)
	return &struct{}{}, server.identifyError(ctx, "confirm a guessed match", err)
}

func (server *Server) matchItemByLink(ctx context.Context, input *MatchByLinkInput) (*struct{}, error) {
	dependencies, _, err := server.requireMetadataEditorReaching(ctx, input.Authorization, input.ID)
	if err != nil {
		return nil, err
	}
	err = dependencies.Chooser.ChooseByLink(ctx, input.ID, input.Body.Link)
	switch {
	case errors.Is(err, identify.ErrBadLink):
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.link", identify.ErrBadLink.Error())
	case errors.Is(err, identify.ErrNoMatch):
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.link",
			"the provider has no work of this kind for that id")
	}
	return &struct{}{}, server.identifyError(ctx, "choose a match by its link", err)
}

func (server *Server) refreshItem(ctx context.Context, input *ItemInput) (*RefreshOutput, error) {
	dependencies, _, err := server.requireMetadataEditorReaching(ctx, input.Authorization, input.ID)
	if err != nil {
		return nil, err
	}
	isQueued, err := dependencies.Refresher.Request(ctx, input.ID)
	if err != nil {
		return nil, server.identifyError(ctx, "queue a refresh", err)
	}
	output := &RefreshOutput{Status: http.StatusAccepted}
	output.Body.IsQueued = isQueued
	if parked, isParked := dependencies.Jobs.DestinationState(jobs.DestinationTMDBAPI); isParked {
		waiting := destinationBody(parked, server.nodeNamer(ctx, dependencies))
		output.Body.WaitingFor = &waiting
	}
	return output, nil
}

func (server *Server) setOverride(ctx context.Context, input *PutOverrideInput) (*struct{}, error) {
	dependencies, principal, err := server.requireMetadataEditorReaching(ctx, input.Authorization, input.ID)
	if err != nil {
		return nil, err
	}
	err = dependencies.Chooser.SetOverride(ctx, input.ID, keptValue(input.Field), input.Body.Value, principal.UserID)
	return &struct{}{}, server.identifyError(ctx, "set an override", err)
}

func (server *Server) clearOverride(ctx context.Context, input *OverrideInput) (*struct{}, error) {
	dependencies, _, err := server.requireMetadataEditorReaching(ctx, input.Authorization, input.ID)
	if err != nil {
		return nil, err
	}
	err = dependencies.Chooser.ClearOverride(ctx, input.ID, keptValue(input.Field))
	return &struct{}{}, server.identifyError(ctx, "remove an override", err)
}

// requireMetadataEditorReaching is requireMetadataEditor for a request about one title or series,
// in a library the editor reaches; one that is not is answered as an item that does not exist
// (D243 §4).
func (server *Server) requireMetadataEditorReaching(ctx context.Context, authorization string, itemID int64) (
	*Dependencies, auth.Principal, error,
) {
	dependencies, principal, err := server.requireMetadataEditor(ctx, authorization)
	if err != nil {
		return nil, principal, err
	}
	if err = dependencies.Browser.ReachItem(ctx, principal.Reach, itemID); err != nil {
		return nil, principal, server.identifyError(ctx, "reach an item", err)
	}
	return dependencies, principal, nil
}

// requireMetadataEditor is requireSignedIn for a role that may edit metadata.
func (server *Server) requireMetadataEditor(ctx context.Context, authorization string) (
	*Dependencies, auth.Principal, error,
) {
	dependencies, principal, err := server.requireSignedIn(ctx, authorization)
	if err != nil {
		return nil, principal, err
	}
	if !principal.CanEditMetadata() {
		return nil, principal, newError(http.StatusForbidden, CodeForbidden, "your role may not edit metadata")
	}
	return dependencies, principal, nil
}

// identifyError maps identification's refusals and a provider's to API errors.
func (server *Server) identifyError(ctx context.Context, action string, err error) error {
	limited, isLimited := errors.AsType[*outbound.RateLimitedError](err)
	switch {
	case err == nil:
		return nil
	case errors.Is(err, identify.ErrNoItem), errors.Is(err, library.ErrNoItem): // one not reached too
		return newError(http.StatusNotFound, CodeNotFound, "no such title or series")
	case errors.Is(err, identify.ErrNoOverride):
		return newError(http.StatusNotFound, CodeNotFound, "the field has no override")
	case errors.Is(err, identify.ErrUnknownProvider): // a chosen match names its provider
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.provider", err.Error())
	case errors.Is(err, identify.ErrUnknownField): // an override names its field in the path
		return invalidRequestAt(http.StatusUnprocessableEntity, "path.field", err.Error())
	case errors.Is(err, identify.ErrBadValue):
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.value", err.Error())
	case errors.Is(err, identify.ErrNotChoosable), errors.Is(err, identify.ErrNeverMatched):
		// An episode, or an other video, named in the path.
		return invalidRequestAt(http.StatusUnprocessableEntity, "path.id", err.Error())
	case errors.Is(err, identify.ErrNoMatch):
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.providerId", "the provider has no such work")
	case errors.Is(err, identify.ErrNotGuessed):
		return newError(http.StatusConflict, CodeConflict, identify.ErrNotGuessed.Error())
	case isLimited:
		return providerRateLimited(limited)
	case errors.Is(err, identify.ErrNoKey):
		return providerRefusal(ReasonNoKey,
			"the metadata provider has no key set; an admin can set it in Settings")
	case errors.Is(err, identify.ErrKeyRefused):
		return providerRefusal(ReasonKeyRefused,
			"the metadata provider refused its key; an admin can change it in Settings")
	case errors.Is(err, outbound.ErrUnavailable):
		return server.providerNotAnswering(ctx, jobs.DestinationTMDBAPI,
			"the metadata provider is not answering; try again later")
	}
	return server.logInternalError(ctx, action, err)
}
