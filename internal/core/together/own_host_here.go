// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"slices"
	"time"
)

// HostedHere is what Host here made: the asking device's credential, the casts it ended as the
// session moved to that device, the casts of the asking device's that came along into it, and the
// casts that followed the move (D867 §7).
type HostedHere struct {
	// SessionID is the session the asking device has the part in now: the one asked for, or, where the
	// film alone moved, the session it moved into (D875 §6).
	SessionID     int64
	Credential    string
	Ended         []EndedCast
	CastsMoved    []int64
	CastsFollowed []int64
	// CastAgain is the cast a device the move cut off said its browser made, which the asking device
	// is offered to make again (D871 §8); nil for none.
	CastAgain *Casting
	// Position is where the session's film stood as it moved, which the asking device resumes it
	// from (D872 §3).
	Position time.Duration
	// IsPaused is whether the film stood paused as it moved, which the asking device takes on: a
	// taken-over film paused stays paused (D874 §6).
	IsPaused bool
}

// HereAsk is a move of userID's part in the session sessionID to the device that asks, deviceID
// (HostHere, GuestHere).
type HereAsk struct {
	SessionID, UserID, DeviceID int64
	// ToDevice is the asking device's name by its sign-in, which names the part's device from now
	// (D740 §4); none: the next hello names it.
	ToDevice string
	// Following are the casts that may follow the move, each to an Orpheum receiver of userID's
	// account (D867 §7); every other cast of the part ends as it moves.
	Following []int64
	// HeldCredential is the credential the asking device held the part by before it moved away,
	// which holds it again, nothing new made (D871 §2); none, or one the part was not taken from: a
	// new one.
	HeldCredential string
	// Move is the button pressed, which says what becomes of each cast (MoveTakeOverCast, MoveHere,
	// MoveTo; D875 §4, §20).
	Move string
	// Shown is what the asking device was shown the part plays, refused with ErrChanged where it plays
	// something else now (D875 §5); nil checks nothing.
	Shown *Shown
}

// move is the ask as partHere moves a part.
func (ask HereAsk) move() partMove {
	return partMove{toDevice: ask.ToDevice, toDeviceID: ask.DeviceID, toUserID: ask.UserID, following: ask.Following}
}

// partMove is where partHere moves a part to: the device's name and id, and the account whose casts in
// following go along with it (D867 §7), none where toUserID is 0.
type partMove struct {
	toDevice   string
	toDeviceID int64
	toUserID   int64
	following  []int64
	// intoSessionID is the session the part's film went into, where not the one it moved in: the
	// session the asking device hosts (filmIntoHosting); 0 for the same.
	intoSessionID int64
}

// follows is whether the cast goes along with the part to to.toDeviceID rather than end: a cast of
// to.toUserID's account to an Orpheum receiver, which the caller named in following (D867 §7).
func (to partMove) follows(cast *casting) bool {
	return to.toUserID != 0 && to.toDeviceID != 0 && cast.userID == to.toUserID && !cast.isGuests() &&
		slices.Contains(to.following, cast.id)
}

// takenOverSession is the session userID's device that asks may move to itself (HostHere): one they
// host, or any device of theirs' own, opened to others or not, which another device of theirs takes
// over (D872 §3). Another person's own session not opened is no session, as it is to every lookup by
// id; one opened is ErrNotHost, as any session they do not host. The caller holds the mutex.
func (hub *Hub) takenOverSession(sessionID, userID int64) (*session, error) {
	if own, found := hub.sessions[sessionID]; found && !own.isParty() && own.hostUserID == userID {
		return own, nil
	}
	return hub.hostedSession(sessionID, userID)
}

// hostOwnHere moves opened, a device's own session opened to others, to the host's device that asks,
// whose own session it is from now (D867 §7, reversing D771 §10 and D842 §2): one device hosts at a
// time. Every other device of the host's is told the session moved there and cut off, as for any
// session (partHere); a cast that follows plays on in it, sent from the asking device now, and every
// other ends. The device it was hosted on holds no session of its own until one is started (OpenOwn
// opens it anew). The asking device's own session is left to its idle end, its casts coming along
// into this one as at a join (castsGoAlong). Asked from the device it is on, it is a new credential
// alone. The caller holds the mutex.
func (hub *Hub) hostOwnHere(opened *session, host *member, made madeCredential, ask HereAsk) HostedHere {
	if ask.DeviceID == 0 || ask.DeviceID == opened.ownDevice {
		host.addCredential(made)
		opened.touch(hub.clock.Now())
		return HostedHere{SessionID: opened.id, Credential: made.credential}
	}
	// the session is the asking device's own from now: its credential is not one an opening gave
	made.isFromOpening = false
	done := hub.partHere(opened, host, made, ask.move())
	for _, each := range done.followed {
		hub.casts[each].isInOwnSession = false // here already: not one of the asking device's at home
	}
	moved := hub.castsGoAlongHosting(host, ask.DeviceID)
	hub.forgetOwn(opened)
	opened.ownDevice = ask.DeviceID
	hub.own[ask.DeviceID] = opened.id
	for _, each := range hub.casts {
		if each.sessionID == opened.id && each.memberID == host.id && each.senderDevice == ask.DeviceID {
			each.isInOwnSession = true
		}
	}
	opened.sendRoster()
	return HostedHere{
		SessionID: opened.id, Credential: made.credential, Ended: done.ended, CastsMoved: moved,
		CastsFollowed: done.followed,
		CastAgain:     done.castAgain,
	}
}

// castsGoAlongHosting moves each cast at home sent from deviceID into the part host has, hosting from
// that device now, as castsGoAlong does at a join: by Move to, the cast the asking device sends plays
// the film it took over (D875 §7 item 7). It returns the casts moved. The caller holds the mutex.
func (hub *Hub) castsGoAlongHosting(host *member, deviceID int64) []int64 {
	host.fromDevices = devicesOf(deviceID)
	defer func() { host.fromDevices = nil }()
	return hub.castsGoAlong(deviceID)
}
