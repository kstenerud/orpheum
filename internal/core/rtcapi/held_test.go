// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"fmt"
	"testing"
	"time"

	"github.com/pion/webrtc/v4"
)

// A connection's lines carry its number as connectionId and whether it is signed in, and once a
// request of it was signed in, whose it is as userId and deviceId, the first sign-in naming it for
// good; a request over plain HTTP names nothing (the logging audit of 2026-12-01, C3).
func TestHeld_AConnectionIsNamedByItsFirstSignedInRequest(t *testing.T) {
	t.Parallel()
	held := newHeldConnection(7, time.Unix(0, 0))
	ctx := withHeld(t.Context(), held)
	if got, want := fmt.Sprint(held.fields()), "[connectionId 7 isSignedIn false]"; got != want {
		t.Errorf("before any sign-in: %s; want %s", got, want)
	}
	NoteClient(ctx, 1, 18)
	NoteClient(withHeld(t.Context(), held), 2, 3)
	want := "[connectionId 7 isSignedIn true userId 1 deviceId 18]"
	if got := fmt.Sprint(held.fields()); got != want {
		t.Errorf("signed in: %s; want %s", got, want)
	}
	if got := held.name(); got != "c7 (user 1 device 18)" {
		t.Errorf("named %q in a list", got)
	}
	if held.requests.Load() != 2 {
		t.Errorf("counted %d requests; want 2", held.requests.Load())
	}
	NoteClient(t.Context(), 9, 9) // a request over HTTP: nothing to name
	var none *heldConnection
	if fields := none.fields(); fields != nil {
		t.Errorf("no record has fields %v", fields)
	}
}

// The log lists a network's connections in the order they opened.
func TestHeld_ANetworksConnectionsAreListedInOrder(t *testing.T) {
	t.Parallel()
	first, second := newHeldConnection(1, time.Unix(0, 0)), newHeldConnection(2, time.Unix(0, 0))
	NoteClient(withHeld(t.Context(), second), 1, 30)
	want := "c1 (no sign-in yet), c2 (user 1 device 30)"
	if got := namesOf([]*heldConnection{second, first}); got != want {
		t.Errorf("listed %q; want %q", got, want)
	}
}

// A request on a connection whose selected pair goes through a relay says that relay's address, the
// end that is relayed, the core's first; one through none, or over plain HTTP, says none (D761 §6).
func TestRelayedVia_SaysTheRelayTheRequestsConnectionGoesThrough(t *testing.T) {
	t.Parallel()
	candidate := func(typ webrtc.ICECandidateType, address string) *webrtc.ICECandidate {
		return &webrtc.ICECandidate{Typ: typ, Address: address}
	}
	cases := []struct {
		name      string
		pair      *webrtc.ICECandidatePair
		wantRelay string
	}{
		{"no pair", nil, ""},
		{"direct", &webrtc.ICECandidatePair{
			Local:  candidate(webrtc.ICECandidateTypeHost, "192.0.2.1"),
			Remote: candidate(webrtc.ICECandidateTypeHost, "192.0.2.2"),
		}, ""},
		{"the core's end relayed", &webrtc.ICECandidatePair{Local: candidate(webrtc.ICECandidateTypeRelay,
			"203.0.113.5"), Remote: candidate(webrtc.ICECandidateTypeRelay, "198.51.100.9")}, "203.0.113.5"},
		{"the client's end relayed", &webrtc.ICECandidatePair{Local: candidate(webrtc.ICECandidateTypeSrflx,
			"192.0.2.1"), Remote: candidate(webrtc.ICECandidateTypeRelay, "198.51.100.9")}, "198.51.100.9"},
	}
	for _, each := range cases {
		t.Run(each.name, func(t *testing.T) {
			t.Parallel()
			held := newHeldConnection(1, time.Unix(0, 0))
			held.noteRelay(&webrtc.ICECandidatePair{
				Local:  candidate(webrtc.ICECandidateTypeRelay, "203.0.113.77"),
				Remote: candidate(webrtc.ICECandidateTypeHost, "192.0.2.2"),
			})
			held.noteRelay(each.pair)
			got := ""
			if relay, isRelayed := RelayedVia(withHeld(t.Context(), held)); isRelayed {
				got = relay.String()
			}
			if got != each.wantRelay {
				t.Errorf("relayed via %q; want %q", got, each.wantRelay)
			}
		})
	}
	if _, isRelayed := RelayedVia(t.Context()); isRelayed {
		t.Error("a request over plain HTTP is said to go through a relay")
	}
}
