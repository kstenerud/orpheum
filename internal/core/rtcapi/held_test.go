// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"fmt"
	"testing"
	"time"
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
