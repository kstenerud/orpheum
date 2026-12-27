// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Link is a device's own judgement of its link, from its call's loss and round trip and its film's
// stalls, which only the device can measure: said on a change, with its own hysteresis, so the roster
// changes seldom (D740 §10).
type Link string

// The judgements a device says of its link.
const (
	// LinkFine is a link that carries the call and the film, what a device that says nothing has.
	LinkFine Link = "fine"
	// LinkPoor is a link that drops the call or stalls the film.
	LinkPoor Link = "poor"
)

// isKnown is whether link is a judgement a device may say.
func (link Link) isKnown() bool {
	switch link {
	case LinkFine, LinkPoor:
		return true
	}
	return false
}

// status is where the device stands with its group (DeviceStatus), isPlaying whether the session
// plays a film and isLeader whether the device leads it: what its page waits on first, then its
// player's state. A device whose state said it plays no film here, its film handed to its cast's
// receiver, waits on nothing of its own: its person's status is then its castee's (D371 §4, D867 §12).
// A follower that buffers catches up; the leader that does is the group's buffering (D371 §1, §2).
func (each *device) status(isPlaying, isLeader bool) DeviceStatus {
	switch {
	case !each.role.plays():
		return ""
	case each.standing == StandingNeedsTap:
		return StatusNeedsTap
	case !isPlaying, each.saysItPlaysNoFilm():
		return ""
	case !each.hasBeenReady:
		return StatusLoading
	case each.suspended != "":
		return StatusSuspended
	case each.buffering && isLeader:
		return StatusBuffering
	case each.buffering:
		return StatusCatchingUp
	}
	return StatusWatching
}

// saysItPlaysNoFilm is whether the device's latest state said its player has no film: a page whose
// film plays on its cast's receiver (tellsNoFilmHere), not one yet to say anything.
func (each *device) saysItPlaysNoFilm() bool {
	return !each.place.at.IsZero() && each.playerFileID == 0
}

// takeCastState keeps what state a cast's castee says its cast is in with the cast (D555 §4), logs
// each change, and tells everyone, the cast's remote among them; a state no castee says, or one said
// by a device of no cast, is refused.
func (current *session) takeCastState(ctx context.Context, who *member, from *device, state CastState) {
	if !state.isKnown() || from.cast == nil {
		from.send(Refusal(codeInvalid, "no cast state a castee says, or no cast", 0))
		return
	}
	if state == from.cast.state && from.saysCastState {
		return
	}
	from.cast.state, from.saysCastState = state, true
	current.logger.InfoContext(ctx, "cast: its castee said what state the cast is in",
		append([]any{slogx.EventKey, "castStateReported"},
			append(current.deviceAttributes(who, from), "castId", from.cast.id, "castState", string(state))...)...)
	current.sendRoster()
}

// castState is what state the device's cast is in, for a device that said one, its castee; empty
// for every other device.
func (each *device) castState() CastState {
	if each.cast == nil || !each.saysCastState {
		return ""
	}
	return each.cast.state
}

// takeStanding keeps what a device's page says it waits on, logs each change, and tells everyone; a
// standing no page says is refused.
func (current *session) takeStanding(ctx context.Context, who *member, from *device, standing Standing) {
	if !standing.isKnown() {
		from.send(Refusal(codeInvalid, "no standing a page says", 0))
		return
	}
	if standing == from.standing {
		return
	}
	from.standing = standing
	current.logger.InfoContext(ctx, "watch together: a device's page said what it waits on",
		append([]any{slogx.EventKey, "togetherPageWaiting"},
			append(current.deviceAttributes(who, from), "standing", string(standing))...)...)
	current.sendRoster()
}

// takeLink keeps a device's own judgement of its link, logs each change, and tells everyone, whose
// devices mark its person's chip while it is poor (D740 §10); a judgement no device says is refused.
func (current *session) takeLink(ctx context.Context, who *member, from *device, link Link) {
	if !link.isKnown() {
		from.send(Refusal(codeInvalid, "no judgement of a link a device says", 0))
		return
	}
	isPoor := link == LinkPoor
	if isPoor == from.isLinkPoor {
		return
	}
	from.isLinkPoor = isPoor
	current.logger.InfoContext(ctx, "watch together: a device judged its link",
		append([]any{slogx.EventKey, "togetherDeviceLink"},
			append(current.deviceAttributes(who, from), "link", string(link))...)...)
	current.sendRoster()
}

// takeVoiceSending keeps a device's word that its voice sends, logs each change, and tells everyone,
// whose devices judge by it that they cannot hear it while its call carries nothing (D867 §12).
func (current *session) takeVoiceSending(ctx context.Context, who *member, from *device, isSending bool) {
	if isSending == from.isSendingVoice {
		return
	}
	from.isSendingVoice = isSending
	current.logger.InfoContext(ctx, "watch together: a device said whether its voice sends",
		append([]any{slogx.EventKey, "togetherVoiceSending"},
			append(current.deviceAttributes(who, from), "isSending", isSending)...)...)
	current.sendRoster()
}
