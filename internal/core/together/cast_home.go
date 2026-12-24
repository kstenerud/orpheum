// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"crypto/sha256"
	"time"
)

// A cast's home is its sender device's own session (D841 §1, cast.go): these are what a cast asks of
// the session it comes home to and plays in.

// hostMember is the session's host's member, nil for none. The caller holds the mutex.
func (current *session) hostMember() *member {
	for _, each := range current.members {
		if each.isHost {
			return each
		}
	}
	return nil
}

// takeUp has the session play on as playing, a group a cast brought home from a part (moveCastHome),
// its seq after both the session's and the part's so every device takes it as the newer, each of
// its devices told. The caller holds the mutex.
func (current *session) takeUp(now time.Time, playing group) {
	seq := max(current.group.seq, playing.seq)
	current.group = playing
	current.group.seq = seq + 1
	current.broadcast(Outbound{Type: MessageGroup, Seq: current.group.seq, Group: current.groupView(now)})
	current.sendRoster()
}

// anotherPlaysThan is whether a device that plays is attached by other than the cast castID's
// credentials: a player of the session's own, the film its, not the cast's to take off (CastReady).
// The caller holds the mutex.
func (current *session) anotherPlaysThan(castID int64) bool {
	for _, each := range current.members {
		for _, attached := range each.devices {
			if attached.role.plays() && each.castOf(attached.credentialHash) != castID {
				return true
			}
		}
	}
	return false
}

// hasAttached is whether any device of any role is attached to the session.
func (current *session) hasAttached() bool {
	for _, each := range current.members {
		if len(each.devices) > 0 {
			return true
		}
	}
	return false
}

// castOf is the cast whose credential has hash, 0 for a credential of no cast's or none kept.
func (each *member) castOf(hash [sha256.Size]byte) int64 {
	for _, kept := range each.credentials {
		if kept.hash == hash {
			return kept.castID
		}
	}
	return 0
}
