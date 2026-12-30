// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"net"
	"time"

	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/platform/clock"
)

// Bounds are a server's bounds on each connection, set shorter than the core's for the tests.
type Bounds struct {
	ConnectWithin   time.Duration
	PerSource       int
	Channels        int
	RequestDeadline time.Duration
	IdleClosesAfter time.Duration
	AnswerLingers   time.Duration
}

// IdleClosesAfter is how long a held connection may go with no request in flight before the core
// closes it.
const IdleClosesAfter = idleClosesAfter

// SetBounds sets server's bounds; a zero field keeps the core's.
func SetBounds(server *Server, set Bounds) {
	server.mutex.Lock()
	defer server.mutex.Unlock()
	if set.ConnectWithin > 0 {
		server.bounds.connectWithin = set.ConnectWithin
	}
	if set.PerSource > 0 {
		server.bounds.perSource = set.PerSource
	}
	if set.Channels > 0 {
		server.bounds.channels = set.Channels
	}
	if set.RequestDeadline > 0 {
		server.bounds.requestDeadline = set.RequestDeadline
	}
	if set.IdleClosesAfter > 0 {
		server.bounds.idleClosesAfter = set.IdleClosesAfter
	}
	if set.AnswerLingers > 0 {
		server.bounds.answerLingers = set.AnswerLingers
	}
}

// SetClock has server time what it times by clock.
func SetClock(server *Server, set clock.Clock) {
	server.mutex.Lock()
	defer server.mutex.Unlock()
	server.clock = set
}

// AnswerOnLoopback has server's own offer endpoint answer on the loopback alone, for a test whose
// client is on it too (rtcapitest.OnLoopback): on a machine with container networks, Docker
// masquerades traffic between the machine's own addresses, so a pair through one of them showed the
// server another address than the client's, and the test depended on the machine's containers.
func AnswerOnLoopback(server *Server) {
	engine := settings(server.pacer)
	engine.SetIncludeLoopbackCandidate(true)
	engine.SetIPFilter(func(ip net.IP) bool { return ip.IsLoopback() })
	server.engine.Store(&engine)
}

// ConnectionCount is how many connections server holds.
func ConnectionCount(server *Server) int {
	server.mutex.Lock()
	defer server.mutex.Unlock()
	return len(server.connections)
}

// RequestsInFlight is how many requests server's connections are serving.
func RequestsInFlight(server *Server) int {
	server.mutex.Lock()
	defer server.mutex.Unlock()
	count := 0
	for _, held := range server.held {
		held.inFlight.mutex.Lock()
		count += held.inFlight.count
		held.inFlight.mutex.Unlock()
	}
	return count
}

// CheckRelayedOffer is checkRelayedOffer as a release takes an offer: only addresses from outside.
func CheckRelayedOffer(sdp string) (string, error) {
	return checkRelayedOffer(sdp, func(ip net.IP) bool { return isFromOutside(ip, home.InterfaceNetworks) })
}

// IsFromOutside is isFromOutside.
var IsFromOutside = isFromOutside

// ChecksRelayed is checksRelayed.
func (server *Server) ChecksRelayed(ip net.IP) bool { return server.checksRelayed(ip) }

// SetPacerClock has server's pacer time its waits by set: a fake clock's time then moves on by
// every wait the pacer makes.
func SetPacerClock(server *Server, set clock.Clock) {
	server.pacer.mutex.Lock()
	defer server.pacer.mutex.Unlock()
	server.pacer.clock = set
}

// AskedFraming is askedFraming.
const AskedFraming = askedFraming

// RelayWait and RelayLeftOutFor are relayWait and relayLeftOutFor.
const (
	RelayWait       = relayWait
	RelayLeftOutFor = relayLeftOutFor
)

// AnswerOnNoAddress has server's own offer endpoint gather no address of its own: an answer through
// a relay that gives nothing then has no candidate at all.
func AnswerOnNoAddress(server *Server) {
	engine := settings(server.pacer)
	engine.SetIPFilter(func(net.IP) bool { return false })
	server.engine.Store(&engine)
}
