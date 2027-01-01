// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/core/rtcapi/rtcapitest"
)

// iceUfragOf is the ICE username fragment an SDP names, which an ICE restart changes.
func iceUfragOf(sdp string) string {
	for line := range strings.Lines(sdp) {
		if ufrag, isUfrag := strings.CutPrefix(strings.TrimSpace(line), "a=ice-ufrag:"); isUfrag {
			return ufrag
		}
	}
	return ""
}

// A Mac renewing its temporary IPv6 address on a Wi-Fi rejoin left both of its page's connections on
// the old address, and the core failed them and every request on them, a video that never started
// among them (the owner's Mac, 2026-12-31): the page's re-offer of a connection the core holds restarts
// that connection's ICE, and a request under way on it before carries on after, on the one connection.
func TestRestart_AReOfferRestartsItsConnectionsICEAndItsRequestsCarryOn(t *testing.T) {
	t.Parallel()
	server := newServer(t)
	rtcapi.AnswerOnLoopback(server)
	link := rtcapitest.Connect(t, server.Answer, rtcapitest.OnLoopback())
	firstAnswer := link.AnswerSDP()
	underWay := link.Begin(rtcapi.RequestHead{Method: http.MethodPost, Path: "/under-way"}, false)
	// The core counts the request from its channel's opening, before the client has the core's
	// acknowledgement and sends the head: under way on both ends, it is begun and counted. A restart
	// between the two lost the acknowledgement for a second, and the end overtook the head.
	if !underWay.IsBegunWithin(10 * time.Second) {
		t.Fatal("the client did not send the request's head before the restart")
	}
	giveUp := time.NewTimer(10 * time.Second)
	defer giveUp.Stop()
	look := time.NewTicker(10 * time.Millisecond)
	defer look.Stop()
	for rtcapi.RequestsInFlight(server) != 1 {
		select {
		case <-giveUp.C:
			t.Fatalf("the core serves %d requests before the restart, want the one begun",
				rtcapi.RequestsInFlight(server))
		case <-look.C:
		}
	}

	restarted := link.RestartICE(server.Answer)

	if iceUfragOf(restarted) == iceUfragOf(firstAnswer) || iceUfragOf(restarted) == "" {
		t.Errorf("the core answered the re-offer with ICE username %q, its first's; want a new one, restarted",
			iceUfragOf(restarted))
	}
	if rtcapi.FingerprintOf(restarted) != rtcapi.FingerprintOf(firstAnswer) {
		t.Errorf("the core answered the re-offer with another certificate; want its connection's own")
	}
	if count := rtcapi.ConnectionCount(server); count != 1 {
		t.Errorf("the core holds %d connections after the restart, want the one restarted", count)
	}
	if err := underWay.End(); err != nil {
		t.Fatal(err)
	}
	if !underWay.IsEndedWithin(10 * time.Second) {
		t.Error("the request begun before the restart was not answered after it")
	}
	after := link.Do(rtcapi.RequestHead{Method: http.MethodGet, Path: "/after"}, nil)
	if after.Head.Status != http.StatusTeapot {
		t.Errorf("a request after the restart was answered %d", after.Head.Status)
	}
}
