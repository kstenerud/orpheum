// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"fmt"
	"slices"
	"time"

	discoverylink "github.com/kstenerud/orpheum/discovery/link"
	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/discovery/safe32code"
)

// ErrOwnSession is a link opened by its own session's host, signed in (LinkOwnSession): refused, so
// the host is told it is their own session and offered the hosting on that device, rather than
// admitted to it as a guest (D867 §12).
var ErrOwnSession = errors.New("this link is to your own Watch Together session")

// link is one person's way in (D246 §3), with the host's note of who it is for. It names one place,
// a person's, and admits whoever opens it as often as it is used until the session ends: it does not
// expire unused, is not spent by its first use, and using it ends no other (D867 §4). Opened where
// its place is on another device already, it moves the place here once its holder says to (D867 §5).
type link struct {
	id int64
	// placeID is the place it gives.
	placeID    int64
	secretHash [sha256.Size]byte
	// root is the link's root key, whose locate hash a discovery finds the core by while the link is
	// live, and under which an offer through it and a page's ask for the core's key are proven
	// (D776 §12).
	root proof.LinkRoot
	// made is the link itself, kept for the host to pass on again: a page reloaded before it was
	// shared lost it, and a guest comes back by it on the browser that joined (D267 §1, §5).
	made     discoverylink.Link
	hostNote string
	// joinOrder is the place in the session's join order of whoever joins by it: taken as the link is
	// made, so their chip has the colour they keep on joining (D742 §2).
	joinOrder int
	// usedBy is the member whose place it is, once someone joined by it, or 0 while it waits.
	usedBy int64
	// madeAt is when it was made, which the host's list says of it while it waits (D740).
	madeAt time.Time
}

// AddLink makes a link at origin, the client's (D776 §1), for one person to join by, with the host's
// note of who it is for, which only the host sees (D246 §3). It gives no right to playback:
// whoever joins by it starts with none, and the host gives them control once they are in
// (GiveRights; R24, D752 §7).
func (hub *Hub) AddLink(ctx context.Context, sessionID, hostUserID int64, hostNote, origin string) (LinkMade, error) {
	if hostNote == "" {
		return LinkMade{}, ErrNoNote
	}
	made, err := hub.newLink(origin)
	if err != nil {
		return LinkMade{}, err
	}
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	hosted, err := hub.hostedSession(sessionID, hostUserID)
	if err != nil {
		return LinkMade{}, err
	}
	hub.lastID++
	now := hub.clock.Now()
	made.id, made.placeID, made.hostNote = hub.lastID, hub.lastID, hostNote
	made.joinOrder, made.madeAt = hosted.nextJoinOrder(), now
	hosted.links[hub.lastID] = made
	hosted.touch(now)
	hub.linksChanged()
	return made.madeView(), nil
}

// newLink is a new link at origin, its secret new (discoverylink.NewSecret), with its hash and root
// key; the rest is the caller's.
func (hub *Hub) newLink(origin string) (*link, error) {
	secret, err := discoverylink.NewSecret(hub.random)
	if err != nil {
		return nil, err
	}
	made, err := discoverylink.New(origin, discoverylink.KindTogether, secret)
	if err != nil {
		return nil, fmt.Errorf("make a link: %w", err)
	}
	root, err := made.Root()
	if err != nil {
		return nil, fmt.Errorf("make a link: %w", err)
	}
	return &link{secretHash: sha256.Sum256([]byte(made.Secret)), root: root, made: made}, nil
}

// madeView is the link just made, as its host is given it.
func (each *link) madeView() LinkMade {
	return LinkMade{
		LinkID: each.id, Secret: each.made.Secret, Link: each.made.String(), JoinOrder: each.joinOrder,
	}
}

// RemoveLink withdraws a link: it admits no one from now on, and a member who joined by it stays.
func (hub *Hub) RemoveLink(ctx context.Context, sessionID, hostUserID, linkID int64) error {
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	hosted, err := hub.hostedSession(sessionID, hostUserID)
	if err != nil {
		return err
	}
	if _, found := hosted.links[linkID]; !found {
		return ErrNoLink
	}
	hosted.endLink(linkID)
	hosted.touch(hub.clock.Now())
	return nil
}

