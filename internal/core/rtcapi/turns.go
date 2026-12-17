// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"context"
	"slices"
	"sync"
	"time"

	"github.com/pion/webrtc/v4"
)

// sendTurnsCapWindows is how many congestion windows a connection's responses may hand SCTP together:
// one in flight and one ready behind it (D737 §3).
const sendTurnsCapWindows = 2

// sendTurnsPoll is how often a writer waiting for its turn looks again when nothing woke it: bytes
// SCTP releases for a channel no writer still watches (a closed one's) wake no one.
const sendTurnsPoll = 10 * time.Millisecond

// sendTurns hands a connection's response bodies to SCTP one message at a time, in turns between its
// channels, while what SCTP holds for the whole connection stays within about twice its congestion
// window (D737 §3). Pion queues a connection's messages in one queue, sent in order to a browser,
// which negotiates no interleaving: a message handed to it is sent before any handed after, even
// when its request was given up, so what is handed is held to what the link sends in a round trip
// or two.
type sendTurns struct {
	window   window
	buffered func() int
	mutex    sync.Mutex
	// waiting is the writers waiting for a turn, first the one whose turn it is.
	waiting []*turn
	// changed is closed, and replaced, when a turn ends or SCTP releases bytes.
	changed chan struct{}
}

// turn marks one writer's place among those waiting; it has a size, so no two are the same pointer.
type turn struct{ _ byte }

// newSendTurns hands connection's response bodies to SCTP in turns, capped by its window.
func newSendTurns(connection *webrtc.PeerConnection) *sendTurns {
	return &sendTurns{
		window: sctpWindow(connection),
		buffered: func() int {
			sctp := connection.SCTP()
			if sctp == nil {
				return 0
			}
			return sctp.BufferedAmount()
		},
		changed: make(chan struct{}),
	}
}

// messageBytes is the most a body message holds: a congestion window, never narrower than the
// narrowest it gets, nor wider than MaxMessageBytes; MaxMessageBytes on nil turns.
func (turns *sendTurns) messageBytes() int {
	if turns == nil {
		return MaxMessageBytes
	}
	cwnd, _ := turns.window()
	if cwnd == 0 {
		return MaxMessageBytes
	}
	return min(MaxMessageBytes, max(int(cwnd), sctpLeastWindowBytes))
}

// take waits for a turn to hand SCTP a message of size bytes: until every writer before it has had
// its turn and what SCTP holds has room for it, or until ctx ends. The turn lasts until done is
// called, once the message is handed. With nil turns, every message has its turn at once.
func (turns *sendTurns) take(ctx context.Context, size int) (done func(), err error) {
	if turns == nil {
		return func() {}, nil
	}
	mine := &turn{}
	turns.mutex.Lock()
	turns.waiting = append(turns.waiting, mine)
	turns.mutex.Unlock()
	poll := time.NewTimer(sendTurnsPoll)
	defer poll.Stop()
	for {
		turns.mutex.Lock()
		isFirst := turns.waiting[0] == mine
		changed := turns.changed
		turns.mutex.Unlock()
		if isFirst && turns.hasRoom(size) {
			return func() { turns.leave(mine) }, nil
		}
		select {
		case <-changed:
		case <-poll.C:
			poll.Reset(sendTurnsPoll)
		case <-ctx.Done():
			turns.leave(mine)
			return nil, ctx.Err()
		}
	}
}

// hasRoom is whether SCTP may be handed size more bytes: it holds none, or the window has room for
// them; a connection with no window yet has room.
func (turns *sendTurns) hasRoom(size int) bool {
	cwnd, _ := turns.window()
	if cwnd == 0 {
		return true
	}
	held := turns.buffered()
	return held == 0 || held+size <= sendTurnsCapWindows*int(cwnd)
}

// leave ends a writer's turn, or its wait for one, and wakes those waiting.
func (turns *sendTurns) leave(mine *turn) {
	turns.mutex.Lock()
	defer turns.mutex.Unlock()
	turns.waiting = slices.DeleteFunc(turns.waiting, func(waiting *turn) bool { return waiting == mine })
	turns.wakeLocked()
}

// released wakes the writers waiting: SCTP released some of what it held.
func (turns *sendTurns) released() {
	if turns == nil {
		return
	}
	turns.mutex.Lock()
	defer turns.mutex.Unlock()
	turns.wakeLocked()
}

func (turns *sendTurns) wakeLocked() {
	close(turns.changed)
	turns.changed = make(chan struct{})
}
