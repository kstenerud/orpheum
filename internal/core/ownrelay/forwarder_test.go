// SPDX-License-Identifier: AGPL-3.0-or-later

package ownrelay

import (
	"net"
	"net/netip"
	"sync"
	"sync/atomic"
	"testing"
)

// forwarder is a UDP port on loopback that passes each datagram to the relay it points at, from a
// socket of its own for each sender, and the relay's answers back to that sender. A relay closed and
// started again behind it keeps the port the core was told: one started again on its old port itself
// raced every socket the machine bound in between, and failed when one took the port.
type forwarder struct {
	test    *testing.T
	packets net.PacketConn
	target  atomic.Pointer[net.UDPAddr]
	running sync.WaitGroup
	mutex   sync.Mutex
	// Guarded by mutex: upstreams are each sender's socket toward the relay, by the sender's address,
	// and closed says the test has ended, when no socket is made any more.
	upstreams map[string]net.PacketConn
	closed    bool
}

// startForwarder forwards to relay until the test ends.
func startForwarder(t *testing.T, relay net.Addr) *forwarder {
	t.Helper()
	packets, err := (&net.ListenConfig{}).ListenPacket(t.Context(), "udp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	forwarding := &forwarder{test: t, packets: packets, upstreams: map[string]net.PacketConn{}}
	forwarding.pointAt(relay)
	t.Cleanup(forwarding.shut)
	forwarding.running.Go(forwarding.serve)
	return forwarding
}

// port is where the forwarder listens.
func (forwarding *forwarder) port() uint16 {
	return netip.MustParseAddrPort(forwarding.packets.LocalAddr().String()).Port()
}

// pointAt has every datagram from now on passed to the relay at to.
func (forwarding *forwarder) pointAt(to net.Addr) {
	forwarding.target.Store(net.UDPAddrFromAddrPort(netip.MustParseAddrPort(to.String())))
}

func (forwarding *forwarder) serve() {
	buffer := make([]byte, 64*1024)
	for {
		size, from, err := forwarding.packets.ReadFrom(buffer)
		if err != nil {
			return // closed at the test's end
		}
		upstream := forwarding.upstreamFor(from)
		if upstream == nil {
			return
		}
		// A relay closed drops the datagram, as one listening on the port itself would have.
		_, _ = upstream.WriteTo(buffer[:size], forwarding.target.Load()) //nolint:errcheck // as above
	}
}

// upstreamFor is from's socket toward the relay, made at its first datagram; nil once the test ended.
func (forwarding *forwarder) upstreamFor(from net.Addr) net.PacketConn {
	forwarding.mutex.Lock()
	defer forwarding.mutex.Unlock()
	if forwarding.closed {
		return nil
	}
	if upstream, isMade := forwarding.upstreams[from.String()]; isMade {
		return upstream
	}
	upstream, err := (&net.ListenConfig{}).ListenPacket(forwarding.test.Context(), "udp", "127.0.0.1:0")
	if err != nil {
		if forwarding.test.Context().Err() != nil {
			return nil // the test is ending
		}
		forwarding.test.Errorf("the forwarder's socket for %v: %v", from, err)
		return nil
	}
	forwarding.upstreams[from.String()] = upstream
	forwarding.running.Go(func() { forwarding.answer(upstream, from) })
	return upstream
}

// answer passes each of the relay's answers on upstream back to the sender it is for.
func (forwarding *forwarder) answer(upstream net.PacketConn, sender net.Addr) {
	buffer := make([]byte, 64*1024)
	for {
		size, _, err := upstream.ReadFrom(buffer)
		if err != nil {
			return // closed at the test's end
		}
		_, _ = forwarding.packets.WriteTo(buffer[:size], sender) //nolint:errcheck // a sender gone drops it
	}
}

// shut closes every socket at the test's end and waits for the forwarding to end.
func (forwarding *forwarder) shut() {
	forwarding.mutex.Lock()
	forwarding.closed = true
	_ = forwarding.packets.Close() //nolint:errcheck // the test's end
	for _, upstream := range forwarding.upstreams {
		_ = upstream.Close() //nolint:errcheck // the test's end
	}
	forwarding.mutex.Unlock()
	forwarding.running.Wait()
}
