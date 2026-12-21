// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/pion/webrtc/v4"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// relayedReport is the stats of a connection whose core has a host and a relayed candidate and whose
// client offered a server-reflexive and a relayed one: the relayed pair succeeded, and the pair
// without a relay stands in direct, none when direct is "".
func relayedReport(direct webrtc.StatsICECandidatePairState) webrtc.StatsReport {
	candidate := func(
		id string, side webrtc.StatsType, kind webrtc.ICECandidateType, ip string,
	) webrtc.ICECandidateStats {
		return webrtc.ICECandidateStats{ID: id, Type: side, CandidateType: kind, IP: ip, Port: 5000}
	}
	report := webrtc.StatsReport{
		"lh": candidate("lh", webrtc.StatsTypeLocalCandidate, webrtc.ICECandidateTypeHost, "192.168.1.199"),
		"lr": candidate("lr", webrtc.StatsTypeLocalCandidate, webrtc.ICECandidateTypeRelay, "203.0.113.1"),
		"rs": candidate("rs", webrtc.StatsTypeRemoteCandidate, webrtc.ICECandidateTypeSrflx, "198.51.100.4"),
		"rr": candidate("rr", webrtc.StatsTypeRemoteCandidate, webrtc.ICECandidateTypeRelay, "203.0.113.1"),
		"relayed": webrtc.ICECandidatePairStats{
			LocalCandidateID: "lr", RemoteCandidateID: "rr", State: webrtc.StatsICECandidatePairStateSucceeded,
		},
		"halfRelayed": webrtc.ICECandidatePairStats{
			LocalCandidateID: "lh", RemoteCandidateID: "rr", State: webrtc.StatsICECandidatePairStateSucceeded,
		},
	}
	if direct != "" {
		report["direct"] = webrtc.ICECandidatePairStats{
			LocalCandidateID: "lh", RemoteCandidateID: "rs", State: direct, PacketsSent: 4,
		}
	}
	return report
}

// A relayed connection's line says why it did not go without the relay, by how its pairs without
// one stood, and names them: whether a device took the relay needlessly is read from the log (the
// owner, 2026-11-26).
func TestRecordPath_SaysWhyAConnectionIsRelayed(t *testing.T) {
	t.Parallel()
	relay := webrtc.ICECandidateTypeRelay
	relayed := pairOf(relay, "203.0.113.1:5000", relay, "203.0.113.1:5000")
	for state, want := range map[webrtc.StatsICECandidatePairState]WhyRelayed{
		"":                                      RelayedNoDirectPair,
		webrtc.StatsICECandidatePairStateFailed: RelayedDirectFailed,
		webrtc.StatsICECandidatePairStateInProgress: RelayedDirectUnfinished,
		webrtc.StatsICECandidatePairStateWaiting:    RelayedDirectUnfinished,
		webrtc.StatsICECandidatePairStateFrozen:     RelayedDirectUnfinished,
		webrtc.StatsICECandidatePairStateSucceeded:  RelayedDirectSucceeded,
	} {
		t.Run(string(want)+" "+string(state), func(t *testing.T) {
			t.Parallel()
			log := &testutil.Log{}
			server := watchedServer(t, log, clocktest.NewFake(time.Unix(1_800_000_000, 0)))
			server.recordPath(nil, PathRelayed, relayed, time.Second, relayedReport(state))
			wantPairs := `directPairs=""`
			if state != "" {
				wantPairs = `directPairs="host 192.168.1.199:5000 -> srflx 198.51.100.4:5000 ` +
					string(state) + ` sent 4 received 0"`
			}
			log.AwaitEvent(t, "clientConnected", "path=relayed", "relayedWhy="+string(want), wantPairs,
				`offered="relay 1; srflx 1"`)
		})
	}
}

// Of several pairs without a relay, the one that says most against the relay having been needed is
// the reason: one that succeeded over one that failed.
func TestTriedOf_TakesTheReasonThatSaysMostAgainstTheRelay(t *testing.T) {
	t.Parallel()
	report := relayedReport(webrtc.StatsICECandidatePairStateFailed)
	report["rh"] = webrtc.ICECandidateStats{
		ID: "rh", Type: webrtc.StatsTypeRemoteCandidate, CandidateType: webrtc.ICECandidateTypeHost,
		IP: "192.168.1.20", Port: 5000,
	}
	report["direct2"] = webrtc.ICECandidatePairStats{
		LocalCandidateID: "lh", RemoteCandidateID: "rh", State: webrtc.StatsICECandidatePairStateSucceeded,
	}
	found := triedOf(report)
	if found.why != RelayedDirectSucceeded || len(found.direct) != 2 || found.offered != "host 1; relay 1; srflx 1" {
		t.Errorf("tried is %+v; want directSucceeded, two pairs without a relay, and each kind offered", found)
	}
}

