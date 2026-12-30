// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Code is the one error enumeration the server and the SDK share (cut-a §5.2).
type Code string

// Every code an error may carry.
const (
	CodeSetupRequired   Code = "setupRequired"
	CodeAuthRequired    Code = "authRequired"
	CodeForbidden       Code = "forbidden"
	CodeNotFound        Code = "notFound"
	CodeInvalidRequest  Code = "invalidRequest"
	CodeConflict        Code = "conflict"
	CodeStale           Code = "stale"
	CodeRateLimited     Code = "rateLimited"
	CodeQuotaExhausted  Code = "quotaExhausted"
	CodeProviderError   Code = "providerError"
	CodeNodeSilent      Code = "nodeSilent"
	CodeFileUnavailable Code = "fileUnavailable"
	// CodeMediaUnreachable is a play of a file that cannot be read now: its machine away, or its
	// folder or disk missing, which its detail says, since when (D241 §4).
	CodeMediaUnreachable Code = "mediaUnreachable"
	CodePreparing        Code = "preparing"
	CodePrepareFailed    Code = "prepareFailed"
	// CodeCannotConvert is a play of a file its device cannot play as it is that cannot be cut into
	// chunks either: it has no picture, or neither a known length nor keyframes (D344 §5); or a chunk
	// whose runs FFmpeg failed on the same way each time (chunks.ErrCannotBeMade).
	CodeCannotConvert Code = "cannotConvert"
	// CodeTooSlowToConvert is a play of a file its device cannot play as it is, nor its picture
	// copied, whose machine encodes even the lowest quality slower than playback, so converted it
	// would stall over and over (D457).
	CodeTooSlowToConvert Code = "tooSlowToConvert"
	// CodeNoRoomToMake is a chunk of a quality whose run was evicted to keep its machine's other runs
	// faster than playback (D250 §6): the player's playback stops, and says why.
	CodeNoRoomToMake Code = "noRoomToMake"
	// CodeDiskFull is a chunk its machine has no disk room to prepare (chunks.ErrDiskFull): the
	// player stops at once and says so, and an admin is told on Overview (D543). Its next
	// ask once the machine reports room is made.
	CodeDiskFull Code = "diskFull"
	// CodePlaybackGone is a playback the server no longer has: it restarted since the playback began,
	// which ends every playback, or the playback ended. The player starts it again from where it is.
	CodePlaybackGone Code = "playbackGone"
	CodeMigrating    Code = "migrating"
	// CodeWaitingForAStart is any request but /health to a server halted for a restore, which waits for a
	// person to start it again to finish it (Server.HaltForRestore, web-restore.md §4.4).
	CodeWaitingForAStart Code = "waitingForAStart"
	// The refusals of a backup checked for a restore (file-picker.md §9.2): a check the server no longer
	// holds, which the page checks again; a file that is not a backup; one a newer release made; one older
	// than the oldest this release reads; one that could not be read; one larger than the room free; and
	// keys sealed for another backup's database.
	CodeCheckExpired       Code = "checkExpired"
	CodeNotABackup         Code = "notABackup"
	CodeNewerOrpheum       Code = "newerOrpheum"
	CodeTooOld             Code = "tooOld"
	CodeUnreadable         Code = "unreadable"
	CodeNoRoom             Code = "noRoom"
	CodeKeysNotThisBackups Code = "keysNotThisBackups"
	// CodeInAnotherSession is a join to a Watch Together session refused because its person is in
	// another, which they have not said to leave; its detail says whose (D372 §8).
	CodeInAnotherSession Code = "inAnotherSession"
	// CodePlaceElsewhere is a join by a link whose place is on another device already, which its
	// holder has not said to move here (D867 §5).
	CodePlaceElsewhere Code = "placeElsewhere"
	// CodeOwnSession is a link to a Watch Together session opened by its own host, signed in, which
	// is refused, the check and the join alike, for the page to offer the hosting there (D867 §12).
	CodeOwnSession Code = "ownSession"
	// CodeBrowsingMasked is a read of the library by a person whose browsing a Watch Together guest's
	// seat masks out, from their joining until the session ends for them (D871 §12): their page reads
	// who they are again, whose rights say it.
	CodeBrowsingMasked Code = "browsingMasked"
	// CodeCastingHere is a cast to a device that casts to the asking one, directly or through the
	// devices it casts to: the cast back would close a loop (live.ErrCastingHere).
	CodeCastingHere Code = "castingHere"
	// CodeOtherNetwork is a take over of a film a device of the person's plays, or a cast to a device,
	// on another network than the asking device's: only a device on its network takes over or is cast
	// to (D874 §1, D875 §6).
	CodeOtherNetwork Code = "otherNetwork"
	// CodeLinkUsed is a read of the invitation link that made an account (auth.ErrLinkUsed): its
	// person signs in. It says nothing else; any other link that no longer works is
	// authRequired, unknown, cancelled, replaced and expired alike.
	CodeLinkUsed Code = "linkUsed"
	CodeInternal Code = "internal"
	// CodeVersionMismatch is a socket's message of another protocol version than the core's: the
	// connection ends with it, the page older or newer than the core (together.VersionRefusal, D675 §8).
	CodeVersionMismatch Code = "versionMismatch"
	// CodeUnknownKey is a socket's message with a key no message of the core's protocol has (D670,
	// D673): in a hello, the connection ends with it; after, the message alone is refused, naming the key.
	CodeUnknownKey Code = "unknownKey"
)

