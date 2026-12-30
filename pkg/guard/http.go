// SPDX-License-Identifier: AGPL-3.0-or-later

package guard

import (
	"errors"
	"log/slog"
	"net/http"
	"runtime/debug"
)

// HTTPServer makes server's requests fail alone: its handler is wrapped in Handler, saying a
// request's path as loggedPath says it and answering a request that panicked with answer. A server
// with no ErrorLog of its own has its own complaints (a TLS handshake's failure, an accept that
// failed) go to logger at error under httpServerError, instead of to standard error, which no
// problem report reads; one with its own keeps it. It answers server, for a composite literal's use.
func HTTPServer(
	logger *slog.Logger, name string, loggedPath LoggedPath, server *http.Server, answer http.HandlerFunc,
) *http.Server {
	server.Handler = Handler(logger, name, loggedPath, server.Handler, answer)
	if server.ErrorLog == nil {
		server.ErrorLog = slog.NewLogLogger(logger.With(eventKey, "httpServerError", "server", name).Handler(),
			slog.LevelError)
	}
	return server
}

// LoggedPath is a request's path as a server's log line may say it: a server whose paths carry a
// credential puts it out (D891 §3), and one whose paths carry none says it as sent (PathAsSent).
type LoggedPath func(path string) string

// PathAsSent says a path as it was sent, for a server none of whose paths carries a credential.
func PathAsSent(path string) string { return path }

// Handler serves next with each request's panic recovered. The panic is logged and counted as Run's,
// with the request's path as loggedPath says it, and the request is answered by answer, or by a
// bare 500 when answer is nil. The request fails alone and the connection is kept. Net/http's own way to end a
// request mid-answer, http.ErrAbortHandler, is let through for net/http to end it as it means to.
func Handler(
	logger *slog.Logger, name string, loggedPath LoggedPath, next http.Handler, answer http.HandlerFunc,
) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		defer answerPanic(logger, name, loggedPath, answer, writer, request)
		next.ServeHTTP(writer, request)
	})
}

// answerPanic, deferred by Handler, recovers a panic of request's, logs it and answers it.
func answerPanic(logger *slog.Logger, name string, loggedPath LoggedPath, answer http.HandlerFunc,
	writer http.ResponseWriter, request *http.Request,
) {
	value := recover() //nolint:revive // Handler defers this function itself, so recover sees the panic
	if value == nil {
		return
	}
	if err, isError := value.(error); isError && errors.Is(err, http.ErrAbortHandler) {
		panic(value) //nolint:forbidigo // net/http's own abort, handed back for net/http to end the request
	}
	recovered.Add(1)
	failure := &PanicError{Value: value, Stack: debug.Stack()}
	logger.ErrorContext(request.Context(), "a request panicked; it fails alone",
		failure.LogFields(eventKey, "requestPanicked", "server", name, "path", loggedPath(request.URL.Path))...)
	if answer == nil {
		http.Error(writer, "internal error", http.StatusInternalServerError)
		return
	}
	answer(writer, request)
}
