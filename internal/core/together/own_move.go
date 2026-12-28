// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import "errors"

// A part moved to the device that asks (HostHere, GuestHere) is moved by one of the buttons the
// session sheet offers for it, which says what becomes of each cast (D875 §3, §4, §20).
const (
	// MoveTakeOverCast takes over the cast the part sends, which plays on without a break, sent from
	// the asking device now; the asking device's own casts end first.
	MoveTakeOverCast = "takeOverCast"
	// MoveHere plays the film on the asking device's screen: the part's casts end, and the asking
	// device's own casts end first.
	MoveHere = "moveHere"
	// MoveTo plays the film where the asking device casts: the part's casts end, and the asking
	// device's cast comes along into the session, playing its film in place of what it played.
	MoveTo = "moveTo"
)

var (
	// ErrChanged is a move asked for what the part played as the asking device was shown it, which
	// it plays no more: another film, or another receiver, or none (D875 §5). Nothing is changed.
	ErrChanged = errors.New("what that device plays has changed since it was shown")
	// ErrNothingFollows is a take over of a cast where none of the part's may follow to the asking
	// device. Nothing is changed.
	ErrNothingFollows = errors.New("that device sends no cast this device can take over")
	// ErrNotCasting is a move to the asking device's receiver from a device that casts nothing.
	// Nothing is changed.
	ErrNotCasting = errors.New("this device casts to nothing to move the film to")
	// A move by no button there is.
	errUnknownMove = errors.New("no such move")
)

// Shown is what a device was shown as its person pressed a move (D875 §5): the film the part plays,
// the cast it sends it by, and the cast the asking device sends, each cast 0 for none.
type Shown struct {
	FileID, CastID, MyCastID int64
}

// CastReceiverPlaysOther is the end of a cast to a device that takes another film over, moved there
// or its cast taken (D875 §7 item 8): its sender has the film back paused and says the device plays
// something else now, not that it cast the film onward (CastReceiverCastOnward).
const CastReceiverPlaysOther = "receiverPlaysOther"

// prepareMove checks ask's move of the part moved in movedIn, and then, with nothing left to refuse
// it, ends what the move ends before it moves (D875 §7 item 7): the asking device's own casts but for
// Move to, and any cast it takes from another device (item 8), so none of them goes along with it
// into movedIn with its old film. A cast of the part itself is partHere's. It returns ask with the
// casts that may follow: only a take over's. A refusal changes nothing. The caller holds the mutex.
func (hub *Hub) prepareMove(movedIn *session, moved *member, ask HereAsk) (HereAsk, error) {
	if err := hub.checkMove(movedIn, moved, ask); err != nil {
		return ask, err
	}
	for _, each := range hub.casts {
		if each.sessionID == movedIn.id && each.memberID == moved.id {
			continue
		}
		switch {
		case ask.DeviceID == 0:
		case each.receiverDevice == ask.DeviceID:
			hub.endCast(each, CastReceiverPlaysOther)
		case ask.Move != MoveTo && each.isSentFrom(ask.UserID, ask.DeviceID):
			hub.endCast(each, CastStopped)
		}
	}
	if ask.Move != MoveTakeOverCast {
		ask.Following = nil
	}
	return ask, nil
}

// checkMove is the error ask's move of the part moved in movedIn is refused with, nil where it may
// go ahead. The caller holds the mutex.
func (hub *Hub) checkMove(movedIn *session, moved *member, ask HereAsk) error {
	partCast, myCast := hub.castOfPart(movedIn, moved), hub.castSentFrom(movedIn, moved, ask)
	if ask.Shown != nil && (movedIn.group.fileID != ask.Shown.FileID ||
		castIDOf(partCast) != ask.Shown.CastID || castIDOf(myCast) != ask.Shown.MyCastID) {
		return ErrChanged
	}
	switch ask.Move {
	case MoveHere:
		return nil
	case MoveTakeOverCast:
		if partCast == nil || !ask.move().follows(partCast) {
			return ErrNothingFollows
		}
		return nil
	case MoveTo:
		if myCast == nil {
			return ErrNotCasting
		}
		return nil
	}
	return errUnknownMove
}

// castOfPart is the cast the member moved sends in movedIn, nil for none: a seat lends one cast at a
// time (D871 §4). The caller holds the mutex.
func (hub *Hub) castOfPart(movedIn *session, moved *member) *casting {
	for _, each := range hub.casts {
		if each.sessionID == movedIn.id && each.memberID == moved.id {
			return each
		}
	}
	return nil
}

// castSentFrom is the cast ask's device sends, but for the part's own, nil for none: a device sends
// one cast at most (D337 §6). The caller holds the mutex.
func (hub *Hub) castSentFrom(movedIn *session, moved *member, ask HereAsk) *casting {
	for _, each := range hub.casts {
		if each.isSentFrom(ask.UserID, ask.DeviceID) && (each.sessionID != movedIn.id || each.memberID != moved.id) {
			return each
		}
	}
	return nil
}

// castIDOf is the cast's id, 0 for none.
func castIDOf(of *casting) int64 {
	if of == nil {
		return 0
	}
	return of.id
}

// isSentFrom is whether the cast is userID's own, sent from deviceID; never one a guest made.
func (of *casting) isSentFrom(userID, deviceID int64) bool {
	return deviceID != 0 && of.userID == userID && of.senderDevice == deviceID && !of.isGuests()
}
