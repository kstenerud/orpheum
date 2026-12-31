// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"context"
	"fmt"
	"strings"

	"github.com/pion/webrtc/v4"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// offeredBy is the way an offer reached the core: its own offer endpoint (Answer) or a discovery
// (AnswerRelayed).
type offeredBy int

const (
	offerOwn offeredBy = iota
	offerRelayed
)

// offerKey names the peer connection an offer is from: the DTLS fingerprint its certificate has, the
// session id of its SDP's origin line, which the browser keeps across that connection's re-offers and
// draws at random for each new one (RFC 9429 §5.2.1), the way it came, and its page's origin. Empty,
// it names none.
type offerKey struct {
	fingerprint string
	sessionID   string
	via         offeredBy
	pageOrigin  string
}

// offerKeyOf is the key of offerSDP, which came by way of via from pageOrigin; the zero key when it
// names no fingerprint or no session id.
func offerKeyOf(offerSDP string, via offeredBy, pageOrigin string) offerKey {
	fingerprint := FingerprintOf(offerSDP)
	sessionID := sessionIDOf(offerSDP)
	if fingerprint == "" || sessionID == "" {
		return offerKey{}
	}
	return offerKey{fingerprint: fingerprint, sessionID: sessionID, via: via, pageOrigin: pageOrigin}
}

// sessionIDOf is the session id of an SDP's origin line ("o=<user> <session id> <version> ..."), or
// empty for none.
func sessionIDOf(sdp string) string {
	for line := range strings.SplitSeq(strings.ReplaceAll(sdp, "\r\n", "\n"), "\n") {
		if origin, isOrigin := strings.CutPrefix(line, "o="); isOrigin {
			if fields := strings.Fields(origin); len(fields) >= 2 {
				return fields[1]
			}
			return ""
		}
	}
	return ""
}

// iceUfragOf is the first ICE username fragment an SDP names ("a=ice-ufrag:<fragment>"), or empty for
// none.
func iceUfragOf(sdp string) string {
	for line := range strings.SplitSeq(strings.ReplaceAll(sdp, "\r\n", "\n"), "\n") {
		if fragment, isUfrag := strings.CutPrefix(line, "a=ice-ufrag:"); isUfrag {
			return strings.TrimSpace(fragment)
		}
	}
	return ""
}

// restartedFor is the connection held whose first offer had key, and its record, when offerSDP
// restarts its ICE: a restart's offer names new ICE credentials (RFC 8445 §9), so an offer naming the
// ones the connection has is not one, and makes a connection of its own as before; nil for none.
func (server *Server) restartedFor(key offerKey, offerSDP string) (*webrtc.PeerConnection, *heldConnection) {
	if key == (offerKey{}) {
		return nil, nil
	}
	server.mutex.Lock()
	connection := server.offered[key]
	record := server.held[connection]
	server.mutex.Unlock()
	if connection == nil {
		return nil, nil
	}
	remote := connection.RemoteDescription()
	if remote == nil || iceUfragOf(remote.SDP) == iceUfragOf(offerSDP) {
		return nil, nil
	}
	return connection, record
}

// keepOffered names connection, still held, by its first offer's key, for its re-offers.
func (server *Server) keepOffered(key offerKey, connection *webrtc.PeerConnection) {
	if key == (offerKey{}) {
		return
	}
	server.mutex.Lock()
	defer server.mutex.Unlock()
	if server.connections[connection] {
		server.offered[key] = connection
	}
}

// restartICE answers a re-offer of a connection held, whose client's address changed under it or
// whose path stopped answering: its ICE restarts with the offer's credentials and candidates, while
// its DTLS and SCTP association, its channels and the requests on them carry on (pion reuses the
// association across an ICE restart). A Mac renewing its temporary IPv6 address on a Wi-Fi rejoin
// failed every connection on the old one, and every request on them (idiosyncrasies.md). A restart
// that fails leaves the connection as it was, for its client to give up.
func (server *Server) restartICE(
	ctx context.Context, connection *webrtc.PeerConnection, record *heldConnection, offerSDP string,
) (Description, error) {
	fields := []any{}
	if record != nil {
		fields = record.fields()
	}
	answer, err := server.answer(ctx, connection, offerSDP, nil)
	if err != nil {
		server.logger.WarnContext(ctx, "rtcapi: a connection's ICE restart failed",
			append(fields, slogx.EventKey, "rtcICERestartFailed", "error", err.Error())...)
		return Description{}, fmt.Errorf("restart a connection's ICE: %w", err)
	}
	server.logger.InfoContext(ctx, "rtcapi: a connection's ICE restarted at its client's re-offer",
		append(fields, slogx.EventKey, "rtcICERestarted")...)
	return answer, nil
}
