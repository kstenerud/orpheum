// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"encoding/json"
	"io"
	"log/slog"
	"net"
	"net/http"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/pion/logging"
	"github.com/pion/transport/v5/vnet"
	"github.com/pion/webrtc/v4"

	"github.com/kstenerud/orpheum/internal/testutil"
)

// pageSilentAtMost is the page's silentAtMostMs (web/packages/sdk's rtc-request.ts): a request that
// hears nothing for it is given up.
const pageSilentAtMost = 40 * time.Second

// lossFor is how long the lossy link, the owner's train (2026-11-13), loses every full-size packet
// the core sends: past pion's own fifth resend (1+2+4+8+16 = 31 s), whose sixth then waits 32 s
// more, past pageSilentAtMost.
const lossFor = 32 * time.Second

// fullSizeBytes is the least a datagram the lossy link loses holds: an SCTP packet of data is about
// sctpPacketBytes, and a STUN check, a SACK or a heartbeat is a few dozen bytes.
const fullSizeBytes = 600

// lossyResponseBytes is the response the core sends as the loss begins: a few packets.
const lossyResponseBytes = 16 << 10

// On a link losing every full-size packet the core sends for lossFor, a response sent as the loss
// begins still reaches the page before it gives the request up, and the core's send window stays
// sctpLeastWindowBytes wide through the loss: its resends wait at most sctpResendCeiling.
// Not parallel: vnet counts its MAC addresses in a package variable it does not lock
// (transport v5.1.1's net.go, newMACAddress), so two virtual networks made at once race.
func TestSettings_AResponseOverALossyLinkArrivesBeforeThePageGivesUp(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		arrived, windowBytes := sendOverLossyLink(t, settings(nil))
		if !arrived {
			t.Errorf("the response did not arrive within the page's %v", pageSilentAtMost)
		}
		if windowBytes < sctpLeastWindowBytes {
			t.Errorf("the core's send window through the loss = %d bytes; want at least %d",
				windowBytes, sctpLeastWindowBytes)
		}
	})
}

// The same link with pion's own settings goes quiet past the page's limit, its window one packet: the
// harness shows the loss the core's settings answer.
// Not parallel, as the test above.
func TestSettings_PionsOwnGoQuietOverALossyLinkPastThePagesLimit(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		arrived, windowBytes := sendOverLossyLink(t, webrtc.SettingEngine{})
		if arrived {
			t.Errorf("the response arrived within the page's %v with pion's own settings", pageSilentAtMost)
		}
		if windowBytes != sctpPacketBytes {
			t.Errorf("pion's own send window through the loss = %d bytes; want one packet, %d",
				windowBytes, sctpPacketBytes)
		}
	})
}

// The call D737 §3 records: a link of 300 ms round trip, losing one full-size packet the core sends
// in lossEvery, and a response the player gave up as it asked for the next chunk.
const (
	lossyRoundTrip       = 300 * time.Millisecond
	lossEvery            = 8
	givenUpResponseBytes = 4 << 20
	askedAgainBytes      = 100
	givenUpLeavesWithin  = 3 * time.Second
)

// A response its player gave up, closing its channel, leaves the connection within seconds: what the
// core handed SCTP for it is about two windows, not the client's whole credit, as when each response
// filled its channel's buffer. A browser negotiates no message interleaving, so a request it asks
// next waits behind every byte still queued; two pion peers interleave, so the request asked again
// here arrives either way, and the test measures the queue it would have waited behind (D737 §3).
// Not parallel, as the tests above.
func TestChannel_AGivenUpResponseLeavesTheConnectionWithinSeconds(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		link := newLossyLink(t, settings(nil), lossyRoundTrip/2, func(count int64) bool {
			return count%lossEvery == 0
		})
		defer link.end(t)
		handler := http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
			size := askedAgainBytes
			if request.URL.Path == "/given-up" {
				size = givenUpResponseBytes
			}
			_, _ = writer.Write(make([]byte, size)) //nolint:errcheck // a given-up response fails, as it should
		})
		logger := slog.New(slog.DiscardHandler)
		turns := newSendTurns(link.core)
		link.core.OnDataChannel(func(channel *webrtc.DataChannel) {
			serveChannel(t.Context(), handler, channel, func() string { return "10.0.0.3:5000" }, logger,
				servedChannel{deadline: time.Minute, ended: func() {}, turns: turns})
		})
		givenUp, firstBody := askOverLink(t, link.client, "/given-up", 1)
		connectPeers(t, link.client, link.core)
		select {
		case <-firstBody:
		case <-time.After(pageSilentAtMost):
			t.Fatal("the given-up response's first message did not arrive")
		}
		closeQuietly(t, "the given-up request's channel", givenUp.Close)
		late := time.After(givenUpLeavesWithin)

		_, arrived := askOverLink(t, link.client, "/asked-again", askedAgainBytes)
		select {
		case <-arrived:
		case <-time.After(pageSilentAtMost):
			t.Errorf("the request asked again did not arrive within %v", pageSilentAtMost)
		}
		for link.core.SCTP().BufferedAmount() > 0 {
			select {
			case <-late:
				t.Fatalf("the connection still held %d bytes %v after the given-up response's channel closed",
					link.core.SCTP().BufferedAmount(), givenUpLeavesWithin)
			case <-time.After(10 * time.Millisecond):
			}
		}
	})
}

