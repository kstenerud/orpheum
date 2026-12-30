// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"context"
	"fmt"
	"net/netip"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/pion/webrtc/v4"
)

// heldConnection is what the log says of one connection the core holds: a number to know it by
// across lines, since when, how many requests it carried, and whose it is once a request of it
// was signed in (NoteClient). The owner's network was turned away past its share of 16 with four
// browsers open (staging, 2026-10-25), and nothing said whose the 16 were.
type heldConnection struct {
	number   int64
	openedAt time.Time
	requests atomic.Int64
	client   atomic.Pointer[signedIn]
	// streamClosedAt is when the last channel of each SCTP stream closed, for a channel that reuses
	// the stream to say how soon (answerWatch).
	streamsMutex   sync.Mutex
	streamClosedAt map[uint16]time.Time
	// end is what its end line needs, and whether it was said (logEnded).
	end connectionEnd
	// pacedTo is the client's end the pacer follows for it, nil for none (paceTo). It is set, and
	// asked is, holding paceMutex: asked is the pace its requests last asked (PaceAt), which paceTo
	// applies, since a request can ask before the connection's state says it connected.
	paceMutex sync.Mutex
	pacedTo   atomic.Pointer[netip.AddrPort]
	asked     uint32
	// sctp is what its SCTP association counted that pion keeps to itself, for its end line.
	sctp sctpCounts
	// relayedVia is the address of the relay its selected pair goes through, nil while it goes through
	// none (relayOf).
	relayedVia atomic.Pointer[netip.Addr]
	// reflexive are the public addresses the client's server-reflexive candidates named, as its
	// connection connected (noteReflexive).
	reflexive atomic.Pointer[[]netip.Addr]
	// inFlight counts its requests being served, which its idle bound is timed by (closeWhenIdle).
	inFlight *requestsInFlight
}

// ClientReflexive are the public addresses the client of the connection a request over WebRTC came
// on named in its server-reflexive candidates: where a STUN server saw it, which a relayed
// connection's own addresses, the relay's, do not say (D770). None for a request over plain HTTP, or
// a client that named none, as one on a network that lets only TCP reach the relay.
func ClientReflexive(ctx context.Context) []netip.Addr {
	held, isHeld := ctx.Value(heldKey{}).(*heldConnection)
	if !isHeld || held == nil {
		return nil
	}
	if reflexive := held.reflexive.Load(); reflexive != nil {
		return *reflexive
	}
	return nil
}

// noteReflexive keeps the public addresses the client's server-reflexive candidates in report name.
func (held *heldConnection) noteReflexive(report webrtc.StatsReport) {
	if held == nil {
		return
	}
	reflexive := clientReflexiveOf(report)
	held.reflexive.Store(&reflexive)
}

// clientReflexiveOf are the distinct addresses of the client's server-reflexive candidates in report,
// sorted.
func clientReflexiveOf(report webrtc.StatsReport) []netip.Addr {
	var found []netip.Addr
	for _, stats := range report {
		candidate, isCandidate := stats.(webrtc.ICECandidateStats)
		if !isCandidate || candidate.Type != webrtc.StatsTypeRemoteCandidate ||
			candidate.CandidateType != webrtc.ICECandidateTypeSrflx {
			continue
		}
		address, err := netip.ParseAddr(candidate.IP)
		if err != nil {
			continue
		}
		address = address.Unmap().WithZone("")
		if !slices.Contains(found, address) {
			found = append(found, address)
		}
	}
	slices.SortFunc(found, netip.Addr.Compare)
	return found
}

// RelayedVia is the address of the relay the connection a request over WebRTC came on goes through,
// for its playback's route (D761 §6): false for a request over plain HTTP, or on a connection whose
// selected pair goes through no relay.
func RelayedVia(ctx context.Context) (netip.Addr, bool) {
	held, isHeld := ctx.Value(heldKey{}).(*heldConnection)
	if !isHeld || held == nil {
		return netip.Addr{}, false
	}
	relay := held.relayedVia.Load()
	if relay == nil {
		return netip.Addr{}, false
	}
	return *relay, true
}

