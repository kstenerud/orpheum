// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
)

// RateLimitedDetailBody is rateLimited's detail when a provider asks us to wait.
type RateLimitedDetailBody struct {
	RetryAfterMs int64 `doc:"How long the provider asks us to wait" json:"retryAfterMs"`
}

func (RateLimitedDetailBody) problemCode() Code { return CodeRateLimited }

// QuotaExhaustedDetailBody is quotaExhausted's detail: when the provider's count starts again.
type QuotaExhaustedDetailBody struct {
	DownloadsResetAtMs int64 `doc:"Unix milliseconds" json:"downloadsResetAtMs"`
}

func (QuotaExhaustedDetailBody) problemCode() Code { return CodeQuotaExhausted }

// ProviderRefusalDetailBody is providerError's detail: why, in the provider's terms, one of
// providerReasons, which the document enumerates so a client can have words for each.
type ProviderRefusalDetailBody struct {
	Reason ProviderReason `json:"reason"`
	// NotAnsweringAtMs and NextCheckAtMs are, for a provider not answering, since when, and when it is next
	// looked at, in Unix milliseconds; absent when not known (D231 §12).
	NotAnsweringAtMs int64 `json:"notAnsweringAtMs,omitempty"`
	NextCheckAtMs    int64 `json:"nextCheckAtMs,omitempty"`
}

// ProviderReason is why an outside provider refused, as providerError's detail says it.
type ProviderReason string

// The reasons a provider refuses.
const (
	ReasonNoKey         ProviderReason = "noKey"
	ReasonKeyRefused    ProviderReason = "keyRefused"
	ReasonLoginRefused  ProviderReason = "loginRefused"
	ReasonNotConfigured ProviderReason = "notConfigured"
	ReasonUnavailable   ProviderReason = "unavailable"
	// ReasonUnreadable is what the provider sent, which could not be read: a fetched subtitle its
	// node could not convert (D224 §5).
	ReasonUnreadable ProviderReason = "unreadable"
	// ReasonNotSupported is a provider that does not do what was asked: a discovery older than a
	// change of the core's key (D618 §1).
	ReasonNotSupported ProviderReason = "notSupported"
	// ReasonRefused is a provider that refused what was asked of it: a discovery refusing a change of
	// the core's key (D618 §1).
	ReasonRefused ProviderReason = "refused"
	// ReasonTooLarge is what was to be sent, larger than the provider takes: a report past what the
	// project's Connect takes (D920 §5).
	ReasonTooLarge ProviderReason = "tooLarge"
)

// providerReasons is every ProviderReason: the one list, which the document enumerates.
func providerReasons() []ProviderReason {
	return []ProviderReason{
		ReasonNoKey, ReasonKeyRefused, ReasonLoginRefused, ReasonNotConfigured, ReasonUnavailable,
		ReasonUnreadable, ReasonNotSupported, ReasonRefused, ReasonTooLarge,
	}
}

// Schema is a ProviderReason in the API document: a string, one of providerReasons.
func (ProviderReason) Schema(huma.Registry) *huma.Schema {
	reasons := providerReasons()
	enum := make([]any, 0, len(reasons))
	for _, reason := range reasons {
		enum = append(enum, string(reason))
	}
	return &huma.Schema{Type: huma.TypeString, Enum: enum}
}

func (ProviderRefusalDetailBody) problemCode() Code { return CodeProviderError }

// providerRateLimited is a provider asking us to wait, as every endpoint that calls one answers
// it: rateLimited, the wait in detail.retryAfterMs; the code says the provider is the failing leg
// (D675 §8).
func providerRateLimited(limited *outbound.RateLimitedError) *Error {
	return newDetailedError(http.StatusServiceUnavailable, limited.Provider+" asks us to wait",
		RateLimitedDetailBody{RetryAfterMs: limited.RetryAfter.Milliseconds()})
}

// providerNotAnswering is an outside provider, at destination, not answering: since when, and when
// it is next looked at, as its provider service says (D231 §12).
func (server *Server) providerNotAnswering(ctx context.Context, destination jobs.Destination, message string) error {
	detail := ProviderRefusalDetailBody{Reason: ReasonUnavailable}
	if dependencies := server.dependencies.Load(); dependencies != nil {
		for _, provider := range dependencies.Providers {
			state := provider.State(ctx)
			parked := state.Parked
			if state.Destination != destination || parked == nil {
				continue
			}
			detail.NotAnsweringAtMs = parked.Since.UnixMilli()
			if !parked.NextProbeAt.IsZero() {
				detail.NextCheckAtMs = parked.NextProbeAt.UnixMilli()
			}
		}
	}
	return newDetailedError(http.StatusServiceUnavailable, message, detail)
}

// providerRefusal is a provider's refusal as the API says it: providerError, why in
// detail.reason in the provider's terms, whichever provider: the code says the provider is the
// failing leg (D675 §8).
func providerRefusal(reason ProviderReason, message string) error {
	return newDetailedError(http.StatusServiceUnavailable, message, ProviderRefusalDetailBody{Reason: reason})
}
