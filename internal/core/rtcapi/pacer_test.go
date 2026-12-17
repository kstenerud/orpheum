// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi_test

import (
	"net/http"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/core/rtcapi/rtcapitest"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// pacedBytesPerSecond is the pace the echo handler asks for /paced: 32 Mb/s, a ninth of the pacer's
// ceiling.
const pacedBytesPerSecond = 4_000_000

// A watch together film over WebRTC came unpaced while voice was live, and its download took the
// link the voice needed (the owner, production, 2026-12-17; D736): a request that asks a pace holds
// its connection to it, its packets' framing aside, below the 300 Mb/s it is otherwise held to.
func TestPacer_HoldsAConnectionToThePaceItsRequestAsks(t *testing.T) {
	t.Parallel()
	server := newServer(t)
	fake := clocktest.NewFake(time.Unix(1_800_000_000, 0))
	rtcapi.SetPacerClock(server, fake)
	link := rtcapitest.Connect(t, server.Answer, rtcapitest.OverIPv4())
	start := fake.Now()
	link.Do(rtcapi.RequestHead{Method: http.MethodGet, Path: "/paced"}, nil)
	// 4 MiB of the 5 at 32 Mb/s with a tenth for framing is 950 ms; unpaced, 140.
	askedRate := pacedBytesPerSecond * rtcapi.AskedFraming
	least := time.Duration(float64(4<<20) / askedRate * float64(time.Second))
	if took := fake.Now().Sub(start); took < least {
		t.Errorf("a 5 MiB response asked at 32 Mb/s took %v on the pacer's clock; want at least %v", took, least)
	}
}

// A connected connection's packets go through the pacer: a 5 MiB response takes, on the pacer's
// clock, at least what 300 Mb/s allows, where unpaced it took none (D397).
func TestPacer_PacesWhatAConnectionSends(t *testing.T) {
	t.Parallel()
	server := newServer(t)
	fake := clocktest.NewFake(time.Unix(1_800_000_000, 0))
	rtcapi.SetPacerClock(server, fake)
	link := rtcapitest.Connect(t, server.Answer, rtcapitest.OverIPv4())
	start := fake.Now()
	link.Do(rtcapi.RequestHead{Method: http.MethodGet, Path: "/big"}, nil)
	// 5 MiB at 300 Mb/s is 140 ms; 4 MiB, 112, leaves what went before the pacer followed.
	if took, least := fake.Now().Sub(start), 4<<20*time.Second/(300_000_000/8); took < least {
		t.Errorf("a 5 MiB response took %v on the pacer's clock; paced at most 300 Mb/s, want at least %v",
			took, least)
	}
}
