// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"errors"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/nodes/nodestest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// A node's word on how a run ended that comes for an attempt the core no longer holds still has the
// chunks it made known made, by the store and the run its echoed work names: before, it was dropped,
// and a player waited on chunks already on the node's disk (node-work-design-2026-12-07 D3).
func TestRecordEnd_ARunsEndForAnAttemptNoLongerHeldHasItsChunksKnownMade(t *testing.T) {
	t.Parallel()
	fixture := runsOnAFakeNode(t)
	fixture.start(t, 7, testRun{"q1200k480p", mustGrid(t, fixture.service).ID(), runArgs{FirstChunk: 3, LastChunk: 5}})
	command := testutil.Receive(t, fixture.node.sent, "the run's command")
	sent := command.MakeChunks
	if fixture.service.runs.isMadeFromThrough(sent.StoreDir, 3, 5) {
		t.Fatal("the run's chunks are known made before its node said so")
	}
	// An earlier attempt at the same work, given up: its token is one the core no longer holds, and
	// its seal the one the core gave it, as its node echoes.
	err := fixture.service.exchanges.Deliver(t.Context(), 1, nodestest.Sealed(t, 1, nodeproto.Result{
		JobID: command.JobID, AttemptToken: command.AttemptToken + "-given-up", Work: &command.Work,
		MakeChunks: &nodeproto.MakeChunksReport{State: nodeproto.RunDone, LastChunk: 5},
	}))
	if err != nil {
		t.Fatalf("the node's word on an attempt no longer held was not taken: %v", err)
	}
	if !fixture.service.runs.isMadeFromThrough(sent.StoreDir, 3, 5) {
		t.Error("the chunks a run made are not known made when its end came for an attempt no longer held")
	}
}

// A run's end that names no run is one the core cannot take as it is.
func TestRecordEnd_AnEndNamingNoRunIsMalformed(t *testing.T) {
	t.Parallel()
	fixture := runsOnAFakeNode(t)
	err := fixture.service.recordEnd(t.Context(), 1, nodeproto.Result{
		Work: &nodeproto.Work{Type: nodeproto.CommandMakeChunks}, MakeChunks: &nodeproto.MakeChunksReport{},
	})
	if !errors.Is(err, nodes.ErrMalformedResult) {
		t.Errorf("an end naming no run recorded with %v, want it malformed", err)
	}
}