// codeSocketOutOfTurn is the code a socket ends with when its first message is no hello, or none
// comes in time (D675 §8): an invalid_request of a message's place in the exchange, which has no
// field for a location to name, as an HTTP request's has (D188 §1).
const codeSocketOutOfTurn = CodeInvalidRequest

// codes are every Code, in the order above: the one list the API document's ProblemBody names.
// TestProblemBody_TheDocumentNamesEveryCodeOnceAndTypesItsDetail keeps it in step with the consts.
func codes() []Code {
	return []Code{
		CodeSetupRequired, CodeAuthRequired, CodeForbidden, CodeNotFound, CodeInvalidRequest, CodeConflict,
		CodeStale, CodeRateLimited, CodeQuotaExhausted, CodeProviderError, CodeNodeSilent, CodeFileUnavailable,
		CodeMediaUnreachable, CodePreparing, CodePrepareFailed, CodeCannotConvert, CodeTooSlowToConvert,
		CodeNoRoomToMake, CodeDiskFull,
		CodePlaybackGone, CodeMigrating, CodeWaitingForAStart,
		CodeCheckExpired, CodeNotABackup, CodeNewerOrpheum, CodeTooOld, CodeUnreadable, CodeNoRoom,
		CodeKeysNotThisBackups,
		CodeInAnotherSession, CodePlaceElsewhere, CodeOwnSession, CodeBrowsingMasked,
		CodeCastingHere, CodeOtherNetwork, CodeLinkUsed, CodeInternal, CodeVersionMismatch, CodeUnknownKey,
	}
}

// ErrorBody is the one shape every error leaves in: {"error": {...}}.
type ErrorBody struct {
	Error ProblemBody `json:"error"`
}

// ProblemBody is the inside of an error: its code, a note for developers, and what the code carries
// in its detail. The code says which leg failed (nodeSilent, providerError, mediaUnreachable), so
// there is no other field for it (D675 §8). The API document gives it one form per code that has
// detail, and one for the codes that have none, so a client that narrows by code reads its detail
// typed: numbers are numbers.
type ProblemBody struct {
	Code    Code          `json:"code"`
	Message string        `json:"message"`
	Detail  problemDetail `json:"detail,omitempty"`
}

// Error is an API error with its HTTP status. Handlers return it; huma writes its body.
type Error struct {
	status int
	// headers go out with the error, such as a 425's Retry-After.
	headers http.Header
	ErrorBody
}

// Error returns the message.
func (failure *Error) Error() string {
	return string(failure.ErrorBody.Error.Code) + ": " + failure.ErrorBody.Error.Message
}

