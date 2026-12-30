// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"sync"
	"time"

	"github.com/pion/webrtc/v4"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// endedMessage is the line each connection that connected logs as it ends, with its SCTP figures: so
// a slow connection says whether its window was cut, and how far, rather than leaving the Throughput
// probe's figure to be guessed at (webrtc-throughput-review-2026-10-28.md, fix 5; D397).
const endedMessage = "rtc connection ended"

// Why a connection ended, as its end line's cause says: so a connection the browser closed is told
// from one whose browser stopped answering, frozen in the background, asleep or off its network (a
// guest's Safari, 2026-11-02, whose end said neither).
const (
	endICEFailed      = "ice failed: the browser stopped answering"
	endBrowserClosed  = "the browser closed it"
	endCoreClosed     = "the core closed it"
	endCoreStopped    = "the core stopped"
	endCoreTurnedAway = "the core turned it away"
	endCoreIdle       = "the core closed it idle"
)

// endOfState is why a connection ended as its state ended it: failed is ICE's consent lapsing, the
// browser silent; closed is the core's own close.
func endOfState(state webrtc.PeerConnectionState) string {
	if state == webrtc.PeerConnectionStateFailed {
		return endICEFailed
	}
	return endCoreClosed
}

// connectionEnd is what a connection's end line needs from its connecting, and that it is said once.
type connectionEnd struct {
	mutex       sync.Mutex
	path        Path
	connectedAt time.Time
	said        bool
}

// connected notes that the connection connected at at, taking path.
func (end *connectionEnd) connected(path Path, at time.Time) {
	end.mutex.Lock()
	defer end.mutex.Unlock()
	end.path, end.connectedAt = path, at
}

// take is the path and the time of connecting, and whether the end is still to be said: once, and
// only for a connection that connected.
func (end *connectionEnd) take() (Path, time.Time, bool) {
	end.mutex.Lock()
	defer end.mutex.Unlock()
	if end.said || end.connectedAt.IsZero() {
		return "", time.Time{}, false
	}
	end.said = true
	return end.path, end.connectedAt, true
}

// sctpFigures are the fields of the end line from a connection's SCTP transport: what it sent and
// received, and its congestion window, smoothed round trip, receiver window and packet size at the
// end; and, from counts, its T3 timeouts, fast-retransmitted chunks and chunks RACK marked lost,
// which pion keeps unexported and the core reads from its log (sctpCounts, D737 §3, D744).
func sctpFigures(stats webrtc.SCTPTransportStats, counts *sctpCounts) []any {
	return []any{
		"bytesSent", stats.BytesSent, "bytesReceived", stats.BytesReceived,
		"cwndBytes", stats.CongestionWindow,
		"srttMs", float64(time.Duration(stats.SmoothedRoundTripTime*float64(time.Second)).Microseconds()) / 1000,
		"rwndBytes", stats.ReceiverWindow, "mtu", stats.MTU,
		"t3Timeouts", counts.t3Timeouts.Load(), "fastRetransmits", counts.fastRetransmits.Load(),
		"rackLost", counts.rackLost.Load(),
	}
}

// logEnded logs a connection's end line, once, if it connected, with why it ended and how many
// requests it carried, the one line of its end (the logging audit of 2026-12-01, B5): read while its
// SCTP association is still there, before the core closes the connection or as SCTP tells it
// closed, since pion drops the association, and every figure with it, when the connection is closed.
func (server *Server) logEnded(connection *webrtc.PeerConnection, held *heldConnection, cause string) {
	if held == nil {
		return
	}
	path, connectedAt, isToSay := held.end.take()
	if !isToSay {
		return
	}
	fields := append(held.fields(), pathField, string(path), "cause", cause,
		"durationMs", server.clock.Now().Sub(connectedAt).Milliseconds(), "requests", held.requests.Load())
	if sctp := connection.SCTP(); sctp != nil {
		fields = append(fields, sctpFigures(sctp.Stats(), &held.sctp)...)
	}
	server.logger.Info(endedMessage, append(fields, slogx.EventKey, "connectionEnded")...)
}

// endWithItsSCTP has a connection end as its SCTP does, its figures still there: the end line is
// read, and the connection, which carries nothing else, closed (settings' DisableCloseByDTLS). Every
// close of the core's own says its end first, so an SCTP that closes before is the browser's.
func (server *Server) endWithItsSCTP(connection *webrtc.PeerConnection, held *heldConnection) {
	connection.SCTP().OnClose(onEach(server, "rtcSCTPClosed", func(error) {
		// Closed whatever the line does, a panic in it too: its SCTP is gone.
		defer guard.Go(server.ctx, server.logger, "rtcClose", func() {
			_ = connection.Close() //nolint:errcheck // its SCTP is gone, closed either way
		})
		server.logEnded(connection, held, endBrowserClosed)
	}))
}
