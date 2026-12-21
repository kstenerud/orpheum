// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"fmt"
	"time"

	discoverylink "github.com/kstenerud/orpheum/discovery/link"
	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/discovery/safe32code"
)

// link is one person's way in (D246 §3): single use, with the host's note of who it is for. Several
// links may give one place: a guest given a new link keeps their place until it is used, and the
// first used of a place's links ends the others (D318; the owner, 2026-10-19).
type link struct {
	id int64
	// placeID is the place it gives: its own id for a new person's, or forMember's.
	placeID int64
	// forMember is the member whose place it gives, moved to whoever joins by it, or 0 for a new
	// person's place.
	forMember  int64
	secretHash [sha256.Size]byte
	// root is the link's root key, whose locate hash a discovery finds the core by while the link is
	// unused, and under which an offer through it and a page's ask for the core's key are proven
	// (D776 §12).
	root proof.LinkRoot
	// made is the link itself, kept for the host to pass on again: a page reloaded before it was
	// shared lost it, and a guest comes back by it on the browser that joined (D267 §1, §5).
	made     discoverylink.Link
	hostNote string
	// joinOrder is the place in the session's join order of whoever joins by it: taken as a link for a
	// new person is made, so their chip has the colour they keep on joining; their own for a link to a
	// guest's place (D742 §2).
	joinOrder int
	// usedBy is the member who joined by it, or 0 while it waits.
	usedBy int64
	// madeAt is when it was made, which the host's list says of it while it waits (D740).
	madeAt time.Time
	// expiresAt is when it stops admitting anyone, unused: its lifetime after it was made (D346).
	expiresAt time.Time
}

// AddLink makes a link at origin, the client's (D776 §1), for one person to join by, once, with the
// host's note of who it is for, which only the host sees (D246 §3). It gives no right to playback:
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
	made.joinOrder, made.madeAt, made.expiresAt = hosted.nextJoinOrder(), now, now.Add(hub.lifetimes.Link)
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
		LinkID: each.id, Secret: each.made.Secret, Link: each.made.String(), ExpiresAt: each.expiresAt,
		JoinOrder: each.joinOrder,
	}
}

// AnotherLinkFor makes a new link for a guest's place, with their note and rights: they keep their
// place, on every device they came in on, until it is used, and whoever joins by it then takes the
// place over, those devices cut off (D311 §5, D312 §3; the owner, 2026-10-19). Only the host makes
// one, never for themselves. The link is made at origin, the client's (D776 §1).
func (hub *Hub) AnotherLinkFor(
	ctx context.Context, sessionID, hostUserID, memberID int64, origin string,
) (LinkMade, error) {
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
	guest, found := hosted.members[memberID]
	if !found || guest.isHost {
		return LinkMade{}, ErrNoMember
	}
	hub.lastID++
	now := hub.clock.Now()
	made.id, made.placeID, made.forMember, made.hostNote = hub.lastID, guest.placeID, guest.id, guest.hostNote
	made.joinOrder, made.madeAt, made.expiresAt = guest.joinOrder, now, now.Add(hub.lifetimes.Link)
	hosted.links[hub.lastID] = made
	hosted.touch(now)
	hub.linksChanged()
	return made.madeView(), nil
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
	delete(hosted.links, linkID)
	hosted.touch(hub.clock.Now())
	return nil
}

