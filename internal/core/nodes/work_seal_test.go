// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes_test

import (
	"context"
	"errors"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// A node's result is recorded and resolves its job only by work the core sealed for that node: one
// echoing another node's seal, work changed after it was sealed, or no seal at all is refused whole,
// with nothing recorded and its job still waiting, so no node can forge another's files (the API
// integrity audit, 2026-12-31, H1). Its own, as sent, is taken.
func TestExchanges_RecordNothingButWorkTheCoreSealedForTheNode(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved := make(answers, 1)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	var recordedFrom []int64
	record := func(_ context.Context, nodeID int64, _ nodeproto.Result) error {
		recordedFrom = append(recordedFrom, nodeID)
		return nil
	}
	bench.exchanges.Record(nodeproto.CommandMakeChunks, record)
	sent := bench.assign(t)
	if sent.WorkSeal == "" {
		t.Fatal("the node was sent work with no seal")
	}
	done := &nodeproto.MakeChunksReport{State: nodeproto.RunDone}
	changed := sent.Work
	changedRun := *changed.MakeChunks
	changedRun.Stream.Kind = nodeproto.StreamSound
	changed.MakeChunks = &changedRun
	for name, forged := range map[string]struct {
		nodeID int64
		result nodeproto.Result
	}{
		"another node's, echoing node 1's seal": {2, nodeproto.Result{Work: &sent.Work, WorkSeal: sent.WorkSeal}},
		"node 1's, its work changed":            {1, nodeproto.Result{Work: &changed, WorkSeal: sent.WorkSeal}},
		"node 1's, with no seal":                {1, nodeproto.Result{Work: &sent.Work}},
	} {
		forged.result.JobID, forged.result.AttemptToken, forged.result.MakeChunks = 7, sent.AttemptToken, done
		err := bench.exchanges.Deliver(t.Context(), forged.nodeID, forged.result)
		if !errors.Is(err, nodes.ErrUnsealedWork) || !errors.Is(err, nodes.ErrMalformedResult) {
			t.Errorf("%s: Deliver answered %v; want ErrUnsealedWork, a malformed result", name, err)
		}
	}
	if len(recordedFrom) != 0 {
		t.Fatalf("results of work not sealed for their node were recorded, from nodes %v", recordedFrom)
	}
	select {
	case answer := <-resolved:
		t.Fatalf("job 7 was resolved by a result of work not sealed for its node: %v", answer)
	default:
	}
	err := bench.exchanges.Deliver(t.Context(), 1, nodeproto.Result{
		JobID: 7, AttemptToken: sent.AttemptToken, Work: &sent.Work, WorkSeal: sent.WorkSeal, MakeChunks: done,
	})
	if err != nil {
		t.Fatalf("node 1's result of the work it was sent was refused: %v", err)
	}
	if answer := testutil.Receive(t, resolved, "job 7's answer"); answer != nil {
		t.Errorf("job 7 was resolved with %v, want its result", answer)
	}
	if len(recordedFrom) != 1 || recordedFrom[0] != 1 {
		t.Errorf("recorded results from nodes %v, want node 1's once", recordedFrom)
	}
}
