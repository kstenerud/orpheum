// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"context"
	"slices"
	"testing"
	"time"
)

// refusingCuts are the exchanges but for a node that gave room, by another watch's act, after this
// watch read that it had not: each cut is refused.
type refusingCuts struct {
	Preemptions
	asked []int64
}

func (cuts *refusingCuts) CancelForRoom(_ context.Context, _, jobID int64, _ time.Duration) (bool, error) {
	cuts.asked = append(cuts.asked, jobID)
	return false, nil
}

// A run the exchanges refuse to cut, its node having given room since the watch read it, two
// preemptions judged at once on one node's progress, is left as it was: not forgotten, its store not
// evicted, nothing cancelled (node-work-design-2026-12-07 phase 4).
func TestKeepRunsFast_ARunWhoseCutIsRefusedIsLeftRunning(t *testing.T) {
	t.Parallel()
	stage := newCapacityStage(t)
	cuts := &refusingCuts{Preemptions: stage.service.preemptions}
	stage.service.preemptions = cuts
	stage.progress(t, 3, 1.05, func(string) bool { return true })
	if !slices.Equal(cuts.asked, []int64{12}) {
		t.Fatalf("the cuts asked = %v; want the newest run's, 12", cuts.asked)
	}
	isEvicted := stage.service.runs.isEvicted(stage.newer, stage.service.clock.Now())
	if isEvicted || !stage.service.runs.hasRun(stage.newer) {
		t.Errorf("a run whose cut was refused was evicted (%v) or forgotten (%v); want it running",
			isEvicted, !stage.service.runs.hasRun(stage.newer))
	}
	if len(stage.queue.cancelledJobs) != 0 {
		t.Errorf("the jobs cancelled = %v; want none", stage.queue.cancelledJobs)
	}
}
