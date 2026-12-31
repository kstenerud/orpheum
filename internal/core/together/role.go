// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// takeRole takes a device's word that it now fulfils another part (D759): a page holds one
// connection to its session, whose part is what the page does now, a player mounting on it or
// leaving it. Its part changes in place, and with it all that playing implies, as if it had said hello
// in the new part and the old one's device had detached: one that comes to play starts as a hello in
// that part starts, loading, with no film and no run, and contends for the lead as its first state
// with the session's film comes (takeContention), a host's taking it as the newest of the host's
// players; one that stops playing ends its run, and, leading, hands the lead on at once as a leader
// gone does (leaderGone, goneBecause panel). Everyone is told the roster. A role that is none of the
// device roles is refused.
func (current *session) takeRole(ctx context.Context, now time.Time, who *member, from *device, message Inbound) {
	role := message.Role
	if !role.isKnown() {
		from.send(Refusal(codeInvalid, "a role that is none of video, panel or both", 0))
		return
	}
	from.canSetRate = message.CanSetRate
	if role == from.role {
		current.sendRosterIfChanged()
		return
	}
	wasPlayer, wasContender := from.role.plays(), current.contends(from)
	from.role = role
	if wasPlayer != role.plays() {
		current.endRun(who, from, passedOverPanel)
		from.startsPlayingAfresh()
	}
	current.logger.InfoContext(ctx, "watch together: a device's role changed",
		append([]any{slogx.EventKey, "togetherDeviceRole"},
			append(current.deviceAttributes(who, from), "role", string(role))...)...)
	current.takeContention(now, who, from, wasContender)
	current.sendRosterIfChanged()
}

// startsPlayingAfresh forgets what the device's player last said, as a device attached anew knows
// nothing of it: a player it has now is yet to load, and one it no longer has said nothing to keep.
func (each *device) startsPlayingAfresh() {
	each.buffering, each.suspended, each.hasBeenReady, each.cannotKeepUp = false, "", false, nil
	each.playing, each.playerChangedAt, each.playback, each.playerFileID = false, time.Time{}, nil, 0
	each.stalledSince, each.catchingUpSince, each.isSwitchingSound = time.Time{}, time.Time{}, false
	each.hasContended, each.place = false, devicePlace{}
}
