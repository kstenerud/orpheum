// SPDX-License-Identifier: AGPL-3.0-or-later

package pacing

import "testing"

// askedPaces is a Paceable that notes what it was asked: a rate, or 0 for Unpace.
type askedPaces struct {
	asked []uint32
}

func (paces *askedPaces) PaceAt(bytesPerSecond uint32) {
	paces.asked = append(paces.asked, bytesPerSecond)
}
func (paces *askedPaces) Unpace() { paces.asked = append(paces.asked, 0) }

// A WebRTC connection's film was not paced while voice was live, Pace finding no TCP socket under it
// (the owner, production, 2026-12-17; D736): a request kept with a Paceable paces it, and Unpace
// sets it back.
func TestPace_PacesAKeptPaceableAndUnpaceSetsItBack(t *testing.T) {
	t.Parallel()
	paces := &askedPaces{}
	ctx := WithPaceable(t.Context(), paces)
	if err := Pace(ctx, 250_000); err != nil {
		t.Fatal(err)
	}
	if err := Unpace(ctx); err != nil {
		t.Fatal(err)
	}
	if len(paces.asked) != 2 || paces.asked[0] != 250_000 || paces.asked[1] != 0 {
		t.Errorf("the connection was asked %v; want 250000 by Pace, then Unpace", paces.asked)
	}
}
