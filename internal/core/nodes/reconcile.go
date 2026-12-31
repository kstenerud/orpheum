// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"context"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Reconcile reconciles the jobs given to a node with what its status says it holds (D234 §6). An
// attempt it lists, waiting, running, paused or with its result on its way, is heard of, its lease
// renewed and its job adopted (S82). One it does not list is judged by nothing here: its lease, not
// renewed, lapses one lease after the node last listed it, or after it was given, and Watch settles
// it then, the same whether its command was on its way or taken (B3 of node-work-design-2026-12-07).
// One it holds that the core did not give it, or no longer wants, is a broken invariant, and the node
// is told to drop it (S91, G4), unless its command is on its way (onTheirWay) or the core told the
// node to stop it, or settled it by its result, less than one lease ago; one whose result is on its
// way is left to it. One the node
// says has not moved for MovementWindow is stopped, as a stall (ErrNotMoving): the core holds work
// only while it moves, waiting work moving as the work ahead of it does (D233 §5).
func (all *Exchanges) Reconcile(
	ctx context.Context, nodeID int64, held []nodeproto.HeldAttempt, onTheirWay map[string]bool,
) {
	heldByToken := make(map[string]nodeproto.HeldAttempt, len(held))
	for _, each := range held {
		heldByToken[each.AttemptToken] = each
	}
	now := all.clock.Now()
	lease := all.lease(ctx)
	all.mutex.Lock()
	unknown := all.unknownHeld(held, onTheirWay, now, lease)
	all.forgetLetGo(heldByToken, now, lease)
	for token, attempt := range all.attempts {
		each, isHeld := heldByToken[token]
		if attempt.NodeID != nodeID {
			continue
		}
		attempt.isUnlisted = !isHeld
		if isHeld {
			attempt.lastHeard = now
			if word, isWord := wordOfHeld(each.State); isWord {
				attempt.hear(word, now)
			}
		}
	}
	all.mutex.Unlock()
	all.stopNotMoving(ctx, nodeID, heldByToken)
	for _, each := range unknown {
		all.brokeAnInvariant(ctx, nodeID, "a node holds work no job was given, or no job wants", each.JobID,
			each.AttemptToken)
		all.sender.Enqueue(nodeID, CancelCommand(each.JobID, each.AttemptToken))
	}
}

// unknownHeld are the attempts a node holds that it was not given, are not on their way to it, and
// were not let go (told to stop, or settled) within one lease; the mutex held.
func (all *Exchanges) unknownHeld(
	held []nodeproto.HeldAttempt, onTheirWay map[string]bool, now time.Time, lease time.Duration,
) []nodeproto.HeldAttempt {
	var unknown []nodeproto.HeldAttempt
	for _, each := range held {
		letGoAt, isLetGo := all.letGo[each.AttemptToken]
		isLetGo = isLetGo && now.Sub(letGoAt) < lease
		if _, isGiven := all.attempts[each.AttemptToken]; !isGiven && each.State != nodeproto.HeldEnded &&
			!onTheirWay[each.AttemptToken] && !isLetGo {
			unknown = append(unknown, each)
		}
	}
	return unknown
}

// forgetLetGo drops each attempt let go that its node no longer holds, has ended, or held for one
// lease since; the mutex held.
func (all *Exchanges) forgetLetGo(heldByToken map[string]nodeproto.HeldAttempt, now time.Time, lease time.Duration) {
	for token, letGoAt := range all.letGo {
		if each, isHeld := heldByToken[token]; !isHeld || each.State == nodeproto.HeldEnded ||
			now.Sub(letGoAt) >= lease {
			delete(all.letGo, token)
		}
	}
}

// lease is how long the core holds an attempt for its node without hearing of it (leaseFor), by
// nodeSilentAfterSeconds, or its starting value when it cannot be read.
func (all *Exchanges) lease(ctx context.Context) time.Duration {
	silentAfter, err := all.settings.Duration(ctx, settings.NodeSilentAfterSeconds)
	if err != nil {
		silentAfter = settings.StartingDuration(settings.NodeSilentAfterSeconds)
		all.logger.WarnContext(ctx, "could not read nodeSilentAfterSeconds for the lease; taking its starting value",
			slogx.EventKey, "leaseSilentAfterUnreadable", "startingValue", silentAfter.String(), "err", err)
	}
	return leaseFor(silentAfter)
}

// leaseFloor is the shortest lease, whatever nodeSilentAfterSeconds is set to (the owner,
// 2026-12-07): a node told to stop an attempt lists it until its kill grace of ten seconds has
// ended the work, and a slow write of an assignment is not live work lost.
const leaseFloor = 30 * time.Second

// leaseFor is the lease on each attempt a node holds when the core shows a node silent after
// silentAfter: three of the node's status intervals (StatusEveryFor), so a status lost or late
// lapses none, and never under leaseFloor. Each status that lists the attempt, and each progress
// on it, renews it; one lapsed is settled (Watch). A node told to stop an attempt may go on listing
// it for one lease: its cancel reaches a connected node within a status, and the node ends the work
// within its kill grace.
func leaseFor(silentAfter time.Duration) time.Duration {
	return max(leaseFloor, 3*time.Duration(StatusEveryFor(silentAfter))*time.Second)
}

