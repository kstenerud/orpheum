// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/kstenerud/orpheum/internal/core/decide"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/core/providers"
	"github.com/kstenerud/orpheum/internal/core/providers/opensubtitles"
	"github.com/kstenerud/orpheum/internal/core/subtitles"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
)

// notThereError is a node's answer that the file read is not at its place, 404, or that the one there
// is not the one named, 409 (D100).
type notThereError struct {
	status int
}

func (notThere *notThereError) Error() string {
	if notThere.status == http.StatusConflict {
		return "the node has another file at this path"
	}
	return "the node has no such file at this path"
}

// fileNotThere is a file to play that its node does not have at any place read, or not as it was.
func fileNotThere() error {
	// The node refuses a file that is gone or no longer the one named (D100).
	return newError(http.StatusNotFound, CodeFileUnavailable, "the file is no longer there as it was")
}

// playbackError maps the playback package's refusals, and a subtitle provider's that reach the API
// through it, to API errors. Every handler that calls playback answers through it, so a refusal
// always leaves with one code and one message. A subtitle provider's refusal says why in
// detail.reason, in OpenSubtitles' terms, with the provider as the failing leg (D224).
func (server *Server) playbackError(ctx context.Context, action string, err error) error {
	if refusal := playbackRefusal(err); refusal != nil {
		return refusal
	}
	spent, isSpent := errors.AsType[*providers.QuotaSpentError](err)
	limited, isLimited := errors.AsType[*outbound.RateLimitedError](err)
	switch {
	case errors.Is(err, subtitles.ErrNothingToSearchBy):
		return newError(http.StatusConflict, CodeConflict,
			"this file is not identified yet, and has not been scanned since it could be hashed for OpenSubtitles")
	case errors.Is(err, subtitles.ErrNoSubtitler):
		return providerRefusal(ReasonNotConfigured,
			"this server fetches no subtitles")
	case errors.Is(err, opensubtitles.ErrNoLogin):
		return providerRefusal(ReasonNoLogin,
			"no OpenSubtitles login is set; an admin can set it in Settings")
	case errors.Is(err, opensubtitles.ErrLoginRefused):
		return providerRefusal(ReasonLoginRefused,
			"OpenSubtitles refused the login; an admin can change it in Settings")
	case errors.Is(err, outbound.ErrUnavailable):
		return server.providerNotAnswering(ctx, jobs.DestinationOpenSubtitles,
			"OpenSubtitles is not answering; try again later")
	case isSpent:
		failure := newDetailedError(http.StatusTooManyRequests,
			"the OpenSubtitles account's downloads for today are spent",
			QuotaExhaustedDetailBody{DownloadsResetAt: spent.ResetAt.UnixMilli()})
		failure.ErrorBody.Error.FailedHop = HopProvider
		return failure
	case isLimited:
		return providerRateLimited(limited)
	}
	if refusal := fetchRefusal(err); refusal != nil {
		return refusal
	}
	return server.logInternalError(ctx, action, err)
}

// playbackRefusal is the playback package's own refusal of a request, or nil for any other error.
func playbackRefusal(err error) error {
	switch {
	case errors.Is(err, decide.ErrBadPlayableFormats):
		return invalidRequestAt(http.StatusBadRequest, "body.playableFormats", err.Error())
	case errors.Is(err, playback.ErrBadReport):
		return invalidRequestAt(http.StatusBadRequest, "body", err.Error())
	case errors.Is(err, library.ErrNoFile):
		return newError(http.StatusNotFound, CodeNotFound, "no such file to play")
	case errors.Is(err, playback.ErrCannotConvert):
		return newError(http.StatusUnprocessableEntity, CodeCannotConvert,
			"this device cannot play this file as it is, and it cannot be converted: it has no picture, or "+
				"neither a known length nor keyframes to cut it by")
	case errors.Is(err, playback.ErrTooSlowToConvert):
		return newError(http.StatusUnprocessableEntity, CodeTooSlowToConvert,
			"this device cannot play this file as it is, and the machine it is on converts even the lowest "+
				"quality slower than it plays (D457)")
	case errors.Is(err, playback.ErrNoToken):
		return newError(http.StatusNotFound, CodePlaybackGone,
			"no such playback: the server restarted since it began, or it ended; start it again")
	case errors.Is(err, subtitles.ErrNoSubtitle):
		return newError(http.StatusNotFound, CodeNotFound, "no such subtitle")
	case errors.Is(err, playback.ErrNoItem), errors.Is(err, library.ErrNoItem): // one not reached too
		return newError(http.StatusNotFound, CodeNotFound, "no such item")
	}
	return nil
}

// fetchRefusal is a subtitle fetch's own refusal, from the conversion its node makes before the
// subtitle is kept (D224 §5), or nil for any other error.
func fetchRefusal(err error) error {
	switch {
	case errors.Is(err, subtitles.ErrUnreadable):
		return providerRefusal(ReasonUnreadable,
			"the subtitle OpenSubtitles sent could not be read, so it was not kept; choose another")
	case errors.Is(err, nodes.ErrNodeSilent):
		failure := newError(http.StatusServiceUnavailable, CodeNodeSilent,
			"the node that holds this file is not answering, so nothing was downloaded or kept")
		failure.ErrorBody.Error.FailedHop = HopNode
		return failure
	}
	return nil
}

// tooEarly is 425 Too Early, with the Retry-After a player waits for.
func tooEarly() error { return tooEarlyAnswer() }

// tooEarlyAnswer is tooEarly's answer, to which a header can be added (movedDown).
func tooEarlyAnswer() *Error {
	failure := newError(http.StatusTooEarly, CodePreparing, "being prepared; ask again in a moment")
	failure.headers = http.Header{"Retry-After": {"1"}}
	return failure
}

// statusClientClosedRequest is the status of a request whose client went away before its answer:
// 499, as proxies name it, since HTTP names none. Nothing reaches the client; it is what the log and
// the handler's own tests see.
const statusClientClosedRequest = 499

// clientGone is the answer to a request whose client went away while it was held: no status a
// player acts on, as nothing reaches it, and logged as gone, not as a fault (logErrorAnswer).
func clientGone() error {
	return newError(statusClientClosedRequest, CodeInternal, "the client went away before its answer")
}
