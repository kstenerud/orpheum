// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// A read of a video's index alone is fast work, milliseconds, which bumps a read through and does
// not wait for a scan's quick pass; a read through is slow work, which does (D255, D269 §5).
func TestTierOf_AReadOfAVideosIndexAloneIsFastWork(t *testing.T) {
	t.Parallel()
	indexOnly := nodeproto.Work{Type: nodeproto.CommandReadThrough, ReadThrough: &nodeproto.ReadThrough{
		VideoTimeline: &nodeproto.VideoTimelineAsk{IsFromIndexOnly: true},
	}}
	whole := nodeproto.Work{
		Type:        nodeproto.CommandReadThrough,
		ReadThrough: &nodeproto.ReadThrough{VideoTimeline: &nodeproto.VideoTimelineAsk{}},
	}
	if got := tierOf(indexOnly, jobs.PriorityIndexFirst); got != tierFast || readsWholeFiles(indexOnly) {
		t.Errorf("a read of the index alone is tier %d, reading whole files %t; want fast, not", got,
			readsWholeFiles(indexOnly))
	}
	if got := tierOf(whole, jobs.PriorityBackground); got != tierSlow || !readsWholeFiles(whole) {
		t.Errorf("a read through is tier %d, reading whole files %t; want slow, reading them", got,
			readsWholeFiles(whole))
	}
}

// Making a video's trickplay pictures reads each of its keyframes, so it waits for a scan's quick
// pass of its disk as a read-through does (trickplay.md section 2, D255).
func TestReadsWholeFiles_MakingTrickplayPicturesDoes(t *testing.T) {
	t.Parallel()
	if !readsWholeFiles(nodeproto.Work{MakeTrickplay: &nodeproto.MakeTrickplay{}}) {
		t.Error("making trickplay pictures reads no whole file; want it to wait for a quick pass")
	}
}

// A look gives its film's work a place in the queue and no tier: a read through at any of a look's
// priorities is slow work as in the background, where a person's own request and a play's are the
// person's (D582 §2).
func TestTier_ALookedAtFilmsWorkIsTieredByWhatItIs(t *testing.T) {
	t.Parallel()
	whole := nodeproto.Work{
		Type:        nodeproto.CommandReadThrough,
		ReadThrough: &nodeproto.ReadThrough{VideoTimeline: &nodeproto.VideoTimelineAsk{}},
	}
	examine := nodeproto.Work{Type: nodeproto.CommandExamine}
	for _, each := range []struct {
		priority         int64
		ofWhole, ofQuick tier
	}{
		{jobs.PriorityBackground, tierSlow, tierFast},
		{jobs.PriorityShownInterest, tierSlow, tierFast},
		{jobs.PriorityPersonsRequest, tierPersons, tierPersons},
		{jobs.PriorityPersonsRequest + 1, tierSlow, tierFast},
		{jobs.PriorityLookedAt, tierSlow, tierFast},
		{jobs.PriorityPlayNow - 1, tierSlow, tierFast},
		{jobs.PriorityPlayNow, tierPersons, tierPersons},
	} {
		if got := tierOf(whole, each.priority); got != each.ofWhole {
			t.Errorf("a read through at priority %d is tier %d; want %d", each.priority, got, each.ofWhole)
		}
		if got := tierOf(examine, each.priority); got != each.ofQuick {
			t.Errorf("an examining at priority %d is tier %d; want %d", each.priority, got, each.ofQuick)
		}
	}
}
