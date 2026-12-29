// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"net/http"
	"strings"
)

// WaitingForAStartWords are what a server halted for a restore answers every request and page with
// but /health (web-restore.md §4.4).
const WaitingForAStartWords = "The server is waiting to be started again to finish restoring a backup"

// HaltForRestore has the server answer every request, API and page alike, with
// WaitingForAStartWords, but GET /health, which keeps telling the restore as waitingForAStart: a
// restore was asked where nothing starts the server again by itself, so it waits for a person to
// (file-picker.md §9.3, web-restore.md §4.4). It is not taken back; the next start finishes the
// restore.
func (server *Server) HaltForRestore() {
	server.haltedForRestore.Store(true)
}

// haltingForRestore answers every request but /health with WaitingForAStartWords once the server is
// halted for a restore (HaltForRestore): an API request in the API's one error shape, any other a
// page saying them.
func (server *Server) haltingForRestore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		if !server.haltedForRestore.Load() || request.URL.Path == Prefix+"/health" {
			next.ServeHTTP(writer, request)
			return
		}
		if request.URL.Path == Prefix || strings.HasPrefix(request.URL.Path, Prefix+"/") {
			writeErrorAnswer(writer, newError(http.StatusServiceUnavailable, CodeWaitingForAStart,
				WaitingForAStartWords))
			return
		}
		writer.Header().Set("Content-Type", "text/html; charset=utf-8")
		writer.WriteHeader(http.StatusServiceUnavailable)
		_, _ = writer.Write([]byte(waitingForAStartPage)) //nolint:errcheck // the client went; nothing to tell
	})
}

// waitingForAStartPage is the page a halted server answers a page's address with.
const waitingForAStartPage = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
	"<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Orpheum</title></head>" +
	"<body><p>" + WaitingForAStartWords + ".</p></body></html>\n"