// noteRelay keeps the relay pair goes through as the one held's requests go through, none for a pair
// through none or no pair.
func (held *heldConnection) noteRelay(pair *webrtc.ICECandidatePair) {
	if held == nil {
		return
	}
	if pair == nil {
		held.relayedVia.Store(nil)
		return
	}
	relay, isRelayed := relayOf(pair.Local, pair.Remote)
	if !isRelayed {
		held.relayedVia.Store(nil)
		return
	}
	held.relayedVia.Store(&relay)
}

// relayOf is the address of the relay a selected pair goes through: the core's end's, the relay it
// was given an address at, else the client's; false for a pair through none. A relayed candidate's
// address is the one the relay gave it, the relay's own IP.
func relayOf(local, remote *webrtc.ICECandidate) (netip.Addr, bool) {
	for _, end := range []*webrtc.ICECandidate{local, remote} {
		if end == nil || end.Typ != webrtc.ICECandidateTypeRelay {
			continue
		}
		if address, err := netip.ParseAddr(end.Address); err == nil {
			return address.Unmap(), true
		}
	}
	return netip.Addr{}, false
}

// newHeldConnection is the record of the connection numbered number, opened at at.
func newHeldConnection(number int64, at time.Time) *heldConnection {
	return &heldConnection{number: number, openedAt: at, inFlight: newRequestsInFlight(at)}
}

// signedIn is whose a connection is: the user and the device of its first signed-in request.
type signedIn struct {
	userID, deviceID int64
}

// fields are the connection's fields on each line of it: its number as connectionId, whether a
// request of it was signed in, and then whose it is, as userId and deviceId, so its lines are found
// by one key and joined to the person and device without reading a name that changes partway
// through its life (the logging audit of 2026-12-01, C3). A nil held has none.
func (held *heldConnection) fields() []any {
	if held == nil {
		return nil
	}
	whose := held.client.Load()
	if whose == nil {
		return []any{"connectionId", held.number, "isSignedIn", false}
	}
	return []any{
		"connectionId", held.number, "isSignedIn", true, "userId", whose.userID, "deviceId", whose.deviceID,
	}
}

// name is how a list of connections in the log names one: its number, and whose it is where known.
func (held *heldConnection) name() string {
	if whose := held.client.Load(); whose != nil {
		return fmt.Sprintf("c%d (user %d device %d)", held.number, whose.userID, whose.deviceID)
	}
	return fmt.Sprintf("c%d (no sign-in yet)", held.number)
}

// streamClosed notes that the channel of stream id closed at at.
func (held *heldConnection) streamClosed(id uint16, at time.Time) {
	held.streamsMutex.Lock()
	defer held.streamsMutex.Unlock()
	if held.streamClosedAt == nil {
		held.streamClosedAt = map[uint16]time.Time{}
	}
	held.streamClosedAt[id] = at
}

// sinceStreamClosed is how long before at the last channel of stream id closed, and whether one did.
func (held *heldConnection) sinceStreamClosed(id uint16, at time.Time) (time.Duration, bool) {
	held.streamsMutex.Lock()
	defer held.streamsMutex.Unlock()
	closedAt, wasClosed := held.streamClosedAt[id]
	return at.Sub(closedAt), wasClosed
}

// heldKey carries a request's connection record in its context.
type heldKey struct{}

// withHeld marks ctx as a request on held's connection, and counts the request.
func withHeld(ctx context.Context, held *heldConnection) context.Context {
	if held == nil {
		return ctx
	}
	held.requests.Add(1)
	return context.WithValue(ctx, heldKey{}, held)
}

// NoteClient names whose connection a request over WebRTC came on, the first time a request of it
// is signed in, by its user and device: the core's handler calls it as it authenticates. A request
// over plain HTTP, or on a connection already named, changes nothing.
func NoteClient(ctx context.Context, userID, deviceID int64) {
	held, isHeld := ctx.Value(heldKey{}).(*heldConnection)
	if !isHeld || held == nil {
		return
	}
	held.client.CompareAndSwap(nil, &signedIn{userID: userID, deviceID: deviceID})
}

// namesOf is the log's line of connections: each name, sorted by number.
func namesOf(held []*heldConnection) string {
	sorted := slices.Clone(held)
	slices.SortFunc(sorted, func(first, second *heldConnection) int {
		return int(first.number - second.number)
	})
	names := make([]string, 0, len(sorted))
	for _, each := range sorted {
		names = append(names, each.name())
	}
	return strings.Join(names, ", ")
}
