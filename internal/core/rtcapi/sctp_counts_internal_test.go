// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"io"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/pion/logging"
	"github.com/pion/webrtc/v4"
)

// countedBytes is what the core sends over a link losing one full-size packet in sparseLossEvery,
// and sparseLossEvery is sparse enough that the packets after each lost one arrive to report it and
// have it resent fast. At lossEvery's rate most losses wait for a timeout instead: a run counted one
// to five fast retransmissions, none in one run in six on a loaded machine, and the timeouts, each
// twice the last, could outlast the wait.
const (
	countedBytes    = 1 << 20
	sparseLossEvery = 50
)

// A connection's loggers count its association's T3 timeouts, over a link that goes quiet for
// lossFor, and its fast-retransmitted chunks, over one that loses a packet in sparseLossEvery: pion keeps
// both counts unexported, and the end line has them from the lines its log is handed (D737 §3). It
// fails should pion reword the lines it counts by.
// Not parallel, as the lossy link's tests.
func TestSCTPCounts_CountALossyLinksTimeoutsAndRetransmits(t *testing.T) {
	quiet := settings(nil)
	quiet.LoggerFactory = &logging.DefaultLoggerFactory{Writer: io.Discard}
	synctest.Test(t, func(t *testing.T) {
		counts := &sctpCounts{}
		if arrived, _ := sendOverLossyLink(t, countedSettings(quiet, counts)); !arrived {
			t.Fatalf("the response did not arrive within the page's %v", pageSilentAtMost)
		}
		if timeouts := counts.t3Timeouts.Load(); timeouts == 0 {
			t.Errorf("a link quiet for %v counted no T3 timeout", lossFor)
		}
	})
	synctest.Test(t, func(t *testing.T) {
		counts := &sctpCounts{}
		link := newLossyLink(t, countedSettings(quiet, counts), lossyRoundTrip/2, func(count int64) bool {
			return count%sparseLossEvery == 0
		})
		defer link.end(t)
		link.core.OnDataChannel(func(channel *webrtc.DataChannel) {
			channel.OnOpen(func() {
				for range countedBytes / MaxMessageBytes {
					_ = channel.Send(make([]byte, MaxMessageBytes)) //nolint:errcheck // a lost send never arrives
				}
			})
		})
		channel, err := link.client.CreateDataChannel("counted", nil)
		if err != nil {
			t.Fatal(err)
		}
		arrived := make(chan struct{})
		var received atomic.Int64
		channel.OnMessage(func(message webrtc.DataChannelMessage) {
			if received.Add(int64(len(message.Data))) == countedBytes {
				close(arrived)
			}
		})
		connectPeers(t, link.client, link.core)
		select {
		case <-arrived:
		case <-time.After(pageSilentAtMost):
			t.Fatalf("the %d bytes did not arrive within %v", countedBytes, pageSilentAtMost)
		}
		if retransmits := counts.fastRetransmits.Load(); retransmits == 0 {
			t.Errorf("a link losing a packet in %d counted no fast retransmission", sparseLossEvery)
		}
	})
}
