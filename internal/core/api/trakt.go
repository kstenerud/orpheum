// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/providers/trakt"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// TraktLinkBody is a person's own link to Trakt as their card shows it (D610; plans/trakt.md,
// stage a). The code and its address are for that person alone; the device's code never leaves
// the server.
type TraktLinkBody struct {
	// State is off (the admin turned Trakt off), none, pending (a code to enter), linked,
	// needsLinkingAgain (Trakt refused the link's tokens), expired (the code was not entered in
	// time) or failed.
	State string `enum:"off,none,pending,linked,needsLinkingAgain,expired,failed" json:"state"`
	// UserCode is the code to enter at VerificationURL, while pending.
	UserCode string `json:"userCode,omitempty"`
	// VerificationURL is trakt.tv's address to enter the code at, while pending.
	VerificationURL string `json:"verificationUrl,omitempty"`
	// ExpiresAt is when the code expires, while pending.
	ExpiresAt *time.Time `json:"expiresAt,omitempty"`
	// AccountName is the linked Trakt account's name.
	AccountName string `json:"accountName,omitempty"`
	// Failure is why a link failed: denied at trakt.tv, accountLimit (the account has as many
	// connected apps as it may), or trakt (Trakt failed).
	Failure string `enum:"denied,accountLimit,trakt" json:"failure,omitempty"`
	// Problem is what is wrong with Trakt for everyone on this server, whatever the person's link:
	// notAnswering (for a quarter of an hour or more; what becomes watched is sent once it answers)
	// or appRefused (Trakt refuses this server's app: no link can start until a release carries a
	// new one). Absent when nothing is.
	Problem string `enum:"notAnswering,appRefused" json:"problem,omitempty"`
}

// TraktLinkOutput is a person's link.
type TraktLinkOutput struct {
	Body TraktLinkBody
}

// TraktUnlinkOutput says whether Trakt revoked the link it was told to end.
type TraktUnlinkOutput struct {
	Body struct {
		// IsRevoked is whether Trakt revoked the link; when not, the person revokes it at trakt.tv.
		IsRevoked bool `json:"isRevoked"`
	}
}

func (server *Server) registerTrakt() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getTraktLink", Method: http.MethodGet, Path: "/me/trakt",
		Tags:       []string{tagUsers},
		Summary:    "Your own link to Trakt: none, a code to enter at trakt.tv, linked, or why not",
		Extensions: callableBy(capabilityLinkTrakt),
	}, server.getTraktLink)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "startTraktLink", Method: http.MethodPost, Path: "/me/trakt/link",
		Tags:       []string{tagUsers},
		Summary:    "Start linking your Trakt account: a code to enter at trakt.tv, replacing one you had",
		Extensions: callableBy(capabilityLinkTrakt),
	}, server.startTraktLink)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "cancelTraktLink", Method: http.MethodDelete, Path: "/me/trakt/link",
		DefaultStatus: http.StatusNoContent, Tags: []string{tagUsers},
		Summary:    "Stop linking your Trakt account: the code is forgotten",
		Extensions: callableBy(capabilityLinkTrakt),
	}, server.cancelTraktLink)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "unlinkTrakt", Method: http.MethodDelete, Path: "/me/trakt",
		Tags:       []string{tagUsers},
		Summary:    "Unlink your Trakt account: revoked at Trakt, then forgotten here",
		Extensions: callableBy(capabilityLinkTrakt),
	}, server.unlinkTrakt)
}

// requireTraktLinker is requireSignedIn for a person whose role may link Trakt.
func (server *Server) requireTraktLinker(ctx context.Context, authorization string) (
	*Dependencies, auth.Principal, error,
) {
	dependencies, principal, err := server.requireSignedIn(ctx, authorization)
	if err != nil {
		return nil, principal, err
	}
	if !principal.CanLinkTrakt() {
		return nil, principal, newError(http.StatusForbidden, CodeForbidden, "your role may not link Trakt")
	}
	if dependencies.Trakt == nil {
		return nil, principal, newError(http.StatusServiceUnavailable, CodeProviderError, "Trakt is not wired")
	}
	return dependencies, principal, nil
}

func (server *Server) getTraktLink(ctx context.Context, input *AuthorizationHeader) (*TraktLinkOutput, error) {
	dependencies, principal, err := server.requireTraktLinker(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	state, err := dependencies.Trakt.State(ctx, principal.UserID)
	if err != nil {
		return nil, server.logInternalError(ctx, "read a Trakt link", err)
	}
	return &TraktLinkOutput{Body: traktLinkBody(state)}, nil
}

func (server *Server) startTraktLink(ctx context.Context, input *AuthorizationHeader) (*TraktLinkOutput, error) {
	dependencies, principal, err := server.requireTraktLinker(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	state, err := dependencies.Trakt.Start(ctx, principal.UserID)
	if errors.Is(err, trakt.ErrOff) {
		return nil, newError(http.StatusConflict, CodeConflict, "Trakt is turned off on this server")
	}
	if errors.Is(err, trakt.ErrAppRefused) {
		return nil, newError(http.StatusConflict, CodeConflict,
			"Trakt refuses this server's app; linking is unavailable until an update carries a new one")
	}
	if err != nil {
		server.logger.WarnContext(ctx, "a Trakt link could not be started",
			slogx.EventKey, "traktStartFailed", "err", err)
		return nil, newError(http.StatusBadGateway, CodeProviderError, "Trakt did not start the link; try again")
	}
	return &TraktLinkOutput{Body: traktLinkBody(state)}, nil
}

func (server *Server) cancelTraktLink(ctx context.Context, input *AuthorizationHeader) (*struct{}, error) {
	dependencies, principal, err := server.requireTraktLinker(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	dependencies.Trakt.Cancel(principal.UserID)
	return &struct{}{}, nil
}

func (server *Server) unlinkTrakt(ctx context.Context, input *AuthorizationHeader) (*TraktUnlinkOutput, error) {
	dependencies, principal, err := server.requireTraktLinker(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	isRevoked, err := dependencies.Trakt.Unlink(ctx, principal.UserID)
	if err != nil {
		return nil, server.logInternalError(ctx, "unlink Trakt", err)
	}
	output := &TraktUnlinkOutput{}
	output.Body.IsRevoked = isRevoked
	return output, nil
}

func traktLinkBody(state trakt.State) TraktLinkBody {
	body := TraktLinkBody{
		State: string(state.Kind), UserCode: state.UserCode, VerificationURL: state.VerificationURL,
		AccountName: state.AccountName, Failure: state.Failure, Problem: string(state.Problem),
	}
	if !state.ExpiresAt.IsZero() {
		expiresAt := state.ExpiresAt.UTC()
		body.ExpiresAt = &expiresAt
	}
	return body
}