// Join admits the person a link was made for, as a member named name, the name the others see
// (D246 §3); signed in, as signedIn's person, whose devices have the membership back without the
// link (D267 §2), joining from signedIn's device, whose own session is suspended while they are
// here and whose casts at home go along (D771 §2, §3). Not signed in, signedIn is nil. A person is
// in one session at most (D372 §8): one in another, signed in or by the membership their browser
// keeps, leaving.HeldCredential, is refused with InAnotherSessionError until they say to leave it,
// leaving.ShouldLeave, and then leaves it. A link someone joined by already gives its place again
// (D867 §4): refused with ErrPlaceElsewhere until its holder says to move the place here,
// leaving.ShouldMoveHere, which then moves it (moveHere), keeping its name and the control the host
// gave it (D867 §5, §12), and making it the account of whoever opened the link last, or no account's
// where they are not signed in (D867 §13). The name is only a new place's: an empty one for it is
// ErrNoName. The session's own host, signed in, is refused with ErrOwnSession (D867 §12), and a
// signed-in guest whose part is on another of their devices, once asked to move it here or to leave
// its session, takes the seat by the answer; only a part the join would leave seated elsewhere is
// refused, with ErrSeatElsewhere (seat.go, D867 §14, D869).
func (hub *Hub) Join(ctx context.Context, secret, name string, signedIn *SignedIn, leaving Leaving) (Joined, error) {
	person, deviceID := signedIn.personAndDevice()
	made, err := newCredential(hub.random)
	if err != nil {
		return Joined{}, err
	}
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	joined, used, standing := hub.admittingLink(secret)
	if standing == LinkAdmitting && joined.isHostedBy(person) {
		standing = LinkOwnSession
	}
	if refused := standing.refusal(); refused != nil {
		return Joined{}, refused
	}
	holder := joined.members[used.usedBy]
	switch {
	case holder != nil && !leaving.ShouldMoveHere:
		return Joined{}, ErrPlaceElsewhere
	case holder == nil && name == "":
		return Joined{}, ErrNoName
	}
	others := hub.placesOf(person, leaving.HeldCredential, joined.id)
	if len(others) > 0 && !leaving.ShouldLeave {
		return Joined{}, refusalFor(others[0])
	}
	// Asked after the questions above, so that the move or the leaving they ask is the one question
	// that takes the seat (the owner, 2026-12-26).
	if hub.isSeatKeptElsewhere(person, deviceID, joined, holder) {
		return Joined{}, ErrSeatElsewhere
	}
	for _, other := range others {
		hub.leavePlace(ctx, other)
	}
	joined.touch(hub.clock.Now())
	var ended []EndedCast
	var followed []int64
	if holder != nil {
		ended, followed = hub.moveHere(joined, holder, made, person, deviceID, leaving.Following)
	} else {
		hub.lastID++
		holder = &member{
			id: hub.lastID, name: name, hostNote: used.hostNote, placeID: used.placeID,
			person: person, fromDevices: devicesOf(deviceID), devices: map[int64]*device{},
		}
		joined.admit(holder, used.joinOrder)
		holder.addCredential(made)
	}
	used.usedBy = holder.id
	moved := hub.castsGoAlong(deviceID) // the castee goes where its device goes, at the join (D771 §2)
	joined.sendRoster()
	hub.linksChanged()
	return Joined{
		SessionID: joined.id, MemberID: holder.id, MembershipCredential: made.credential, Locator: made.locator,
		CastsMoved: moved, CastsEnded: ended, CastsFollowed: followed,
	}, nil
}

// moveHere moves a place to the device that opened its link, as a signed-in guest's part moves to
// their device (partHere; D867 §5): every device it was on is told it moved away and cut off, its
// casts end, and it keeps its name and the control the host gave it (D867 §12, amending D752 §7 for
// a move). It is the opener's from now, whoever opened its link last: a signed-in opener's account's,
// and no account's where the opener is not signed in, person nil (D867 §13). A cast of the opener's
// account in following follows the place (D867 §7); none does for an opener not signed in. It returns
// the casts it ended and those that followed. The caller holds the mutex.
func (hub *Hub) moveHere(
	movedIn *session, moved *member, made madeCredential, person *Person, fromDevice int64, following []int64,
) ([]EndedCast, []int64) {
	to := partMove{toDeviceID: fromDevice, following: following}
	if person != nil {
		to.toUserID = person.UserID
	}
	ended, followed := hub.partHere(movedIn, moved, made, to)
	moved.fromDevices = devicesOf(fromDevice)
	moved.person = person
	return ended, followed
}

// cutOff tells every device the member is on that their place moved away, to the device named
// toDevice where it is known (D740 §4), and lets go of them: none of their credentials admits
// anything more. A part moved to another device: by its link (moveHere), or to another device of its
// person's (HostHere, GuestHere). Each device's own credential is kept as one the place was taken from,
// which may take it back (TakeBack, D870). A cast still in the hub (castID) followed the move, as the
// caller ended every other: its credentials and the devices that said hello by them stay, told
// nothing, as the cast is lent from the seat and not from the device it left (D871 §3).
func (each *member) cutOff(toDevice string) {
	casts := map[[sha256.Size]byte]bool{}
	for _, held := range each.credentials {
		switch {
		case held.castID != 0:
			casts[held.hash] = true
		case held.castOf == ([sha256.Size]byte{}):
			each.takenFrom = append(each.takenFrom, held.hash)
		}
	}
	for id, attached := range each.devices {
		if !casts[attached.credentialHash] {
			attached.send(Outbound{Type: MessageEnded, Reason: "movedAway", Device: toDevice})
			delete(each.devices, id)
		}
	}
	each.takenFrom = each.takenFrom[max(0, len(each.takenFrom)-credentialsKeptPerMember):]
	each.credentials = slices.DeleteFunc(each.credentials, func(held credential) bool { return !casts[held.hash] })
}

