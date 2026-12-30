// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"sync"
	"time"

	"github.com/pion/webrtc/v4"

	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// requestsInFlight counts a connection's requests being served, from the channel taking one to its
// handler's end, and says how long it has gone with none: a request in flight is a response being
// sent, a film's included, or a socket open (the together socket, the presence socket), which keep
// the connection in use; a channel its client holds open after its response does not. Once the
// connection is closed as idle it takes no more. Its ended closes when the connection ends, which
// ends the wait to close it idle.
type requestsInFlight struct {
	mutex     sync.Mutex
	count     int
	idleSince time.Time
	isClosed  bool
	ended     chan struct{}
	endOnce   sync.Once
}

// newRequestsInFlight is a connection's count, none in flight, idle from since.
func newRequestsInFlight(since time.Time) *requestsInFlight {
	return &requestsInFlight{idleSince: since, ended: make(chan struct{})}
}

// connectionEnded says the connection ended, however: there is nothing left to close idle.
func (requests *requestsInFlight) connectionEnded() {
	requests.endOnce.Do(func() { close(requests.ended) })
}

// begin takes a request unless limit are in flight already or the connection was closed as idle.
func (requests *requestsInFlight) begin(limit int) bool {
	requests.mutex.Lock()
	defer requests.mutex.Unlock()
	if requests.isClosed || requests.count >= limit {
		return false
	}
	requests.count++
	return true
}

// end ends a request at now, from which the connection is idle when it was the last.
func (requests *requestsInFlight) end(now time.Time) {
	requests.mutex.Lock()
	defer requests.mutex.Unlock()
	requests.count--
	if requests.count == 0 {
		requests.idleSince = now
	}
}

// startIdle has the connection idle from now, unless a request is in flight: from its connecting,
// not its offer.
func (requests *requestsInFlight) startIdle(now time.Time) {
	requests.mutex.Lock()
	defer requests.mutex.Unlock()
	if requests.count == 0 {
		requests.idleSince = now
	}
}

// howMany is how many requests are in flight.
func (requests *requestsInFlight) howMany() int {
	requests.mutex.Lock()
	defer requests.mutex.Unlock()
	return requests.count
}

// wasClosedIdle is whether the connection was closed as idle.
func (requests *requestsInFlight) wasClosedIdle() bool {
	requests.mutex.Lock()
	defer requests.mutex.Unlock()
	return requests.isClosed
}

// closeIfIdleFor closes the connection to requests, and says so, when it has had none in flight for
// bound at now; otherwise it says how long until it may have: bound while one is in flight.
func (requests *requestsInFlight) closeIfIdleFor(now time.Time, bound time.Duration) (left time.Duration, closes bool) {
	requests.mutex.Lock()
	defer requests.mutex.Unlock()
	if requests.count > 0 {
		return bound, false
	}
	if left = requests.idleSince.Add(bound).Sub(now); left > 0 {
		return left, false
	}
	requests.isClosed = true
	return 0, true
}

// closeWhenIdle closes a held connection once it has had no request in flight for bound
// (idleClosesAfter), saying so on its end line, unless it ends first. Timed by the server's clock.
func (server *Server) closeWhenIdle(connection *webrtc.PeerConnection, held *heldConnection, bound time.Duration) {
	requests := held.inFlight
	requests.startIdle(server.clock.Now())
	timer := server.clock.NewTimer(bound)
	guard.Go(server.ctx, server.logger, "rtcIdleClose", func() {
		defer timer.Stop()
		if !server.awaitIdle(timer, requests, bound) {
			return
		}
		// Closed whatever the line does, a panic in it too.
		defer func() { _ = connection.Close() }() //nolint:errcheck // idle, closed either way
		server.logEnded(connection, held, endCoreIdle)
		server.forget(connection)
	})
}

// awaitIdle waits on timer until requests has been idle for bound, and says whether it was, or
// the connection or the server ended first.
func (server *Server) awaitIdle(timer clock.Timer, requests *requestsInFlight, bound time.Duration) bool {
	for {
		select {
		case <-timer.C():
		case <-requests.ended:
			return false
		case <-server.ctx.Done():
			return false
		}
		left, closes := requests.closeIfIdleFor(server.clock.Now(), bound)
		if closes {
			return true
		}
		timer.Reset(left)
	}
}
