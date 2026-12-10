// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"testing"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// rootOutcome is how the harness root's last scan ended, as the admin's list says it.
func (world *harness) rootOutcome() string {
	world.t.Helper()
	nodes := &fakeNodes{id: world.nodeID, roots: []string{root}}
	admin := NewAdmin(world.database, world.clock, nodes, nodes, retirementOf(&fakeWork{}))
	libraries, err := admin.List(world.t.Context(), auth.EveryLibrary())
	if err != nil || len(libraries) != 1 || len(libraries[0].Roots) != 1 {
		world.t.Fatalf("List = %+v, %v", libraries, err)
	}
	return libraries[0].Roots[0].Outcome()
}

// A scan that ran to its end but could not read somewhere, or held removals back under a folder that
// changed while it was listed, ends partial, kept apart from complete where it ends and where it is
// stored; the next scan that reads everything ends complete again (D669 §4).
func TestTakeListing_AScanThatCouldNotReadSomewhereOrHeldRemovalsBackEndsPartial(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	world.scan([]nodeproto.ScanRecord{observedRecord("Show/a.mkv", "a")}, true)
	listing := []nodeproto.ScanRecord{listedDirectory("Show"), listedFile("Show/a.mkv", int64(len("a")), 1)}
	locked := errorRecord("Locked", nodeproto.ScopeSubtree)
	for _, test := range []struct {
		name    string
		records []nodeproto.ScanRecord
		want    string
	}{
		{"a folder it could not read", append(listing[:2:2], locked), outcomePartial},
		{"everything read", listing, outcomeComplete},
		{"a folder that changed as listed", append(listing[:2:2], changedWhileListed("Show")), outcomePartial},
		{"everything read again", listing, outcomeComplete},
	} {
		if ended := world.endListing(world.takeListing(test.records, false)); ended.Outcome != test.want {
			t.Errorf("after a scan with %s, the scan ended %q, want %q", test.name, ended.Outcome, test.want)
		}
		if got := world.rootOutcome(); got != test.want {
			t.Errorf("after a scan with %s, the root's last scan is %q, want %q", test.name, got, test.want)
		}
		if outcome, _ := world.rootState(); outcome != outcomeComplete {
			t.Errorf("after a scan with %s, the stored outcome is %q, want complete: its facts are the known-good ones",
				test.name, outcome)
		}
	}
}
