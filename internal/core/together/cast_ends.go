// SPDX-License-Identifier: AGPL-3.0-or-later

package together

// The hub's own ends of a cast: its castee silent (D555 §3), its guest receiver's page shut (D826 §1),
// a guest's cast unanswered or idle (D358 §4, D469 §3), its caster gone; and the one way each is
// taken out of the hub (forget).

import (
	"context"
	"slices"
	"time"

	"github.com/kstenerud/orpheum/internal/core/events"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// EndedCast is a cast the hub ended of itself, for its caster's pages to be told: its id and whose.
type EndedCast struct {
	CastID int64
	UserID int64
}

// CastHeard notes that the castee of the cast castID that userID cast took it now (its OK, or a cast
// taken asking nothing, D468 §1): it is accepted, asked no more, and its deadline runs from now (D555
// §3).
func (hub *Hub) CastHeard(ctx context.Context, castID, userID int64) {
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	if heard, found := hub.casts[castID]; found && heard.userID == userID && !heard.isGuests() {
		heard.heardAt = hub.clock.Now()
		heard.handed.isAccepted = true
	}
}

// heardFrom notes that from, a device of sender's, said something now: where it plays a cast, by a
// credential of it, or is the device the cast was sent to, as a ready page that plays nothing is, the
// cast's castee is heard (D555 §3); any device of a cast keeps which, for the
// state its castee says it in (§4). The caller holds the mutex.
func (hub *Hub) heardFrom(sender *member, from *device, now time.Time) {
	for _, held := range sender.credentials {
		if held.castID == 0 || held.hash != from.credentialHash {
			continue
		}
		if heard, found := hub.casts[held.castID]; found {
			from.cast = heard // a panel too: a castee leading its person's session says its state here
			if from.role.plays() || isReceiver(heard, from) {
				heard.heardAt = now
			}
		}
		return
	}
}

// isReceiver is whether from is signed in as the device cast was sent to.
func isReceiver(cast *casting, from *device) bool {
	return cast.receiverDevice != 0 && from.signedInDevice == cast.receiverDevice
}

// EndSilentCasts ends each cast whose castee has said nothing for CastSilentAfter, by the cast's own
// deadline, each of its devices told receiverGone, and returns them for their casters' pages to be
// told (D555 §3). A castee whose socket only closed is silent too: a page loaded again says hello
// within the wait and keeps its cast.
func (hub *Hub) EndSilentCasts(ctx context.Context) []EndedCast {
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	now := hub.clock.Now()
	ended := []EndedCast{}
	for _, each := range hub.casts {
		if hub.forgetGone(each) || each.heardAt.IsZero() || now.Sub(each.heardAt) < CastSilentAfter {
			continue
		}
		ended = append(ended, EndedCast{CastID: each.id, UserID: each.userID})
		hub.endCast(each, CastReceiverGone)
	}
	return ended
}

// endShutCast ends, stopped, the cast gone played, its guest receiver's connection shut cleanly
// (GoneShut): its page shut down, as Chrome's own Stop leaves it, and nothing is waited for (D826 §1).
// A device that played no cast, or a cast another of the session's devices still plays, or one that
// has left the session gone was in (a receiver moved on), is left as it is. The caller holds the
// mutex.
func (hub *Hub) endShutCast(where *session, left *member, gone *device) {
	cast := gone.cast
	if cast == nil || !gone.role.plays() || hub.casts[cast.id] != cast || cast.sessionID != where.id {
		return
	}
	for _, other := range left.devices {
		if other.cast == cast && other.role.plays() {
			return
		}
	}
	hub.logger.Info("watch together: a cast's guest receiver shut its connection, so the cast ended",
		slogx.EventKey, "castShut", "castId", cast.id, sessionIDAttribute, where.id)
	hub.endCast(cast, CastStopped)
}

// EndGuestCasts ends each guest's cast by link (GuestCastPart) whose castee has not said hello
// within unansweredAfter of the cast's start, as unanswered (D358 §4), or whose session has played
// nothing for idleAfter, as idle (D469 §3): each by the one end a cast has, its devices told why and
// its credentials taken back, as its silence ends it by EndSilentCasts (D555 §3, §5). It returns
// them, whose casters are known by membership alone, for the ends to be logged.
func (hub *Hub) EndGuestCasts(ctx context.Context, unansweredAfter, idleAfter time.Duration) []EndedCast {
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	now := hub.clock.Now()
	ended := []EndedCast{}
	for _, each := range hub.casts {
		if !each.isGuests() || hub.forgetGone(each) {
			continue
		}
		where, _ := hub.castersPart(each)
		reason := ""
		switch {
		case each.heardAt.IsZero():
			if now.Sub(each.openedAt) >= unansweredAfter {
				reason = CastUnanswered
			}
		case where.group.state != GroupPlaying && now.Sub(where.group.at) >= idleAfter:
			reason = CastIdle
		}
		if reason == "" {
			continue
		}
		ended = append(ended, EndedCast{CastID: each.id})
		hub.endCast(each, reason)
	}
	return ended
}

// forgetGone forgets the cast where its caster's membership has gone, or holds none of its
// credentials any more, as a guest's sending device's credential gone takes back its cast's
// (endCastsWhere), or their place taken over by a new link cuts their devices off (moveTo): whether
// it was. Its devices were let go as its credentials went; its end is told castEnded all the same,
// as movedAway, so its sender's pages hear it (D621 step 2). The caller holds the mutex.
func (hub *Hub) forgetGone(cast *casting) bool {
	_, caster := hub.castersPart(cast)
	if caster != nil && slices.ContainsFunc(caster.credentials, func(held credential) bool {
		return held.castID == cast.id
	}) {
		return false
	}
	hub.forget(cast, CastMovedAway)
	return true
}

// forget takes the cast ended out of the hub for reason, castEnded told it as the lock is let go
// (unlockTelling): every end of a cast, endCast's and forgetGone's, goes through it. The caller holds
// the mutex.
func (hub *Hub) forget(ended *casting, reason string) {
	delete(hub.casts, ended.id)
	hub.castsEndedToTell = append(hub.castsEndedToTell,
		events.CastEnded{CastID: ended.id, UserID: ended.userID, Reason: reason})
}