// lapses says whether an attempt, on a node that is away or not (isAway),
// is to be settled now: its lease has run out, and something says which way to settle it. A node
// away parks it. A node that gave a status since, not listing it, lost it. One that gave none since
// has said nothing of any attempt: it is going away, its last word, a poll or another attempt's
// progress, later than its last status, and it is not judged until it is away or gives a status
// (staging, 2026-12-07: a node stopped with work waiting was said to have lost it two seconds before
// it was silent). Two leases bound that, for a node that holds its connection and gives no status.
func lapses(held heldAttempt, isAway bool, now time.Time, lease time.Duration) bool {
	unheard := now.Sub(held.lastHeard)
	if unheard < lease {
		return false
	}
	return isAway || held.isUnlisted || unheard >= 2*lease
}

// nodesAway are the nodes holding attempts that are not connected, by id.
func (all *Exchanges) nodesAway(ctx context.Context) map[int64]bool {
	all.mutex.Lock()
	away := map[int64]bool{}
	for _, held := range all.attempts {
		away[held.NodeID] = false
	}
	all.mutex.Unlock()
	for nodeID := range away {
		_, away[nodeID] = jobqueue.ParkingOf(all.sender.Unanswered(ctx, nodeID, ErrNodeSilent))
	}
	return away
}

// lapsed is the answer to an attempt whose lease lapsed (lapses): parked on its node when the node went away
// (ErrNodeSilent), and otherwise lost (ErrWorkLost, D248), the node connected and not listing it, a
// broken invariant, logged and counted.
func (all *Exchanges) lapsed(ctx context.Context, attempt Attempt, lease time.Duration) error {
	silent := fmt.Errorf("node %d said nothing about %s job %d for its lease of %s: %w", attempt.NodeID,
		attempt.Kind, attempt.JobID, lease, ErrNodeSilent)
	parked := all.sender.Unanswered(ctx, attempt.NodeID, silent)
	if _, isParked := jobqueue.ParkingOf(parked); isParked {
		return parked
	}
	all.brokeAnInvariant(ctx, attempt.NodeID, "a node does not hold work given to it", attempt.JobID, attempt.Token)
	return fmt.Errorf("node %d has not listed %s job %d for its lease of %s: %w", attempt.NodeID, attempt.Kind,
		attempt.JobID, lease, ErrWorkLost)
}

// stopNotMoving stops each attempt the node holds that it says has not moved for MovementWindow,
// and resolves it as not moving (ErrNotMoving).
func (all *Exchanges) stopNotMoving(ctx context.Context, nodeID int64, heldByToken map[string]nodeproto.HeldAttempt) {
	all.unanswered(ctx, func(attempt heldAttempt) bool {
		each, isHeld := heldByToken[attempt.Token]
		return attempt.NodeID == nodeID && isHeld && each.State != nodeproto.HeldEnded &&
			time.Duration(each.SinceMovedMs)*time.Millisecond >= MovementWindow
	}, func(attempt Attempt) error {
		each := heldByToken[attempt.Token]
		return fmt.Errorf("node %d says %s job %d, %s, has not moved for %s: %w", nodeID, attempt.Kind,
			attempt.JobID, each.State, (time.Duration(each.SinceMovedMs) * time.Millisecond).Round(time.Second),
			ErrNotMoving)
	}, true)
}

// wordOfHeld is the node's word on an attempt its status lists, as its progress would say it, and
// whether it says one: an ended attempt's word is its result.
func wordOfHeld(state nodeproto.HeldState) (nodeproto.ProgressState, bool) {
	switch state {
	case nodeproto.HeldWaiting:
		return nodeproto.ProgressWaiting, true
	case nodeproto.HeldRunning:
		return nodeproto.ProgressRunning, true
	case nodeproto.HeldPaused:
		return nodeproto.ProgressPaused, true
	case nodeproto.HeldEnded:
	}
	return "", false
}

// brokeAnInvariant logs and counts a difference between what the core gave a node and what it holds,
// which is reconciled, never silently (D234 §4).
func (all *Exchanges) brokeAnInvariant(ctx context.Context, nodeID int64, what string, jobID int64, token string) {
	all.mutex.Lock()
	all.brokenInvariants[nodeID]++
	all.mutex.Unlock()
	all.logger.WarnContext(ctx, "a broken invariant",
		slogx.EventKey, "brokenInvariant", "invariant", what, "nodeId", nodeID, "jobId", jobID,
		"attemptToken", token)
}

// BrokenInvariants is how many differences between what the core gave a node and what it held this
// core has reconciled, for This machine (Phase 6).
func (all *Exchanges) BrokenInvariants(nodeID int64) int {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	return all.brokenInvariants[nodeID]
}

// LossesGivenUp counts a job the queue gave up once its node lost its work
// jobqueue.LossesInARowGivenUp times in a row against the node holding its last attempt, still held
// as the queue settles it: the queue's hook (jobs.Queue.OnLossesGivenUp, D640).
func (all *Exchanges) LossesGivenUp(_ context.Context, jobID int64) {
	counted := map[int64]bool{}
	for _, attempt := range all.attemptsOfJob(jobID) {
		if counted[attempt.NodeID] {
			continue
		}
		counted[attempt.NodeID] = true
		all.mutex.Lock()
		all.givenUpForLosses[attempt.NodeID]++
		all.mutex.Unlock()
	}
}

// GivenUpForLosses is how many jobs this core gave up once a node lost their work
// jobqueue.LossesInARowGivenUp times in a row, for This machine (D640).
func (all *Exchanges) GivenUpForLosses(nodeID int64) int {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	return all.givenUpForLosses[nodeID]
}
