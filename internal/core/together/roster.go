// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"cmp"
	"reflect"
	"slices"
	"strings"

	"github.com/kstenerud/orpheum/internal/platform/chars"
)

// roster is every member and their devices, as everyone sees them: never the host's notes.
func (current *session) roster() []MemberView {
	views := make([]MemberView, 0, len(current.members))
	for _, each := range current.members {
		view := MemberView{
			ID: each.id, Name: each.name, JoinOrder: each.joinOrder, IsHost: each.isHost, Device: each.deviceName,
			Devices: []DeviceView{}, LostAtMs: each.lostAtMs(),
		}
		if !each.isHost {
			view.Rights = new(each.rights)
		}
		for _, attached := range each.devices {
			isLeader := attached.id == current.leaderID
			leadsBecause := ""
			if isLeader {
				leadsBecause = current.leadsBecause
			}
			isCastee := each.isCastee(attached)
			// A castee's playback alone, which its remote shows and changes: no one else is shown
			// another's (D905 §3).
			var playback *Playback
			if isCastee {
				playback = attached.playback
			}
			view.Devices = append(view.Devices, DeviceView{
				ID: attached.id, Role: attached.role, IsBuffering: attached.buffering,
				Suspended: attached.suspended, CannotKeepUp: attached.cannotKeepUp,
				Status: attached.status(current.group.fileID != 0, isLeader), IsLeader: isLeader,
				Playback: playback, LeadsBecause: leadsBecause, CastState: attached.castState(),
				IsLinkPoor: attached.isLinkPoor, IsCastee: isCastee,
				IsSendingVoice: attached.isSendingVoice,
				IsCatchingUp:   isLeader && !attached.catchingUpSince.IsZero(),
			})
		}
		slices.SortFunc(view.Devices, func(one, other DeviceView) int { return cmp.Compare(one.ID, other.ID) })
		views = append(views, view)
	}
	// In the order they joined, the host first: the members are kept by id, and a map's order is
	// chance, which swapped the names on everyone's screen (the owner's test, 2026-10-05).
	slices.SortFunc(views, func(one, other MemberView) int { return cmp.Compare(one.ID, other.ID) })
	return views
}

// admit makes joining a member of the session in the place joinOrder, which nextJoinOrder gave, and
// returns them.
func (current *session) admit(joining *member, joinOrder int) *member {
	joining.joinOrder = joinOrder
	current.members[joining.id] = joining
	return joining
}

// nextJoinOrder takes the next place in the order the session's people joined it: as its host opens
// it, and as a link for a new person is made, so the invited person's chip has the colour they keep
// on joining by it; a link that ends unused leaves its place unused (D742 §2).
func (current *session) nextJoinOrder() int {
	taken := current.admitted
	current.admitted++
	return taken
}

// sendRoster tells every device the roster.
func (current *session) sendRoster() {
	current.lastRoster = current.roster()
	current.broadcast(Outbound{Type: MessageRoster, Roster: current.lastRoster, IsOpen: current.isParty()})
}

// sendRosterIfChanged tells every device the roster when it is not the one they were last told: a
// device's state report comes each second while its group waits, from each device, and each sent
// every device the roster, the same one most of the time (the audit of 2026-10-25, R2).
func (current *session) sendRosterIfChanged() {
	if roster := current.roster(); !reflect.DeepEqual(roster, current.lastRoster) {
		current.sendRoster()
	}
}

// broadcast sends message to every device of every member, encoded once for them all.
func (current *session) broadcast(message Outbound) {
	message.encoded = &sharedEncoding{}
	for _, each := range current.members {
		for _, attached := range each.devices {
			attached.send(message)
		}
	}
}

// deviceNameMost is the most of a device's name a member keeps, in characters: "Chrome on Android"
// is some 20, and anything far longer is not one.
const deviceNameMost = 64

// nameDevice keeps said, the name a device's hello gave itself, as the member's device, where they
// have none yet: the first device that names itself, the one they joined on, names them for the
// session (D742 §3), until the host moves it to another (HostHere, D740 §4).
func (each *member) nameDevice(said string) {
	if each.deviceName == "" {
		each.deviceName = deviceNameOf(said)
	}
}

// deviceNameOf is said as a device's name: one line, the spaces around it trimmed, at most
// deviceNameMost characters.
func deviceNameOf(said string) string {
	return chars.First(strings.Join(strings.Fields(said), " "), deviceNameMost)
}
