// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
)

// Node work is preempted for room by the exchanges alone, in three verbs on the attempts a node
// holds (node-work-design-2026-12-07 §3.4, TestArch_OnlyNodesPreemptsNodeWork):
//
//   - pause: work of a higher tier takes the room of an attempt, which its node pauses while it holds
//     the taker (TakesRoomOf, D582 §3; bump.go);
//   - hold: the work on a node no one plays is paused, and none given, until a time, for a reason
//     (holdReason: a played encode behind playback, D324 §5, or a played run measured alone, D572;
//     playing.go);
//   - cancel for room: an attempt's job is cancelled so its node's other runs keep faster than
//     playback (CancelForRoom, D250 §6).
//
// Which run is cut is its kind's judgment (internal/core/chunks keepRunsFast); the act, and when each
// node last gave room, are kept here.

// JobCancelling cancels a queued or running job by its id, answering jobs.ErrNotOpen for one no longer
// open: jobs.Queue.
type JobCancelling interface {
	Cancel(ctx context.Context, id int64) error
}

// errCancelsNoJob is exchanges built with no queue to cancel a job through (ExchangeParts.Jobs).
var errCancelsNoJob = errors.New("the exchanges were given no queue to cancel a job through")

// holdReason is why a node's work no one plays is held back. Each reason's hold is kept apart, so one
// ended never shortens another (D573).
type holdReason int

const (
	// A hold while a played encode is behind playback (D324 §5, HoldBackFor).
	holdBehindPlayback holdReason = iota
	// A hold while a played run's speed window is measured alone (D572,
	// HoldBackToMeasure), which its window's end lifts (EndHoldToMeasure).
	holdToMeasure
)

// roomGiven is when a node last gave room for the work it plays: an attempt's job cancelled for room,
// or its other work held back for a played encode behind playback.
type roomGiven struct {
	// at is when it last gave room in either way; zero for never.
	at time.Time
	// heldBackAt is when its work was last held back for a played encode behind playback, pausing some;
	// zero for never.
	heldBackAt time.Time
}

// CancelForRoom cancels the job of an attempt nodeID holds, so the node's other runs keep faster than
// playback (D250 §6), and marks the node as having given room at now (LastRoomGivenOn). The node is
// left settling to settle after its last room given, a cancel's or a hold's: within it the cancel is
// refused, false, and nothing done, so two preemptions judged at once on one node's progress do one
// thing; the check and the mark are one step. A job no longer open, ended as its kind looked, has
// nothing left to cancel and is no error: its run is cut all the same (the queue audit, 2026-11-23).
func (all *Exchanges) CancelForRoom(ctx context.Context, nodeID, jobID int64, settling time.Duration) (bool, error) {
	now := all.clock.Now()
	all.mutex.Lock()
	given := all.roomGiven[nodeID]
	if !given.at.IsZero() && now.Sub(given.at) < settling {
		all.mutex.Unlock()
		return false, nil
	}
	given.at = now
	all.roomGiven[nodeID] = given
	all.mutex.Unlock()
	if all.jobs == nil {
		return true, fmt.Errorf("cancel job %d for room on node %d: %w", jobID, nodeID, errCancelsNoJob)
	}
	if err := all.jobs.Cancel(ctx, jobID); err != nil && !errors.Is(err, jobs.ErrNotOpen) {
		return true, fmt.Errorf("cancel job %d for room on node %d: %w", jobID, nodeID, err)
	}
	return true, nil
}

// LastRoomGivenOn is when nodeID last gave room: a job cancelled for room (CancelForRoom), or its work
// held back for a played encode behind playback (HoldBackFor) that paused some; zero for never.
func (all *Exchanges) LastRoomGivenOn(nodeID int64) time.Time {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	return all.roomGiven[nodeID].at
}

// LastHeldBackOn is when nodeID's work was last held back for a played encode behind playback
// (HoldBackFor) and some was paused; zero for never.
func (all *Exchanges) LastHeldBackOn(nodeID int64) time.Time {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	return all.roomGiven[nodeID].heldBackAt
}

// heldUntilLocked is the latest hold standing on nodeID, of any reason; zero for none. Locked by its
// caller.
func (all *Exchanges) heldUntilLocked(nodeID int64) time.Time {
	var latest time.Time
	for _, until := range all.heldUntil[nodeID] {
		if until.After(latest) {
			latest = until
		}
	}
	return latest
}