// Join admits the person a link was made for, once, as a member named name, the name the others
// see (D246 §3); signed in, as person, whose devices have the membership back without the link
// (D267 §2). Not signed in, person is nil. A person is in one session at most (D372 §8): one in
// another, signed in or by the membership their browser keeps, leaving.HeldCredential, is refused
// with InAnotherSessionError until they say to leave it, leaving.ShouldLeave, and then leaves it.
func (hub *Hub) Join(ctx context.Context, secret, name string, person *Person, leaving Leaving) (Joined, error) {
	made, err := newCredential(hub.random)
	if err != nil {
		return Joined{}, err
	}
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	now := hub.clock.Now()
	joined, used := hub.admittingLink(secret, now)
	if used == nil {
		return Joined{}, ErrNoSession
	}
	if others := hub.placesOf(person, leaving.HeldCredential, joined.id); len(others) > 0 {
		if !leaving.ShouldLeave {
			return Joined{}, refusalFor(others[0])
		}
		for _, other := range others {
			hub.leavePlace(other)
		}
	}
	joined.touch(now)
	var taking *member
	if used.forMember != 0 {
		// A new link for a guest's place: whoever joins by it takes the place over, and the devices
		// the guest came in on are cut off; one ejected or gone since admits no one.
		taking = joined.members[used.forMember]
		if taking == nil {
			return Joined{}, ErrNoSession
		}
		taking.moveTo(name, person)
		joined.leaderStillHere(now, false, goneRemoved)
	} else {
		hub.lastID++
		taking = &member{
			id: hub.lastID, name: name, hostNote: used.hostNote, placeID: used.placeID,
			person: person, devices: map[int64]*device{},
		}
		joined.admit(taking, used.joinOrder)
	}
	used.usedBy = taking.id
	// The first of a place's links used ends the others (D318 §2).
	for id, other := range joined.links {
		if other != used && other.placeID == used.placeID {
			delete(joined.links, id)
		}
	}
	taking.addCredential(made)
	var moved []int64
	if person != nil { // the castee goes where its member goes, at the join (D555 §7)
		moved = hub.castsIntoPart(person.UserID)
	}
	joined.sendRoster()
	hub.linksChanged()
	return Joined{
		SessionID: joined.id, MemberID: taking.id, MembershipCredential: made.credential, Locator: made.locator,
		CastsMoved: moved,
	}, nil
}

// moveTo hands the member's place to whoever joined by a new link for it, as name: every device
// they came in on is told and cut off (cutOff), and the control the host gave the place is taken
// back, as at every join (R24, D752 §7).
func (each *member) moveTo(name string, person *Person) {
	each.cutOff("")
	each.name, each.person, each.deviceName, each.rights = name, person, "", Rights{}
}

// cutOff tells every device the member is on that their place moved away, to the device named
// toDevice where it is known (D740 §4), and lets go of them: none of their credentials admits
// anything more. A guest's place taken by a new link (moveTo), or a part moved to another device of
// its person's (HostHere, GuestHere).
func (each *member) cutOff(toDevice string) {
	for id, attached := range each.devices {
		attached.send(Outbound{Type: MessageEnded, Reason: "movedAway", Device: toDevice})
		delete(each.devices, id)
	}
	each.credentials = nil
}

// endLinksOf ends every link of a member's place, theirs and any new one made for it, as they leave
// the session: revoking a place ends every link to it (D318 §3).
func (current *session) endLinksOf(gone *member) {
	for id, each := range current.links {
		if each.placeID == gone.placeID || each.forMember == gone.id {
			delete(current.links, id)
		}
	}
}

// LinkAdmits is whether a link's secret would admit its holder now, as Join takes it: asked before
// the join's form, so a link refused, as one used already in another browser, says so at once rather
// than after its person filled the form in (the owner, 2026-10-30, VQ172(3)). It says nothing of the
// session, and nothing Join's refusal would not.
func (hub *Hub) LinkAdmits(secret string) bool {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	_, admitting := hub.admittingLink(secret, hub.clock.Now())
	return admitting != nil
}

// admittingLink is the session and link a link's secret names, while the link would admit someone
// at now; nils for one used, withdrawn, past its lifetime (D346), its session over, or giving a place
// whose guest has gone.
func (hub *Hub) admittingLink(secret string, now time.Time) (*session, *link) {
	joined, used := hub.sessionByLink(secret)
	if used == nil || !used.waits(now) {
		return nil, nil
	}
	if used.forMember != 0 && joined.members[used.forMember] == nil {
		return nil, nil
	}
	return joined, used
}

// sessionByLink is the session and link a link's secret names, as typed or copied, in either case
// and its confusables folded (safe32code.ReadSecret), or nils.
func (hub *Hub) sessionByLink(secret string) (*session, *link) {
	if canonical, err := safe32code.ReadSecret(secret); err == nil {
		secret = canonical
	}
	hash := sha256.Sum256([]byte(secret))
	for _, each := range hub.sessions {
		for _, candidate := range each.links {
			if subtle.ConstantTimeCompare(candidate.secretHash[:], hash[:]) == 1 {
				return each, candidate
			}
		}
	}
	return nil, nil
}
