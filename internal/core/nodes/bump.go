// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"slices"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// tier is how much a piece of work on a node matters, lowest first (D255 §1): an operation expected
// to be slow, one expected to be fast, and work a person asked for.
type tier int

const (
	tierSlow tier = iota
	tierFast
	tierPersons
)

// tierOf is work's tier: a person's, by its job's priority, which a person's own request and a play
// give and a look does not (jobs.HasAPersonsClaim, D582 §2); else slow when it reads whole films or
// encodes them, and fast otherwise, as a scan's listing and examining are.
func tierOf(work nodeproto.Work, priority int64) tier {
	switch {
	case jobs.HasAPersonsClaim(priority):
		return tierPersons
	case readsWholeFiles(work) || work.MakeChunks != nil:
		return tierSlow
	}
	return tierFast
}

// takeRoomFor makes room for work of the incoming tier on a node's slot or device, which uses picks
// the attempts of: of those held there in a lower tier, the lowest tier, then the lowest priority,
// and of those one its node holds waiting before one it runs, and the newest, gives its room to the
// attempt of the taker's token (D255 §2, D324 §4). It is not stopped (D582 §3): its node, told with
// the taker's command whose room it takes, pauses it while it holds the taker, and it goes on from
// where it was after. It reports whether one gave its room.
func (all *Exchanges) takeRoomFor(nodeID int64, taker string, incoming tier, uses func(held Attempt) bool) bool {
	return all.takeRoomWhere(nodeID, taker, func(held Attempt) bool {
		return uses(held) && tierOf(held.Work, held.Priority) < incoming
	})
}

// takeRoomWhere marks, of the attempts its node holds that takeable picks and that yield to none
// yet, the one that gives way first (isBumpedBefore) as yielding to the taker: it holds no room in
// the core's window until the taker is forgotten (forgetAttempt) or gives the room back
// (giveBackRoom). It reports whether one was; takeRoomFor and displaceForPlayedTrickplay choose by it.
func (all *Exchanges) takeRoomWhere(nodeID int64, taker string, takeable func(held Attempt) bool) bool {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	var chosen *heldAttempt
	for _, held := range all.attempts {
		if held.NodeID != nodeID || held.yieldsTo != "" || held.Token == taker || !takeable(held.Attempt) {
			continue
		}
		if chosen == nil || isBumpedBefore(*held, *chosen) {
			chosen = held
		}
	}
	if chosen == nil {
		return false
	}
	chosen.yieldsTo = taker
	return true
}

// roomTakenBy is the tokens of the attempts that yield to the taker's, in order, for its command to
// name to the node (nodeproto.Command.TakesRoomOf).
func (all *Exchanges) roomTakenBy(taker string) []string {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	var tokens []string
	for token, held := range all.attempts {
		if held.yieldsTo == taker {
			tokens = append(tokens, token)
		}
	}
	slices.Sort(tokens)
	return tokens
}

// giveBackRoom ends the yielding to a taker, which was not given to the node after all or is
// forgotten: each attempt that gave it room holds its own again.
func (all *Exchanges) giveBackRoom(taker string) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	for _, held := range all.attempts {
		if held.yieldsTo == taker {
			held.yieldsTo = ""
		}
	}
}

// isBackgroundTrickplay is whether a held attempt is a trickplay run no one plays the film of: below
// the priority a played film's trickplay is told its node (priorityOnNode), which interest gives a
// film looked at or played alike.
func isBackgroundTrickplay(held Attempt) bool {
	return held.Work.MakeTrickplay != nil && held.Priority < priorityOnNode(held.Work, jobs.PriorityPlayNow)
}

// displaceForPlayedTrickplay makes way on its node for a played film's trickplay run, the taker's,
// once its attempt is kept (D573): every trickplay run held there that no one raised, waiting or
// running, yields to it, so the played film's scrub-bar pictures are made first. Both stay in the
// idle scheduling class on the node (priorityOnNode), which two runs would share: the played one
// alone is play-driven there (D580). A run that yields is paused on its node and goes on from the
// sheet it was making once the played one ends (D582 §3).
func (all *Exchanges) displaceForPlayedTrickplay(nodeID int64, taker string) {
	for all.takeRoomWhere(nodeID, taker, isBackgroundTrickplay) {
	}
}

// isBumpedBefore is whether one held attempt gives its room before another: the lower tier, then the
// lower priority, as the background's below the shown-interest rung's (D324 §4), then the one its
// node holds waiting, then the newer, and of two sent at once the later job.
func isBumpedBefore(one, other heldAttempt) bool {
	oneTier, otherTier := tierOf(one.Work, one.Priority), tierOf(other.Work, other.Priority)
	if oneTier != otherTier {
		return oneTier < otherTier
	}
	if one.Priority != other.Priority {
		return one.Priority < other.Priority
	}
	oneWaits, otherWaits := one.lastWord == nodeproto.ProgressWaiting, other.lastWord == nodeproto.ProgressWaiting
	if oneWaits != otherWaits {
		return oneWaits
	}
	if !one.SentAt.Equal(other.SentAt) {
		return one.SentAt.After(other.SentAt)
	}
	return one.JobID > other.JobID
}
