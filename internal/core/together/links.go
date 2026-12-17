// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"fmt"
	"time"

	discoverylink "github.com/kstenerud/orpheum/discovery/link"
	"github.com/kstenerud/orpheum/internal/platform/randbytes"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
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
	// locateHash is what a discovery finds the core by while the link is unused (link.LocateHash).
	locateHash string
	// secret is the link itself, kept for the host to pass on again: a page reloaded before it was
	// shared lost it, and a guest comes back by it on the browser that joined (D267 §1, §5).
	secret   string
	hostNote string
	// rights are what the person who joins by it may do to playback (D271 §4).
	rights Rights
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

// Offer is what an invite gives the person it is for: the rights their link gives, and which of
// them the invite offered the host to give or withhold. Only the rights it offered are kept for the
// host's next link; one it could not offer leaves the kept one as it was (D740 §3).
type Offer struct {
	Rights Rights
	// Offered marks each right the invite offered.
	Offered Rights
}

// OfferingEveryRight is an invite that offered every right, giving rights: each invite, today.
func OfferingEveryRight(rights Rights) Offer { return Offer{Rights: rights, Offered: everyRight()} }

// KeepsRightsBy has each link the host makes start with the rights kept reads, and keep keep, for
// their account, the rights it gave (D740 §3).
func (hub *Hub) KeepsRightsBy(kept KeptRights, keep KeepRights) {
	hub.keptRights, hub.keepRights = kept, keep
}

// AddLink makes a link for one person to join by, once, with the host's note of who it is for,
// which only the host sees (D246 §3), and the rights offer gives them to playback (D271 §4), which
// are kept for the host's next link (D740 §3). A link made whose rights could not be kept stands.
func (hub *Hub) AddLink(
	ctx context.Context, sessionID, hostUserID int64, hostNote string, offer Offer,
) (LinkMade, error) {
	made, err := hub.addLink(ctx, sessionID, hostUserID, hostNote, offer.Rights)
	if err != nil {
		return LinkMade{}, err
	}
	// Kept once the lock is let go: the hub waits on no database while it holds it.
	if err := hub.keepRights(ctx, hostUserID, offer); err != nil {
		hub.logger.WarnContext(ctx, "watch together: could not keep the rights a link gave for the host's next",
			slogx.EventKey, "togetherRightsNotKept", "sessionId", sessionID, "linkId", made.LinkID, "err", err)
	}
	return made, nil
}

// addLink makes AddLink's link, giving rights.
func (hub *Hub) addLink(
	ctx context.Context, sessionID, hostUserID int64, hostNote string, rights Rights,
) (LinkMade, error) {
	if hostNote == "" {
		return LinkMade{}, ErrNoNote
	}
	secret, err := randbytes.Base64URLSecret(hub.random, secretBytes)
	if err != nil {
		return LinkMade{}, fmt.Errorf("make a link: %w", err)
	}
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	hosted, err := hub.hostedSession(sessionID, hostUserID)
	if err != nil {
		return LinkMade{}, err
	}
	hub.lastID++
	now := hub.clock.Now()
	hosted.links[hub.lastID] = &link{
		id: hub.lastID, placeID: hub.lastID, secretHash: sha256.Sum256([]byte(secret)),
		locateHash: discoverylink.LocateHash(secret), secret: secret, hostNote: hostNote, rights: rights,
		joinOrder: hosted.nextJoinOrder(), madeAt: now, expiresAt: now.Add(hub.lifetimes.Link),
	}
	hosted.touch(now)
	hub.linksChanged()
	return LinkMade{LinkID: hub.lastID, Secret: secret, ExpiresAt: hosted.links[hub.lastID].expiresAt}, nil
}

// AnotherLinkFor makes a new link for a guest's place, with their note and rights: they keep their
// place, on every device they came in on, until it is used, and whoever joins by it then takes the
// place over, those devices cut off (D311 §5, D312 §3; the owner, 2026-10-19). Only the host makes
// one, never for themselves.
func (hub *Hub) AnotherLinkFor(ctx context.Context, sessionID, hostUserID, memberID int64) (LinkMade, error) {
	secret, err := randbytes.Base64URLSecret(hub.random, secretBytes)
	if err != nil {
		return LinkMade{}, fmt.Errorf("make a link: %w", err)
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
	hosted.links[hub.lastID] = &link{
		id: hub.lastID, placeID: guest.placeID, forMember: guest.id, secretHash: sha256.Sum256([]byte(secret)),
		locateHash: discoverylink.LocateHash(secret), secret: secret, hostNote: guest.hostNote, rights: guest.rights,
		joinOrder: guest.joinOrder, madeAt: now, expiresAt: now.Add(hub.lifetimes.Link),
	}
	hosted.touch(now)
	hub.linksChanged()
	return LinkMade{LinkID: hub.lastID, Secret: secret, ExpiresAt: hosted.links[hub.lastID].expiresAt}, nil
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
			id: hub.lastID, name: name, hostNote: used.hostNote, placeID: used.placeID, rights: used.rights,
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
// they came in on is told and cut off (cutOff).
func (each *member) moveTo(name string, person *Person) {
	each.cutOff()
	each.name, each.person, each.deviceName = name, person, ""
}

// cutOff tells every device the member is on that their place moved away, and lets go of them: none
// of their credentials admits anything more. A guest's place taken by a new link (moveTo), or the
// host's session moved to another device of theirs (HostHere).
func (each *member) cutOff() {
	each.cutOffDevices(func(*device) bool { return true })
	each.credentials = nil
}

// cutOffDevices tells each of the member's devices isCut picks that its place moved away, and lets
// go of it.
func (each *member) cutOffDevices(isCut func(*device) bool) {
	for id, attached := range each.devices {
		if isCut(attached) {
			attached.send(Outbound{Type: MessageEnded, Reason: "movedAway"})
			delete(each.devices, id)
		}
	}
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

// sessionByLink is the session and link a link's secret names, or nils.
func (hub *Hub) sessionByLink(secret string) (*session, *link) {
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
