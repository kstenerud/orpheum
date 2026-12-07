// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes_test

import (
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
)

// Work given to a node is assigned for assignedJobLimitHours, a day at its starting value, from when
// it is given, and no longer: the ceiling over every lease (D639; node-work-design-2026-12-07 Q2).
func TestAssign_GivenWorkIsAssignedForADayFromWhenItIsGiven(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	bench.exchanges.Handle(jobs.KindMakeChunks, assignedRun(make(answers, 1), nil))
	_, answer := bench.assignJob(t, 7)
	want := "assigned to another machine until " + bench.now.Now().Add(24*time.Hour).UTC().Format(time.RFC3339)
	if !jobqueue.IsAssigned(answer) || !strings.Contains(answer.Error(), want) {
		t.Errorf("job 7 given to node 1 was answered %q; want %q", answer, want)
	}
}

// Background work behind a scan's quick pass of its disk asks again half a minute later, not
// sooner, nor later (quickPassRecheckEvery, D255).
func TestAssign_WorkBehindAQuickPassAsksAgainHalfAMinuteLater(t *testing.T) {
	t.Parallel()
	bench := newExchanges(t)
	bench.exchanges.Handle(jobs.KindReadThrough, assignedRun(make(answers, 1), nil))
	bench.sender.resources = &nodes.Resources{
		Capacity:     nodeproto.Capacity{EncodeSlotCount: 4, RemuxSlotCount: 4},
		Devices:      nodeproto.Devices{{Key: "zfs:tank", MountPaths: []string{"/media"}}},
		ReaderLimits: map[string]int{"zfs:tank": 8},
	}
	passes := &fakeQuickPasses{}
	passes.set("/media/films")
	bench.exchanges.SetQuickPasses(passes)
	answer := bench.exchanges.Assign(t.Context(), 1,
		jobs.Job{ID: 1, Kind: jobs.KindReadThrough, Priority: jobs.PriorityBackground}, readThroughOf("/media"))
	parking, isParked := jobqueue.ParkingOf(answer)
	if want := bench.now.Now().Add(30 * time.Second); !isParked || !parking.ProbeAt.Equal(want) {
		t.Errorf("a read-through behind tank's quick pass waits on %+v (parked %t); want it to ask again at %v",
			parking, isParked, want)
	}
}