// endLinksOf ends every link of a member's place as they leave the session: revoking a place ends
// every link to it (D318 §3).
func (current *session) endLinksOf(gone *member) {
	for id, each := range current.links {
		if each.placeID == gone.placeID {
			current.endLink(id)
		}
	}
}

// endLink takes a link out of the session, withdrawn or its place gone, and keeps its secret's hash:
// the session still knows it as one of its own, which admits no one, until the session itself ends
// and forgets it (D780 §1).
func (current *session) endLink(id int64) {
	ended, found := current.links[id]
	if !found {
		return
	}
	if current.endedLinks == nil {
		current.endedLinks = map[[sha256.Size]byte]struct{}{}
	}
	current.endedLinks[ended.secretHash] = struct{}{}
	delete(current.links, id)
}

// LinkStanding is what a link's secret is to the core now, as the API answers it (D780 §1): a link
// that admits its holder, one whose place someone has already, which admits its holder once they say
// to move the place here (D867 §5), one the core holds that admits no one, or a secret no link has,
// which alone is a wrong secret. Its holder is told no more than whether it admits, and whether its
// place moves; which of the others it is decides only whether its address waits.
type LinkStanding int

const (
	// LinkUnknown is a secret no link of a live session has: a wrong secret, or a link whose session
	// ended, which is forgotten with it.
	LinkUnknown LinkStanding = iota
	// LinkAdmitting is a link that would admit its holder now, to a new place.
	LinkAdmitting
	// LinkSpent is a link of a live session's that admits no one: withdrawn, or giving a place whose
	// guest has gone.
	LinkSpent
	// LinkMovesPlace is a link whose place someone joined by it has, on another device: it admits its
	// holder once they say to move the place here (D867 §5).
	LinkMovesPlace
	// LinkOwnSession is a link of a live session's opened by its host, signed in: it admits no one,
	// and says the session is their own (D867 §12).
	LinkOwnSession
)

// refusal is the join's refusal for a link of this standing; nil for one that admits.
func (standing LinkStanding) refusal() error {
	switch standing {
	case LinkUnknown:
		return ErrNoSession
	case LinkSpent:
		return ErrLinkSpent
	case LinkOwnSession:
		return ErrOwnSession
	case LinkAdmitting, LinkMovesPlace:
		return nil
	}
	return nil
}

// StandingOfLink is what a link's secret is now, as Join takes it: asked before the join's form, so
// a link refused, as one withdrawn, says so at once rather than after its person filled the form in
// (the owner, 2026-10-30, VQ172(3)), and one whose place is on another device asks whether to move it
// here instead of asking a name (D867 §5). Asked for its own session's host, signed in as person (nil
// for nobody), it is LinkOwnSession, said before any form (D867 §12). It says nothing of the session.
func (hub *Hub) StandingOfLink(secret string, person *Person) LinkStanding {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	joined, used, standing := hub.admittingLink(secret)
	if standing == LinkAdmitting && joined.isHostedBy(person) {
		return LinkOwnSession
	}
	if standing == LinkAdmitting && joined.members[used.usedBy] != nil {
		return LinkMovesPlace
	}
	return standing
}

// admittingLink is the session and link a link's secret names, while the link would admit someone,
// and the secret's standing; nils for any other.
func (hub *Hub) admittingLink(secret string) (*session, *link, LinkStanding) {
	hash := secretHashOf(secret)
	joined, used := hub.sessionByLink(hash)
	if used == nil {
		for _, each := range hub.sessions {
			if _, ended := each.endedLinks[hash]; ended {
				return nil, nil, LinkSpent
			}
		}
		return nil, nil, LinkUnknown
	}
	if used.usedBy != 0 && joined.members[used.usedBy] == nil {
		return nil, nil, LinkSpent
	}
	return joined, used, LinkAdmitting
}

// isHostedBy is whether person, signed in, hosts the session; nil, nobody, hosts none.
func (current *session) isHostedBy(person *Person) bool {
	return person != nil && current.hostUserID == person.UserID
}

// secretHashOf is the hash a link keeps of its secret, as typed or copied, in either case and its
// confusables folded (safe32code.ReadSecret).
func secretHashOf(secret string) [sha256.Size]byte {
	if canonical, err := safe32code.ReadSecret(secret); err == nil {
		secret = canonical
	}
	return sha256.Sum256([]byte(secret))
}

// sessionByLink is the session and link of a live session's whose secret hashes to hash, or nils.
func (hub *Hub) sessionByLink(hash [sha256.Size]byte) (*session, *link) {
	for _, each := range hub.sessions {
		for _, candidate := range each.links {
			if subtle.ConstantTimeCompare(candidate.secretHash[:], hash[:]) == 1 {
				return each, candidate
			}
		}
	}
	return nil, nil
}
