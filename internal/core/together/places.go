// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"cmp"
	"context"
	"crypto/sha256"
	"fmt"
	"slices"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// A person is in one session at most, as host or as guest (D372 §8). Starting a session ends the
// one they host and takes them out of one they joined (Open); joining another asks first: the join
// is refused with InAnotherSessionError until the person says to leave the other (Leaving). A person
// is known by their sign-in, and a guest by link alone by the membership their browser keeps, which
// the join is given. A cast is not a session of the person's, and is left alone.

// place is a person's place in a session: the session, and their member in it.
type place struct {
	in *session
	as *member
}

// Leaving is what a join is told of the joining person's other places: a membership the browser
// keeps, of a session it may be in by link alone, whether the person said to leave the other to join
// this one, asked "Leave ‹session› to join this one?" (D372 §8), and whether they said to move the
// link's place here from the device it is on, asked "Move it here?" (D867 §5).
type Leaving struct {
	HeldCredential string
	ShouldLeave    bool
	ShouldMoveHere bool
	// Following are the casts that may follow a place moved here (ShouldMoveHere), each to an Orpheum
	// receiver of the opener's account (D867 §7); every other of the place's ends.
	Following []int64
}

// InAnotherSessionError is a join refused because its person is in another session, which they
// have not said to leave: whose it is, its host's name, and whether it is their own, for the
// question the client asks (D372 §8).
type InAnotherSessionError struct {
	HostName string
	IsHost   bool
}

func (refused *InAnotherSessionError) Error() string {
	if refused.IsHost {
		return "you host another Watch Together session; leave it to join this one"
	}
	return fmt.Sprintf("you are in %s's Watch Together session; leave it to join this one", refused.HostName)
}

// placesOf is every place person, signed in, holds, and the place held names by its credential,
// in a Watch Together session other than except: the host's first, then by session.
func (hub *Hub) placesOf(person *Person, held string, except int64) []place {
	var heldHash [sha256.Size]byte
	if held != "" {
		heldHash = sha256.Sum256([]byte(held))
	}
	var places []place
	for _, each := range hub.sessions {
		if !each.isParty() || each.id == except {
			continue
		}
		for _, candidate := range each.members {
			if each.isPersons(candidate, person) || (held != "" && candidate.admits(heldHash)) {
				places = append(places, place{in: each, as: candidate})
			}
		}
	}
	slices.SortFunc(places, func(one, other place) int {
		if one.as.isHost != other.as.isHost {
			if one.as.isHost {
				return -1
			}
			return 1
		}
		return cmp.Compare(one.in.id, other.in.id)
	})
	return places
}

// SignedIn is the person a device said hello signed in as, and which of their devices it is (the
// sign-in's device): a device in its person's session is never a cast target (D384 §3).
type SignedIn struct {
	Person
	DeviceID int64
}

// takeSignedIn makes the membership the person's a device said hello signed in as, where it is
// nobody's yet (D243 §2), and is the person's device it is; 0 for a hello signed in to nothing.
func (each *member) takeSignedIn(signedIn *SignedIn) int64 {
	if signedIn == nil {
		return 0
	}
	if each.person == nil {
		person := signedIn.Person
		each.person = &person
	}
	return signedIn.DeviceID
}

// SignedInDevicesWith is every signed-in device attached to the Watch Together session userID is in,
// as host or as a guest signed in, of any member, by the sign-in's device: none is a cast target for
// them, since a cast to one takes it from the session (D384 §3; the owner's S23, casting to the Mac
// that hosted the session, ended it, 2026-10-30). Empty when they are in none.
func (hub *Hub) SignedInDevicesWith(userID int64) []int64 {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	var devices []int64
	for _, place := range hub.placesOf(&Person{UserID: userID}, "", 0) {
		for _, each := range place.in.members {
			for _, attached := range each.devices {
				if attached.signedInDevice != 0 && !slices.Contains(devices, attached.signedInDevice) {
					devices = append(devices, attached.signedInDevice)
				}
			}
		}
	}
	return devices
}

// IsGuestIn is whether userID is a guest signed in to a Watch Together session, on any device of
// theirs, from their joining until the session ends for them: their browsing is masked out meanwhile,
// and a host's never is (D871 §12).
func (hub *Hub) IsGuestIn(userID int64) bool {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	return slices.ContainsFunc(hub.placesOf(&Person{UserID: userID}, "", 0),
		func(each place) bool { return !each.as.isHost })
}

// isPersons is whether candidate is person's place in the session: they host it, or joined it
// signed in; false for nobody.
func (current *session) isPersons(candidate *member, person *Person) bool {
	if person == nil {
		return false
	}
	return (candidate.isHost && current.hostUserID == person.UserID) ||
		(candidate.person != nil && candidate.person.UserID == person.UserID)
}

// refusalFor is the join's refusal for the person's other place.
func refusalFor(other place) *InAnotherSessionError {
	refused := &InAnotherSessionError{IsHost: other.as.isHost}
	for _, each := range other.in.members {
		if each.isHost {
			refused.HostName = each.name
		}
	}
	return refused
}

// leavePlace takes its person out of a session for another: one they host ends, each device told
// the host ended it, or as their device's own closes (hostEnds); from one they joined, they leave,
// each of their devices told so.
func (hub *Hub) leavePlace(ctx context.Context, held place) {
	now := hub.clock.Now()
	hub.logger.InfoContext(ctx, "watch together: a person left a session for another",
		slogx.EventKey, "togetherPersonSwitched", sessionIDAttribute, held.in.id, "memberId", held.as.id,
		"wasHost", held.as.isHost)
	if held.as.isHost {
		hub.hostEnds(ctx, held.in)
		return
	}
	hub.castsLeave(held.in, held.as, "left")
	held.in.remove(now, held.as, "left")
}

// remove takes a guest out of the session: each of their devices told why, their place's links
// ended, a lead of theirs passed on (D372 §5), and everyone told the roster.
func (current *session) remove(now time.Time, gone *member, reason string) {
	for _, each := range gone.devices {
		each.send(Outbound{Type: MessageEnded, Reason: reason})
	}
	current.endLinksOf(gone)
	delete(current.members, gone.id)
	current.touch(now)
	current.leaderStillHere(now, false, goneRemoved)
	current.sendRoster()
}
