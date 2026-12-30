// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"net/http"
	"strings"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// playlistContentType is an HLS playlist's media type.
const playlistContentType = "application/vnd.apple.mpegurl"

// etagLength is how many bytes of an answer's SHA-256 its ETag carries: 128 bits, more than any
// two answers to one path will ever collide in.
const etagLength = 16

// etagging gives every successful JSON or playlist answer to a GET under Prefix a strong ETag, the
// hash of the bytes sent, and answers a request whose If-None-Match names it with 304 and no body
// (D891 §3): a client polling a view that has not changed is sent nothing of it again. One
// mechanism for every operation, none per handler. It hashes the bytes as sent, after compressing,
// so a gzipped answer and the same one uncompressed have different tags, as a strong tag must. Any
// other answer (a chunk, a file's bytes, an error, one whose handler set its own ETag) passes
// through as it is written, unheld, its flushes reaching the client.
func (server *Server) etagging(next http.Handler) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		if request.Method != http.MethodGet || !strings.HasPrefix(request.URL.Path, Prefix+"/") ||
			request.Header.Get("Upgrade") != "" {
			next.ServeHTTP(writer, request)
			return
		}
		tagged := &taggedAnswer{ResponseWriter: writer, status: http.StatusOK}
		next.ServeHTTP(tagged, request)
		if err := tagged.send(request.Header.Get("If-None-Match")); err != nil {
			server.logger.DebugContext(request.Context(), "a tagged answer's client went away",
				slogx.EventKey, "taggedClientGone", "err", err)
		}
	})
}

// taggedAnswer decides, at its answer's first status or byte, whether to hold the answer to tag it:
// a 200 of JSON or a playlist with no ETag of its own is held; anything else is passed through.
type taggedAnswer struct {
	http.ResponseWriter

	status  int
	decided bool
	holding bool
	body    bytes.Buffer
}

// decide decides, once, whether the answer is held, by its status and its headers as they stand.
func (tagged *taggedAnswer) decide(status int) {
	if tagged.decided {
		return
	}
	tagged.decided, tagged.status = true, status
	header := tagged.Header()
	media, _, _ := strings.Cut(header.Get("Content-Type"), ";")
	tagged.holding = status == http.StatusOK && header.Get("ETag") == "" &&
		(isJSON(media) || strings.EqualFold(strings.TrimSpace(media), playlistContentType))
	if !tagged.holding {
		tagged.ResponseWriter.WriteHeader(status)
	}
}

// WriteHeader holds the status of an answer held, and sends any other's.
func (tagged *taggedAnswer) WriteHeader(status int) { tagged.decide(status) }

// Write holds the body of an answer held, and sends any other's.
func (tagged *taggedAnswer) Write(data []byte) (int, error) {
	tagged.decide(http.StatusOK)
	if tagged.holding {
		return tagged.body.Write(data) //nolint:wrapcheck // a buffer's write never fails
	}
	return tagged.ResponseWriter.Write(data) //nolint:wrapcheck // the connection's own error
}

// Flush flushes an answer passed through, where the writer can: a relayed chunk is streamed as it
// arrives. An answer held is sent whole at its end.
func (tagged *taggedAnswer) Flush() {
	if !tagged.decided || tagged.holding {
		return
	}
	if flusher, isFlusher := tagged.ResponseWriter.(http.Flusher); isFlusher {
		flusher.Flush()
	}
}

// Unwrap is the writer wrapped, for http.ResponseController's deadlines.
func (tagged *taggedAnswer) Unwrap() http.ResponseWriter { return tagged.ResponseWriter }

// send sends an answer held, tagged: 304 with no body when ifNoneMatch names its tag. An answer
// passed through has been sent already; one that wrote nothing at all is sent as its status alone.
func (tagged *taggedAnswer) send(ifNoneMatch string) error {
	if !tagged.decided {
		tagged.decide(tagged.status)
	}
	if !tagged.holding {
		return nil
	}
	header := tagged.Header()
	tag := etagOf(tagged.body.Bytes())
	header.Set("ETag", tag)
	if etagMatches(ifNoneMatch, tag) {
		for _, name := range []string{"Content-Type", "Content-Length", "Content-Encoding"} {
			header.Del(name)
		}
		tagged.ResponseWriter.WriteHeader(http.StatusNotModified)
		return nil
	}
	tagged.ResponseWriter.WriteHeader(tagged.status)
	_, err := tagged.ResponseWriter.Write(tagged.body.Bytes())
	return err //nolint:wrapcheck // the connection's own error, only logged
}

// etagOf is the strong ETag of body: its SHA-256's first etagLength bytes, quoted.
func etagOf(body []byte) string {
	sum := sha256.Sum256(body)
	return `"` + base64.RawURLEncoding.EncodeToString(sum[:etagLength]) + `"`
}

// etagMatches is whether an If-None-Match names tag: "*", or a list holding it, compared weakly
// as RFC 9110 §13.1.2 has a GET's If-None-Match compared.
func etagMatches(ifNoneMatch, tag string) bool {
	for each := range strings.SplitSeq(ifNoneMatch, ",") {
		each = strings.TrimPrefix(strings.TrimSpace(each), "W/")
		if each == "*" || each == tag {
			return true
		}
	}
	return false
}
