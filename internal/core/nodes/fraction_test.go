// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes_test

import (
	"context"
	"maps"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// keptProgress records each job's progress the exchanges kept, from any goroutine.
type keptProgress struct {
	mutex     sync.Mutex
	fractions map[int64]float64
}

var _ nodes.ProgressKeeping = (*keptProgress)(nil)

func (kept *keptProgress) SetProgress(_ context.Context, id int64, fraction float64) error {
	kept.mutex.Lock()
	defer kept.mutex.Unlock()
	kept.fractions[id] = fraction
	return nil
}

func (kept *keptProgress) all() map[int64]float64 {
	kept.mutex.Lock()
	defer kept.mutex.Unlock()
	return maps.Clone(kept.fractions)
}

// A whole-file hash's progress, measured by its node in the bytes it has read, is kept as its job's
// progress, where the jobs API reads it (node-work-design-2026-12-07 §3.6); a fraction out of range
// is held to it, and an attempt waiting for its slot keeps none.
func TestExchange_AWholeFileHashsFractionIsKeptAsItsJobsProgress(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	resolved := make(answers, 1)
	assignee := assignedRun(resolved, nil)
	assignee.Progress = nil // a whole-file hash's kind has no progress of its own to take
	bench.exchanges.Handle(jobs.KindHashWholeFile, assignee)
	reading := nodeproto.Command{Work: nodeproto.Work{
		Type: nodeproto.CommandHashWhole, HashWhole: &nodeproto.HashWhole{},
	}}
	err := bench.exchanges.Assign(t.Context(), 1, jobs.Job{ID: 9, Kind: jobs.KindHashWholeFile}, reading)
	if !jobqueue.IsAssigned(err) {
		t.Fatalf("Assign answered %v, want the whole-file read assigned", err)
	}
	jobqueue.HandOver(t.Context(), err)
	sent := testutil.Receive(t, bench.sender.sent, "the whole-file read's command")
	say := func(state nodeproto.ProgressState, fraction float64) {
		bench.exchanges.DeliverProgress(t.Context(), 1, nodeproto.Progress{
			JobID: 9, AttemptToken: sent.AttemptToken, State: state, Fraction: &fraction,
		})
	}
	say(nodeproto.ProgressWaiting, 0.5)
	if kept := bench.kept.all(); len(kept) != 0 {
		t.Errorf("a waiting attempt's fraction was kept: %v", kept)
	}
	say(nodeproto.ProgressRunning, 0.25)
	if kept := bench.kept.all(); kept[9] != 0.25 {
		t.Errorf("the job's kept progress = %v, want job 9 at a quarter", kept)
	}
	bench.now.Advance(time.Second)
	say(nodeproto.ProgressRunning, 1.5)
	if kept := bench.kept.all(); kept[9] != 1 {
		t.Errorf("a fraction past the end was kept as %v, want job 9 held to 1", kept)
	}
}
