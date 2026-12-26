// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// A Watch Together session that nothing plays in and no one does anything in for the idle end is
// ended, as if its host had ended it (D346). Its links live as long as it does: a link does not
// expire unused (D867 §4). Ending a session ends its links and every membership at once (End).

// StartingIdleEnd is a session's idle end before the setting's, togetherIdleSessionEndHours, is
// first read (EndStale): its starting value, a copy which internal/core/api's
// TestTogether_TheStartingWaitsAreTheSettingsStarts holds equal (D346).
const StartingIdleEnd = 6 * time.Hour

// Lifetimes are how long a session lasts with nothing playing and no one doing anything in it
// (D346).
type Lifetimes struct {
	Idle time.Duration
}

// EndStale ends every session idle for lifetimes.Idle, each of its devices told "idle" (D346). Idle is
// neither playing, a playing group with a player attached, nor anything a member does: a command, a join,
// a leave, a link made or withdrawn, a member removed, or the host opening their session. What a device's
// page sends by itself (its state, pings, notes, voice signalling) is not something a member does. A
// device's own session ends here alone, said as its own (D829 §4, §5), and not while any device of any
// role is attached to it (D841 §2): a cast's receiver standing ready between videos keeps it, as its
// device's taking part in another's does (D842 §2). It returns the sessions it ended.
func (hub *Hub) EndStale(ctx context.Context, lifetimes Lifetimes) []int64 {
	now := hub.clock.Now()
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	var ended []int64
	for id, each := range hub.sessions {
		if each.isPlayedNow() || (each.ownDevice != 0 && each.hasAttached()) || hub.isSuspended(each) {
			each.lastActiveAt = now
			continue
		}
		if idle := now.Sub(each.lastActiveAt); idle >= lifetimes.Idle {
			each.logIdleEnd(ctx, idle)
			hub.endSession(each, "idle")
			ended = append(ended, id)
		}
	}
	return ended
}

// logIdleEnd says the session ended, idle for idle: a device's own as its own (D829 §10).
func (current *session) logIdleEnd(ctx context.Context, idle time.Duration) {
	if current.ownDevice != 0 {
		current.logger.InfoContext(ctx, "own session: ended, idle", slogx.EventKey, "ownSessionEndedIdle",
			sessionIDAttribute, current.id, "idleForMs", idle.Milliseconds())
		return
	}
	current.logger.InfoContext(ctx, "watch together: a session ended, idle", slogx.EventKey, "sessionEndedIdle",
		sessionIDAttribute, current.id, "idleForMs", idle.Milliseconds())
}

// isPlayedNow is whether the group plays to a player: playing, with a device that plays attached.
func (current *session) isPlayedNow() bool {
	if current.group.state != GroupPlaying {
		return false
	}
	for _, each := range current.members {
		for _, attached := range each.devices {
			if attached.role.plays() {
				return true
			}
		}
	}
	return false
}

// touch notes that a member did something in the session now: it is not idle (D346).
func (current *session) touch(now time.Time) {
	current.lastActiveAt = now
}