// GetHeaders are the headers huma writes with the error.
func (failure *Error) GetHeaders() http.Header {
	return failure.headers
}

// GetStatus is the HTTP status huma writes.
func (failure *Error) GetStatus() int {
	return failure.status
}

// logErrorAnswer logs every error the API answers with, at debug: a client shows a person only words
// chosen by the code, so the log is where an error's operation, code and message can be read. It
// is a huma transformer, so huma's own errors are logged too; it never changes the body.
func (server *Server) logErrorAnswer(ctx huma.Context, status string, body any) (any, error) {
	failure, isError := body.(*Error)
	if !isError {
		return body, nil
	}
	operationID := ""
	if operation := ctx.Operation(); operation != nil {
		operationID = operation.OperationID
	}
	path := rtcapi.LoggedPath(ctx.URL().Path)
	if clientWentAway := ctx.Context().Err() != nil; clientWentAway {
		// Its client went away before the answer: nothing reaches it, so no status or fault is logged
		// as answered (the AirPlay lab's second run, 2026-11-13: an AVPlayer cancelling a held chunk was
		// logged as answered 425, and one cancelling a node's read as answered 500).
		server.logger.DebugContext(ctx.Context(), "a request's client went away before its answer",
			slogx.EventKey, "requestClientGoneBeforeAnswer",
			"operation", operationID, "method", ctx.Method(), "path", path)
	} else {
		server.logger.DebugContext(ctx.Context(), "answered with an error", slogx.EventKey, "requestErrorAnswered",
			"operation", operationID, "method", ctx.Method(), "path", path,
			"status", status,
			"code", failure.ErrorBody.Error.Code, "message", failure.ErrorBody.Error.Message)
	}
	return body, nil
}

// newError builds an Error.
func newError(status int, code Code, message string) *Error {
	return &Error{status: status, ErrorBody: ErrorBody{Error: ProblemBody{Code: code, Message: message}}}
}

// writeErrorAnswer writes an error in the API's one shape, outside an operation (cut-a §5.2): the
// one writer of an ErrorBody that huma does not write, for every answer the API's handlers give
// before or beside huma (D675 §8).
func writeErrorAnswer(writer http.ResponseWriter, failure *Error) {
	writer.Header().Set("Content-Type", "application/json")
	encoded, err := json.Marshal(failure.ErrorBody)
	if err != nil {
		// Still the one shape, so no answer under the API's prefix leaves as plain text (D675 §8): an
		// error of a code and a message alone, which always encodes.
		encoded, _ = json.Marshal(ErrorBody{Error: ProblemBody{ //nolint:errcheck,errchkjson // strings; cannot fail
			Code: CodeInternal, Message: "the error could not be written",
		}})
		writer.WriteHeader(http.StatusInternalServerError)
		_, _ = writer.Write(encoded) //nolint:errcheck // the client went; nothing to tell
		return
	}
	writer.WriteHeader(failure.status)
	_, _ = writer.Write(encoded) //nolint:errcheck // the client went; nothing to tell
}

// AnswerPanicked answers a request whose handling panicked, which the server recovered and logged
// with its stack (guard.HTTPServer), in the one shape: internal, 500, saying nothing of the panic
// (D675 §8).
func AnswerPanicked(writer http.ResponseWriter, _ *http.Request) {
	writeErrorAnswer(writer, newError(http.StatusInternalServerError, CodeInternal, "internal error"))
}

// answerNoSuchRoute answers a path under the API's prefix that no route serves, or a method its route
// does not take, in the one shape, as huma's own 404 and 405 are: notFound (codeForStatus). Without
// it the request fell through to the web client's handler, which answered plain text (D675 §8).
func answerNoSuchRoute(writer http.ResponseWriter, _ *http.Request) {
	writeErrorAnswer(writer, newError(http.StatusNotFound, CodeNotFound, "no route answers this path and method"))
}

