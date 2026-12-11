// SPDX-License-Identifier: AGPL-3.0-or-later

package guard

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"runtime/debug"
)

// HTTPServer makes server's requests fail alone: its handler is wrapped in Handler, answering a
// request that panicked with answer. A server with no ErrorLog of its own has its own complaints (a
// TLS handshake's failure, an accept that failed) go to logger at error under httpServerError,
// instead of to standard error, which no problem report reads; one with its own keeps it. It answers
// server, for a composite literal's use.
func HTTPServer(logger *slog.Logger, name string, server *http.Server, answer http.HandlerFunc) *http.Server {
	server.Handler = Handler(logger, name, server.Handler, answer)
	if server.ErrorLog == nil {
		server.ErrorLog = slog.NewLogLogger(logger.With(eventKey, "httpServerError", "server", name).Handler(),
			slog.LevelError)
	}
	return server
}

// Handler serves next with each request's panic recovered. The panic is logged and counted as Run's,
// with the request's method and path, and the request is answered by answer, or by a bare 500 when
// answer is nil. The request fails alone and the connection is kept. Net/http's own way to end a
// request mid-answer, http.ErrAbortHandler, is let through for net/http to end it as it means to.
func Handler(logger *slog.Logger, name string, next http.Handler, answer http.HandlerFunc) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		defer answerPanic(request.Context(), logger, name, answer, writer, request)
		next.ServeHTTP(writer, request)
	})
}

// answerPanic, deferred by Handler, recovers a panic of request's, logs it and answers it.
func answerPanic(ctx context.Context, logger *slog.Logger, name string, answer http.HandlerFunc,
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
	logger.ErrorContext(ctx, "a request panicked; it fails alone",
		failure.LogFields(eventKey, "requestPanicked", "server", name,
			"method", request.Method, "path", request.URL.Path)...)
	if answer == nil {
		http.Error(writer, "internal error", http.StatusInternalServerError)
		return
	}
	answer(writer, request)
}
