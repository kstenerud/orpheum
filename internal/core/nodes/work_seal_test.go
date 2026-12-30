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

// A seal opens only for the attempt it was given with: a node that holds two attempts of the same work
// cannot pair the one's seal with the other's token or job, to resolve an attempt by the result of
// another (the audit of 2026-12-30, §2). Each attempt's own seal, token and job, as sent, is taken.
func TestExchanges_ASealOpensOnlyForTheAttemptItWasGivenWith(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved := make(answers, 2)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(resolved, nil))
	recorded := 0
	bench.exchanges.Record(nodeproto.CommandMakeChunks, func(context.Context, int64, nodeproto.Result) error {
		recorded++
		return nil
	})
	first, second := bench.assignHeld(t, 7), bench.assignHeld(t, 8)
	if first.WorkSeal == second.WorkSeal {
		t.Error("two attempts of the same work on one node were given the same seal")
	}
	done := &nodeproto.MakeChunksReport{State: nodeproto.RunDone}
	for name, forged := range map[string]nodeproto.Result{
		"job 7's seal, with job 8's token and job": {JobID: 8, AttemptToken: second.AttemptToken},
		"job 7's seal and job, with job 8's token": {JobID: 7, AttemptToken: second.AttemptToken},
		"job 7's seal and token, naming job 8":     {JobID: 8, AttemptToken: first.AttemptToken},
	} {
		forged.Work, forged.WorkSeal, forged.MakeChunks = &first.Work, first.WorkSeal, done
		if err := bench.exchanges.Deliver(t.Context(), 1, forged); !errors.Is(err, nodes.ErrUnsealedWork) {
			t.Errorf("%s: Deliver answered %v; want ErrUnsealedWork", name, err)
		}
	}
	if recorded != 0 {
		t.Fatalf("%d results whose seal was another attempt's were recorded", recorded)
	}
	select {
	case answer := <-resolved:
		t.Fatalf("a job was resolved by a result whose seal was another attempt's: %v", answer)
	default:
	}
	for _, sent := range []nodeproto.Command{first, second} {
		err := bench.exchanges.Deliver(t.Context(), 1, nodeproto.Result{
			JobID: sent.JobID, AttemptToken: sent.AttemptToken, Work: &sent.Work, WorkSeal: sent.WorkSeal,
			MakeChunks: done,
		})
		if err != nil {
			t.Fatalf("job %d's own result, as sent, was refused: %v", sent.JobID, err)
		}
		if answer := testutil.Receive(t, resolved, "the job's answer"); answer != nil {
			t.Errorf("job %d was resolved with %v, want its result", sent.JobID, answer)
		}
	}
}