// askOverLink opens a channel on client that asks for path as it opens, and is told once at least
// bodyBytes of its response's body arrived.
func askOverLink(t *testing.T, client *webrtc.PeerConnection, path string, bodyBytes int) (
	*webrtc.DataChannel, <-chan struct{},
) {
	t.Helper()
	channel, err := client.CreateDataChannel(path, nil)
	if err != nil {
		t.Fatal(err)
	}
	head, err := json.Marshal(RequestHead{
		Method: http.MethodGet, Path: path,
		Headers: http.Header{"Content-Length": {"0"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	channel.OnOpen(func() { _ = channel.SendText(string(head)) }) //nolint:errcheck // a failed ask never arrives
	arrived := make(chan struct{}, 1)
	var received atomic.Int64
	channel.OnMessage(func(message webrtc.DataChannelMessage) {
		if message.IsString || len(message.Data) == 0 {
			return
		}
		if total := received.Add(int64(len(message.Data))); total >= int64(bodyBytes) {
			select {
			case arrived <- struct{}{}:
			default:
			}
		}
	})
	return channel, arrived
}

// sendOverLossyLink connects a client to a peer with the core's settings over a virtual network,
// has the core send a response as the link starts losing every full-size packet it sends, heals the
// link lossFor later, and says whether the response arrived within pageSilentAtMost of being sent,
// and the core's send window just before the link healed.
func sendOverLossyLink(t *testing.T, core webrtc.SettingEngine) (arrived bool, windowBytes uint32) {
	t.Helper()
	var lossy atomic.Bool
	link := newLossyLink(t, core, 0, func(int64) bool { return lossy.Load() })
	defer link.end(t)

	opened := make(chan *webrtc.DataChannel, 1)
	link.core.OnDataChannel(func(channel *webrtc.DataChannel) {
		channel.OnOpen(func() { opened <- channel })
	})
	received := make(chan struct{}, 1)
	channel, err := link.client.CreateDataChannel("lossy", nil)
	if err != nil {
		t.Fatal(err)
	}
	channel.OnMessage(func(message webrtc.DataChannelMessage) {
		if len(message.Data) == lossyResponseBytes {
			received <- struct{}{}
		}
	})
	connectPeers(t, link.client, link.core)

	var sender *webrtc.DataChannel
	select {
	case sender = <-opened:
	case <-time.After(10 * time.Second):
		t.Fatal("the channel did not open")
	}
	lossy.Store(true)
	if err = sender.Send(make([]byte, lossyResponseBytes)); err != nil {
		t.Fatal(err)
	}
	time.Sleep(lossFor)
	windowBytes = sendWindowBytes(link.core)
	lossy.Store(false)
	select {
	case <-received:
		return true, windowBytes
	case <-time.After(pageSilentAtMost - lossFor):
		return false, windowBytes
	}
}

// lossyLink is a client's peer and a peer with the core's settings over a virtual network.
type lossyLink struct {
	router          *vnet.Router
	core, client    *webrtc.PeerConnection
	coreHeardTheEnd chan struct{}
}

// newLossyLink makes the virtual network and the two peers, unconnected, the core's with core's
// settings: each packet is delayed delay one way, and a full-size packet the core sends is lost when
// loses, told its count among them from 1, says so.
func newLossyLink(t *testing.T, core webrtc.SettingEngine, delay time.Duration, loses func(int64) bool) *lossyLink {
	t.Helper()
	quiet := &logging.DefaultLoggerFactory{Writer: io.Discard}
	router, err := vnet.NewRouter(&vnet.RouterConfig{CIDR: "10.0.0.0/24", MinDelay: delay, LoggerFactory: quiet})
	if err != nil {
		t.Fatal(err)
	}
	coreIP := net.ParseIP("10.0.0.2")
	coreNet := addVirtualNet(t, router, coreIP.String())
	clientNet := addVirtualNet(t, router, "10.0.0.3")
	var fullSize atomic.Int64
	router.AddChunkFilter(func(chunk vnet.Chunk) bool {
		from, isUDP := chunk.SourceAddr().(*net.UDPAddr)
		if !isUDP || !from.IP.Equal(coreIP) || len(chunk.UserData()) < fullSizeBytes {
			return true
		}
		return !loses(fullSize.Add(1))
	})
	if err = router.Start(); err != nil {
		t.Fatal(err)
	}

	core.SetNet(coreNet)
	if core.LoggerFactory == nil {
		core.LoggerFactory = quiet
	}
	// Each peer closes when the test closes it, never by itself on the other's close_notify (as
	// settings() has it already): see closeOneThenTheOther.
	core.DisableCloseByDTLS(true)
	var client webrtc.SettingEngine
	client.SetNet(clientNet)
	client.LoggerFactory = quiet
	client.DisableCloseByDTLS(true)
	link := &lossyLink{router: router, coreHeardTheEnd: make(chan struct{}, 1)}
	link.core = newPeer(t, core)
	link.core.SCTP().OnClose(func(error) {
		select {
		case link.coreHeardTheEnd <- struct{}{}:
		default:
		}
	})
	link.client = newPeer(t, client)
	return link
}

// end closes the client's peer, then the core's, then the network.
func (link *lossyLink) end(t *testing.T) {
	t.Helper()
	closeOneThenTheOther(t, link.client, link.coreHeardTheEnd)
	closeQuietly(t, "the core's peer", link.core.GracefulClose)
	closeQuietly(t, "the router", link.router.Stop)
}

// addVirtualNet adds a network with address ip to router.
func addVirtualNet(t *testing.T, router *vnet.Router, ip string) *vnet.Net {
	t.Helper()
	network, err := vnet.NewNet(&vnet.NetConfig{StaticIPs: []string{ip}})
	if err != nil {
		t.Fatal(err)
	}
	if err = router.AddNet(network); err != nil {
		t.Fatal(err)
	}
	return network
}

// newPeer is a peer connection with settings.
func newPeer(t *testing.T, settings webrtc.SettingEngine) *webrtc.PeerConnection {
	t.Helper()
	peer, err := webrtc.NewAPI(webrtc.WithSettingEngine(settings)).NewPeerConnection(webrtc.Configuration{})
	if err != nil {
		t.Fatal(err)
	}
	return peer
}

// connectPeers has offerer offer and answerer answer, each with every candidate gathered.
func connectPeers(t *testing.T, offerer, answerer *webrtc.PeerConnection) {
	t.Helper()
	offer, err := offerer.CreateOffer(nil)
	if err != nil {
		t.Fatal(err)
	}
	gathered := webrtc.GatheringCompletePromise(offerer)
	if err = offerer.SetLocalDescription(offer); err != nil {
		t.Fatal(err)
	}
	testutil.Receive(t, gathered, "the offerer's candidates")
	if err = answerer.SetRemoteDescription(*offerer.LocalDescription()); err != nil {
		t.Fatal(err)
	}
	answer, err := answerer.CreateAnswer(nil)
	if err != nil {
		t.Fatal(err)
	}
	gathered = webrtc.GatheringCompletePromise(answerer)
	if err = answerer.SetLocalDescription(answer); err != nil {
		t.Fatal(err)
	}
	testutil.Receive(t, gathered, "the answerer's candidates")
	if err = offerer.SetRemoteDescription(*answerer.LocalDescription()); err != nil {
		t.Fatal(err)
	}
}

// sendWindowBytes is peer's SCTP congestion window, in bytes, 0 before its SCTP transport has one.
func sendWindowBytes(peer *webrtc.PeerConnection) uint32 {
	for _, stats := range peer.GetStats() {
		if transport, isSCTP := stats.(webrtc.SCTPTransportStats); isSCTP {
			return transport.CongestionWindow
		}
	}
	return 0
}

// closeOneThenTheOther closes the client's peer and waits, at most closeSettlesWithin, for the core's
// SCTP association to hear its ABORT (heardTheEnd) before the deferred close of the core's peer runs.
// Closed at once, or by pion itself on the client's DTLS close_notify, the core's SCTPTransport.Stop
// can hold its lock while Abort waits 200 ms on a timer for a write loop the ABORT has already ended,
// and the goroutine that accepted data channels blocks on that lock to report the close; a goroutine
// blocked on a mutex is not durably blocked, so the bubble never idles, its clock never moves and the
// timer never fires. GracefulClose waits for the goroutines pion started, as the bubble's clock stops
// once the test's own goroutine returns.
func closeOneThenTheOther(t *testing.T, clientPeer *webrtc.PeerConnection, heardTheEnd <-chan struct{}) {
	t.Helper()
	closeQuietly(t, "the client's peer", clientPeer.GracefulClose)
	select {
	case <-heardTheEnd:
	case <-time.After(closeSettlesWithin):
	}
}

// closeSettlesWithin bounds the wait for one peer to hear the other close: a virtual network with no
// loss carries the ABORT at once, and a test that failed before the association began has none to
// hear.
const closeSettlesWithin = time.Second

// closeQuietly closes what with closeIt, failing the test if it fails.
func closeQuietly(t *testing.T, what string, closeIt func() error) {
	t.Helper()
	if err := closeIt(); err != nil {
		t.Errorf("close %s: %v", what, err)
	}
}