// A connection that connects through a relay has its requests say so, for their playback's route
// (D761 §6); one that connects again without it, no longer.
func TestRecordSelectedPath_KeepsTheRelayItsRequestsGoThrough(t *testing.T) {
	t.Parallel()
	server := watchedServer(t, &testutil.Log{}, clocktest.NewFake(time.Unix(1_800_000_000, 0)))
	held := newHeldConnection(5, time.Unix(0, 0))
	server.recordSelectedPath(held, pairOf(webrtc.ICECandidateTypeRelay, "203.0.113.5:40001",
		webrtc.ICECandidateTypeSrflx, "198.51.100.4:5000"), time.Second, nil)
	relay, isRelayed := RelayedVia(withHeld(t.Context(), held))
	if !isRelayed || relay.String() != "203.0.113.5" {
		t.Errorf("relayed via %v (%t); want 203.0.113.5", relay, isRelayed)
	}
	server.recordSelectedPath(held, pairOf(webrtc.ICECandidateTypeSrflx, "203.0.113.9:40001",
		webrtc.ICECandidateTypeSrflx, "198.51.100.4:5000"), time.Second, nil)
	if relay, isRelayed = RelayedVia(withHeld(t.Context(), held)); isRelayed {
		t.Errorf("relayed via %v after connecting without a relay; want none", relay)
	}
}

// A relayed connection's requests say where the client is by its own server-reflexive candidates, each
// address once, never the core's own nor a relay's (D770); a request over plain HTTP, none.
func TestClientReflexive_IsWhereTheClientsServerReflexiveCandidatesSayItIs(t *testing.T) {
	t.Parallel()
	server := watchedServer(t, &testutil.Log{}, clocktest.NewFake(time.Unix(1_800_000_000, 0)))
	held := newHeldConnection(5, time.Unix(0, 0))
	report := relayedReport(webrtc.StatsICECandidatePairStateFailed)
	report["rs6"] = webrtc.ICECandidateStats{
		ID: "rs6", Type: webrtc.StatsTypeRemoteCandidate,
		CandidateType: webrtc.ICECandidateTypeSrflx, IP: "2001:db8:1:2::9", Port: 5001,
	}
	report["rsAgain"] = webrtc.ICECandidateStats{
		ID: "rsAgain", Type: webrtc.StatsTypeRemoteCandidate,
		CandidateType: webrtc.ICECandidateTypeSrflx, IP: "198.51.100.4", Port: 5002,
	}
	report["ls"] = webrtc.ICECandidateStats{
		ID: "ls", Type: webrtc.StatsTypeLocalCandidate,
		CandidateType: webrtc.ICECandidateTypeSrflx, IP: "192.0.2.80", Port: 8443,
	}
	server.recordSelectedPath(held, pairOf(webrtc.ICECandidateTypeRelay, "203.0.113.1:40001",
		webrtc.ICECandidateTypeRelay, "203.0.113.1:40002"), time.Second, report)
	got := fmt.Sprint(ClientReflexive(withHeld(t.Context(), held)))
	if want := "[198.51.100.4 2001:db8:1:2::9]"; got != want {
		t.Errorf("the client's own addresses are %s; want %s", got, want)
	}
	if none := ClientReflexive(t.Context()); none != nil {
		t.Errorf("a request over plain HTTP names %v", none)
	}
}

// A connection without a relay says what the client offered and nothing of a relay.
func TestRecordPath_SaysWhatTheClientOfferedOfAnyConnection(t *testing.T) {
	t.Parallel()
	log := &testutil.Log{}
	server := watchedServer(t, log, clocktest.NewFake(time.Unix(1_800_000_000, 0)))
	server.recordPath(nil, PathPunchedIPv4, pairOf(webrtc.ICECandidateTypeSrflx, "203.0.113.9:40001",
		webrtc.ICECandidateTypeSrflx, "198.51.100.4:5000"), time.Second, relayedReport(""))
	line := log.AwaitEvent(t, "clientConnected", "path=punchedIpv4", `offered="relay 1; srflx 1"`)
	if strings.Contains(line, "relayedWhy") {
		t.Error("a connection without a relay names a reason for one")
	}
}

// A connection that failed before it connected says so at warn on its own line, not among those that
// connected: its number, why no pair went without a relay, what the client offered, and each candidate
// and pair it tried; and it is counted as failed (the logging audit of 2026-12-01, A9).
func TestRecordPath_AFailedConnectionWarnsOnItsOwnLineWhyItWasNotDirect(t *testing.T) {
	t.Parallel()
	log := &testutil.Log{}
	server := watchedServer(t, log, clocktest.NewFake(time.Unix(1_800_000_000, 0)))
	report := relayedReport(webrtc.StatsICECandidatePairStateFailed)
	server.recordPath(newHeldConnection(4, time.Unix(0, 0)), PathFailed, nil, 3*time.Second, report)
	log.AwaitEvent(t, "clientConnectionFailed", "level=WARN", "connectionId=4", "isSignedIn=false",
		`cause="ice failed"`, "afterMs=3000", "directWhy=directFailed", `offered="relay 1; srflx 1"`,
		`remote="relay 203.0.113.1:5000; srflx 198.51.100.4:5000"`, "failed sent 4 received 0")
	if connected := testutil.LinesWith(log.String(), "clientConnected"); len(connected) != 0 {
		t.Errorf("a failed connection is logged among those that connected: %s", connected)
	}
	if got := server.PathCounts()[PathFailed]; got != 1 {
		t.Errorf("counted %d failed connections; want 1", got)
	}
}