// newDetailedError builds an Error whose code is its detail's.
func newDetailedError(status int, message string, detail problemDetail) *Error {
	failure := newError(status, detail.problemCode(), message)
	failure.ErrorBody.Error.Detail = detail
	return failure
}

// invalidRequestAt is a refusal of what a request carries, naming where: a field such as
// body.rootPaths, query.cursor or body.valuesByKey.<key>, or body when the request as a whole is
// wrong. A client names the field in its own words from location (D188 §1), so every
// invalidRequest a handler sends is built here; TestArch_EveryInvalidRequestSaysWhere holds it.
func invalidRequestAt(status int, location, message string) *Error {
	return newDetailedError(status, message, InvalidRequestDetailBody{
		Problems: []RequestProblemBody{{Location: location, Message: message}},
	})
}

// UseErrorShape makes huma's own errors — a malformed body, an unknown route's method, a panic
// it recovered — leave in the same shape as ours. The huma package keeps its error constructor
// in a package variable, so the composition root calls this once, before serving. It never echoes the
// submitted value, which could be a secret (D194 §5); it names where the problem is instead.
func UseErrorShape() {
	huma.NewError = func(status int, message string, details ...error) huma.StatusError {
		failure := newError(status, codeForStatus(status), message)
		if status >= http.StatusInternalServerError {
			failure.ErrorBody.Error.Message = "internal error"
			return failure
		}
		if failure.ErrorBody.Error.Code != CodeInvalidRequest {
			return failure
		}
		var problems []RequestProblemBody
		for _, detail := range details {
			if detail != nil {
				problems = append(problems, describeProblem(detail))
			}
		}
		if len(problems) > 0 {
			failure.ErrorBody.Error.Detail = InvalidRequestDetailBody{Problems: problems}
		}
		return failure
	}
}

// describeProblem names a validation problem by its location and message, never its value. A
// problem huma does not place, a body that is not JSON, is the body's as a whole.
func describeProblem(detail error) RequestProblemBody {
	located, isLocated := errors.AsType[*huma.ErrorDetail](detail)
	if isLocated && located.Location != "" {
		return RequestProblemBody{Location: located.Location, Message: located.Message}
	}
	return RequestProblemBody{Location: "body", Message: "the request is not valid"}
}

// codeForStatus maps huma's statuses to our codes.
func codeForStatus(status int) Code {
	switch status {
	case http.StatusUnauthorized:
		return CodeAuthRequired
	case http.StatusForbidden:
		return CodeForbidden
	case http.StatusNotFound, http.StatusMethodNotAllowed:
		return CodeNotFound
	case http.StatusConflict:
		return CodeConflict
	case http.StatusTooManyRequests:
		return CodeRateLimited
	case http.StatusServiceUnavailable:
		return CodeMigrating
	}
	if status >= http.StatusInternalServerError {
		return CodeInternal
	}
	return CodeInvalidRequest
}

// problemDetail is the detail one code carries; the code comes from the detail's type, so an
// error cannot carry another code's detail.
type problemDetail interface {
	problemCode() Code
}

// problemDetails are one of each detail type: the API document's form for each code with detail.
func problemDetails() []problemDetail {
	return []problemDetail{
		SignedOutDetailBody{},
		InvalidRequestDetailBody{},
		RateLimitedDetailBody{},
		QuotaExhaustedDetailBody{},
		ProviderRefusalDetailBody{},
		MediaUnreachableDetailBody{},
		InAnotherSessionDetailBody{},
	}
}

// InvalidRequestDetailBody is invalidRequest's detail: each problem found in the request, by
// where it is, never by the value submitted (D194 §5).
type InvalidRequestDetailBody struct {
	Problems []RequestProblemBody `json:"problems"`
}

func (InvalidRequestDetailBody) problemCode() Code { return CodeInvalidRequest }

// RequestProblemBody is one problem in a request.
type RequestProblemBody struct {
	Location string `doc:"Where it is: a field such as body.name or query.cursor, or body when the body as a whole is wrong" json:"location"` //nolint:lll // one struct tag
	Message  string `json:"message"`
}
