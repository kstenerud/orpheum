// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// Playing is not starved (D324 §5): a node that encodes in software and holds a played encode, a
// run of chunks a person waits on, is given no other encode; and while its played
// encode is behind playback (HoldBackFor), it is given nothing that is not played. A film played as
// it is, remuxed, or encoded on a GPU leaves the CPU free, and work runs beside it.

// errBesidePlaying is encode work that waits for a node's played encode, in software, to end.
var errBesidePlaying = errors.New("the node encodes a film being played, in software")

// errBehindPlaying is work that waits while a node's played encode catches up with playback.
var errBehindPlaying = errors.New("the film playing there is behind playback")

// parkBesidePlaying parks work not played that would starve a node's played encode: any, while the
// node is held back, waiting on the node's playing destination until the hold ends; and an encode on
// a node encoding in software that holds a played encode, waiting on its encode slot, which the
// played encode's end brings back. It is nil otherwise.
func (all *Exchanges) parkBesidePlaying(nodeID int64, resources Resources, work nodeproto.Work) error {
	now := all.clock.Now()
	all.mutex.Lock()
	heldBackUntil := all.heldUntilLocked(nodeID)
	isEncodePlayed := false
	for _, held := range all.attempts {
		if held.NodeID == nodeID && held.Priority >= jobs.PriorityPlayNow && held.Work.Slot() == nodeproto.SlotEncode {
			isEncodePlayed = true
			break
		}
	}
	all.mutex.Unlock()
	if now.Before(heldBackUntil) {
		return jobs.Park(jobs.Parking{
			Destination: jobs.PlayingDestination(nodeID), Reason: "the film playing there catches up",
			ProbeAt: heldBackUntil, IsBackPressure: true,
		}, fmt.Errorf("node %d: %w", nodeID, errBehindPlaying))
	}
	if resources.EncodesInSoftware && isEncodePlayed && work.Slot() == nodeproto.SlotEncode {
		return jobs.Park(jobs.Parking{
			Destination: jobs.SlotDestination(nodeID, string(nodeproto.SlotEncode)), Reason: "busy",
			AwaitsSignal: true, IsBackPressure: true,
		}, fmt.Errorf("node %d: %w", nodeID, errBesidePlaying))
	}
	return nil
}

// HoldBackFor pauses the work on nodeID no one plays and gives it none before until (D324 §5): its
// played encode fell behind playback. The node pauses the work, which goes on from where it was at
// the hold's end, and is not stopped (D582 §4). It reports how many attempts it paused; a hold that
// paused some marks the node as having given room (LastRoomGivenOn, LastHeldBackOn).
func (all *Exchanges) HoldBackFor(_ context.Context, nodeID int64, until time.Time) int {
	now := all.clock.Now()
	paused := all.holdBack(nodeID, until, holdBehindPlayback)
	if paused > 0 {
		all.mutex.Lock()
		all.roomGiven[nodeID] = roomGiven{at: now, heldBackAt: now}
		all.mutex.Unlock()
	}
	return paused
}

// HoldBackToMeasure is HoldBackFor for a played run's speed window to be measured alone (D572): it
// pauses and holds back the same work, to the time until at the latest, but on a hold of its own, which
// EndHoldToMeasure lifts as soon as the window is made (D573).
func (all *Exchanges) HoldBackToMeasure(_ context.Context, nodeID int64, until time.Time) int {
	return all.holdBack(nodeID, until, holdToMeasure)
}

// EndHoldToMeasure lifts nodeID's hold to measure a run, its window made or the run ended (D573), and
// brings back the work it held, unless a hold for an encode behind playback still stands
// (HoldBackFor), which it never shortens: the node is told the hold that still stands, or none.
func (all *Exchanges) EndHoldToMeasure(ctx context.Context, nodeID int64) {
	now := all.clock.Now()
	all.mutex.Lock()
	wasHeld := now.Before(all.heldUntil[nodeID][holdToMeasure])
	delete(all.heldUntil[nodeID], holdToMeasure)
	isBehindPlayback := now.Before(all.heldUntil[nodeID][holdBehindPlayback])
	all.mutex.Unlock()
	if wasHeld {
		all.tellHold(nodeID)
	}
	if wasHeld && !isBehindPlayback && all.rooms != nil {
		all.rooms.Unpark(ctx, jobs.PlayingDestination(nodeID))
	}
}

// holdBack holds back the work on nodeID no one plays to the time until for reason, and tells the
// node the hold that stands, which pauses that work. It reports how many attempts not played the node
// holds.
func (all *Exchanges) holdBack(nodeID int64, until time.Time, reason holdReason) int {
	all.mutex.Lock()
	holds := all.heldUntil[nodeID]
	if holds == nil {
		holds = make(map[holdReason]time.Time, 1) // filled a reason at a time, not a literal of every reason
		all.heldUntil[nodeID] = holds
	}
	if until.After(holds[reason]) {
		holds[reason] = until
	}
	all.mutex.Unlock()
	return all.tellHold(nodeID)
}

// tellHold tells nodeID the hold that stands for it, the latest of its reasons', as how long it lasts from
// now: the node pauses its work below a play's priority for that long by its own clock, and a hold of
// no length lifts the one it has (nodeproto.CommandHoldBack, D582 §4). A node holding no such work
// is told nothing, having nothing to pause and being given none meanwhile. It reports how many
// attempts not played the node holds.
func (all *Exchanges) tellHold(nodeID int64) int {
	now := all.clock.Now()
	all.mutex.Lock()
	until := all.heldUntilLocked(nodeID)
	notPlayed := 0
	for _, held := range all.attempts {
		if held.NodeID == nodeID && held.Priority < jobs.PriorityPlayNow {
			notPlayed++
		}
	}
	all.mutex.Unlock()
	if notPlayed == 0 {
		return 0
	}
	lasting := max(until.Sub(now), 0)
	all.sender.Enqueue(nodeID, nodeproto.Command{Work: nodeproto.Work{
		Type:     nodeproto.CommandHoldBack,
		HoldBack: &nodeproto.HoldBack{ForMs: lasting.Milliseconds(), BelowPriority: jobs.PriorityPlayNow},
	}})
	return notPlayed
}
