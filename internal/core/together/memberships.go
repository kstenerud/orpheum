// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"fmt"
	"io"
	"slices"

	discoverylink "github.com/kstenerud/orpheum/discovery/link"
	"github.com/kstenerud/orpheum/internal/platform/randbytes"
)

// credentialsKeptPerMember is how many devices' credentials a member keeps: each device that has the
// membership back adds one, and a page reloaded again and again would otherwise add without end. A
// device whose credential went asks for the membership again (Mine).
const credentialsKeptPerMember = 16

// credential is one device's hold on a membership: its credential's hash, and the hash of the
// locator a discovery finds the core by for that device (the protocol's §3.1), which ends with it. The
// host's has none: their device finds the core by their own session's locator.
type credential struct {
	hash        [sha256.Size]byte
	locatorHash string
	// castOf is, for a cast's credential (a Google Cast device's part, an AirPlay grant's hold), the
	// hash of the credential of the device that cast (D520 §1): the one cast that device has, which
	// its next replaces and which ends as that credential goes. Zero for a device's own.
	castOf [sha256.Size]byte
	// castID is, for a credential of a cast in the hub (casting), the cast's id, whose end takes it
	// back; 0 for any other. Kept apart from the member's own: castCredentialsKept of each cast.
	castID int64
	// deviceID is, for a credential of a cast in the hub, the device it was handed to: the cast's
	// sender or its receiver, so the device a seat leaves stops controlling the cast the seat lent
	// (D871 §10). 0 for any other, and for one handed to no device known.
	deviceID int64
	// isFromOpening is whether it is one a device's own session opened to others gave (Start's, Host here's;
	// own_open.go), which closing it takes back; the device's own stay (D841 §1).
	isFromOpening bool
}

// madeCredential is a new credential and its locator, before the member keeps their hashes; the
// host's has no locator. Its isFromOpening is credential.isFromOpening. One a device holds already,
// bound to the seat again (TakeBack), has no locator but the hash of the one that device keeps.
type madeCredential struct {
	credential, locator string
	locatorHash         string
	isFromOpening       bool
}

// newCredential makes a membership credential and its device's locator.
func newCredential(random io.Reader) (madeCredential, error) {
	credential, err := randbytes.Base64URLSecret(random, secretBytes)
	if err != nil {
		return madeCredential{}, fmt.Errorf("make a membership credential: %w", err)
	}
	locator, err := randbytes.Base64URLSecret(random, secretBytes)
	if err != nil {
		return madeCredential{}, fmt.Errorf("make a membership's locator: %w", err)
	}
	return madeCredential{credential: credential, locator: locator}, nil
}

// addCredential admits made's devices too, keeping the newest credentialsKeptPerMember: a cast whose
// sending device's credential is no longer kept ends with it (D520 §1), its receiver told its place
// moved away and let go.
func (each *member) addCredential(made madeCredential) {
	each.addCastCredential(made, [sha256.Size]byte{}, 0)
}

// addCastCredential is addCredential for a cast's credential, the device whose credential's hash is
// castOf casting, castID the hub's cast it is the castee's of (0 for an AirPlay grant's hold, no
// castee's); zero and 0 for a device's own.
func (each *member) addCastCredential(made madeCredential, castOf [sha256.Size]byte, castID int64) bool {
	kept := made.kept()
	kept.castOf, kept.castID = castOf, castID
	return each.keepCredential(kept)
}

// kept is the credential a member keeps of made: its hashes.
func (made madeCredential) kept() credential {
	kept := credential{
		hash: sha256.Sum256([]byte(made.credential)), locatorHash: made.locatorHash, isFromOpening: made.isFromOpening,
	}
	if made.locator != "" {
		kept.locatorHash = discoverylink.LocatorHash(made.locator)
	}
	return kept
}

// boundAgain is the credential a device returning to the member's seat holds it by: held, where a
// move took the seat from it (takenFrom), no longer one the seat was taken from, and keeping that
// credential's locator; else made, the device's first (D871 §2, §3). The caller holds the mutex.
func (each *member) boundAgain(held string, made madeCredential) madeCredential {
	if held == "" {
		return made
	}
	hash := sha256.Sum256([]byte(held))
	at := slices.IndexFunc(each.takenFrom, func(taken credential) bool { return taken.hash == hash })
	if at < 0 {
		return made
	}
	locatorHash := each.takenFrom[at].locatorHash
	each.takenFrom = slices.Delete(each.takenFrom, at, at+1)
	return madeCredential{credential: held, locatorHash: locatorHash, isFromOpening: made.isFromOpening}
}

// keepCredential admits kept's devices too, as addCastCredential does.
func (each *member) keepCredential(kept credential) bool {
	each.credentials = append(each.credentials, kept)
	if !each.dropOldest(credentialsKeptPerMember, func(held credential) bool { return held.castID == 0 }) {
		return false
	}
	senders := map[[sha256.Size]byte]bool{}
	for _, still := range each.credentials {
		senders[still.hash] = true
	}
	return each.endCastsWhere(func(cast credential) bool { return !senders[cast.castOf] })
}

// addCastPart admits deviceID, a device of the cast castID, by credential made, keeping that cast's
// newest castCredentialsKept apart from the member's own (D555 §2).
func (each *member) addCastPart(made string, castID, deviceID int64) {
	each.credentials = append(each.credentials,
		credential{hash: sha256.Sum256([]byte(made)), castID: castID, deviceID: deviceID})
	each.dropOldest(castCredentialsKept, func(held credential) bool { return held.castID == castID })
}

// dropOldest drops the oldest of the member's credentials isCounted counts past keep of them:
// whether any went.
func (each *member) dropOldest(keep int, isCounted func(held credential) bool) bool {
	extra := -keep
	for _, held := range each.credentials {
		if isCounted(held) {
			extra++
		}
	}
	if extra <= 0 {
		return false
	}
	each.credentials = slices.DeleteFunc(each.credentials, func(held credential) bool {
		if extra > 0 && isCounted(held) {
			extra--
			return true
		}
		return false
	})
	return true
}

// endCastsWhere lets go of each cast's credential isEnded says ends: it admits nothing more, and each
// device that said hello with it is told its place moved away and let go, as cutOff tells a device
// whose place a new link took. Whether any device was let go.
func (each *member) endCastsWhere(isEnded func(cast credential) bool) bool {
	isCutOff := false
	each.credentials = slices.DeleteFunc(each.credentials, func(kept credential) bool {
		if kept.castOf == ([sha256.Size]byte{}) || !isEnded(kept) {
			return false
		}
		for id, attached := range each.devices {
			if attached.credentialHash == kept.hash {
				attached.send(Outbound{Type: MessageEnded, Reason: "movedAway"})
				delete(each.devices, id)
				isCutOff = true
			}
		}
		return true
	})
	return isCutOff
}

// admits is whether a credential whose hash is hash is one of the member's.
func (each *member) admits(hash [sha256.Size]byte) bool {
	isAdmitted := false
	for _, kept := range each.credentials {
		isAdmitted = subtle.ConstantTimeCompare(kept.hash[:], hash[:]) == 1 || isAdmitted
	}
	return isAdmitted
}

// Membership is a session a signed-in person is in, and, for one they joined whose part is on no
// device yet, a credential for this device of theirs.
type Membership struct {
	SessionID int64
	MemberID  int64
	IsHost    bool
	// MembershipCredential is this device's credential for a session the person joined while their
	// part in it is on no device; empty while it is on one, and for the one they host: each stays on
	// its device and moves only by HostHere or GuestHere (D442 §1; D555, the owner's point 3).
	MembershipCredential string
	// Locator is what this device finds the core by through a discovery (Joined.Locator), with the
	// credential alone.
	Locator string
	// Devices are the person's signed-in devices their part in the session is on now, by the
	// sign-in's device (SignedIn.DeviceID).
	Devices []int64
}

// Mine is every session userID is in, as its host or as a member who joined signed in. Each lives on
// one device of theirs, with its castee where it casts (D442 §1; D555, the owner's point 3): it is
// listed with the devices it is on and no credential, so another device of theirs says where it is
// and offers to take it over there (HostHere, GuestHere), and loading a page on a second device takes
// nothing from the first. A joined session whose part holds no credential of the member's own, on no
// device, has one made for the device that asks, deviceID, which takes it from none (D267 §2) and is
// its seat from now: the device the guest takes part from (member.fromDevices, D867 §14).
func (hub *Hub) Mine(ctx context.Context, userID, deviceID int64) ([]Membership, error) {
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	mine := []Membership{}
	isMade := false
	for _, each := range hub.sessions {
		if !each.isParty() {
			continue // a cast is had back through its receiver and remote, never as a session (cast.go)
		}
		for _, candidate := range each.members {
			if candidate.person == nil || candidate.person.UserID != userID {
				continue
			}
			listed := Membership{
				SessionID: each.id, MemberID: candidate.id, IsHost: candidate.isHost,
				Devices: candidate.signedInDevices(),
			}
			if !candidate.isHost && !candidate.holdsOwnCredential() {
				made, err := newCredential(hub.random)
				if err != nil {
					return nil, err
				}
				candidate.addCredential(made)
				candidate.fromDevices = devicesOf(deviceID)
				isMade = true
				listed.MembershipCredential, listed.Locator = made.credential, made.locator
			}
			mine = append(mine, listed)
		}
	}
	if isMade {
		hub.linksChanged()
	}
	return mine, nil
}

// holdsOwnCredential is whether the member holds a credential of a device of their own, none of a
// cast's: whether their part is on a device.
func (each *member) holdsOwnCredential() bool {
	return slices.ContainsFunc(each.credentials, func(held credential) bool {
		return held.castID == 0 && held.castOf == ([sha256.Size]byte{})
	})
}

// signedInDevices are the person's signed-in devices the member is on, each once, sorted.
func (each *member) signedInDevices() []int64 {
	devices := []int64{}
	for _, attached := range each.devices {
		if attached.signedInDevice != 0 && !slices.Contains(devices, attached.signedInDevice) {
			devices = append(devices, attached.signedInDevice)
		}
	}
	slices.Sort(devices)
	return devices
}

// HostHere moves the session ask.UserID hosts to the device that asks, which becomes the host's one
// device: a new credential for it, or the one it held where the session moved away from it
// (ask.HeldCredential, D871 §2), every other device of the host's told the session moved away and
// cut off, none of their credentials admitting anything more, so the host plays in one place (D267
// §3, D442 §2). A lead of theirs passes on as a gone device's does. A cast of theirs the caller names
// in ask.Following, to an Orpheum receiver or a Google Cast device's guest receiver, which plays from
// the core with no sender (D871 §6), follows the session to the device (D867 §7); every other ends,
// movedAway, on the one end path, its castee told and its credentials taken back, and the device
// plays the film itself (D873 §2). The asking device's name names
// the host's device in the roster from now, and is told to the old devices as they are cut off, so
// each says where the session is hosted now, and to every guest, who stays, as where the host moved
// (D740 §4). A device's own session opened to others becomes the asking device's own (hostOwnHere,
// D867 §7). It returns the credential and the casts it ended, moved and followed.
func (hub *Hub) HostHere(ctx context.Context, ask HereAsk) (HostedHere, error) {
	made, err := newCredential(hub.random)
	if err != nil {
		return HostedHere{}, err
	}
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	hosted, err := hub.takenOverSession(ask.SessionID, ask.UserID)
	if err != nil {
		return HostedHere{}, err
	}
	host := hosted.hostMember()
	if host == nil {
		return HostedHere{}, ErrNoSession
	}
	if ask, err = hub.prepareMove(hosted, host, ask); err != nil {
		return HostedHere{}, err
	}
	if hub.filmTakenBackBy(ask) == hosted {
		return hub.filmBack(hosted, madeCredential{credential: made.credential}, ask), nil
	}
	if into := hub.hostingOn(hosted, ask); into != nil {
		return hub.filmIntoHosting(hosted, host, into, madeCredential{credential: made.credential}, ask), nil
	}
	// no locator; one into an own session opened is taken back as it closes (own_close.go)
	given := host.boundAgain(ask.HeldCredential, madeCredential{credential: made.credential, isFromOpening: true})
	position, isPaused := hosted.positionAt(hub.clock.Now()), !hosted.isPlayingOn()
	if hosted.ownDevice != 0 {
		done := hub.hostOwnHere(hosted, host, given, ask)
		done.Position, done.IsPaused = position, isPaused
		return done, nil
	}
	moved := hub.partHere(hosted, host, given, ask.move())
	return HostedHere{
		SessionID: hosted.id, Credential: given.credential, Ended: moved.ended,
		CastsMoved:    hub.castsGoAlongHosting(host, ask.DeviceID),
		CastsFollowed: moved.followed, CastAgain: moved.castAgain, Position: position, IsPaused: isPaused,
	}, nil
}

// GuestHere moves the part ask.UserID, signed in, has as a guest in the session to the device that
// asks, as HostHere moves a host's (D555, the owner's point 3: everyone takes part from one place): a
// new credential and locator for it, or the credential it held where its place moved away from it
// and no locator (ask.HeldCredential, D871 §2), every other device of theirs told their place moved
// away and cut off, a cast of theirs following or ended as HostHere's does (D867 §7), and the asking device the
// one they take part from now, its own session suspended (D842 §2). It returns the casts it ended
// too. ErrNoMember for one not their guest.
func (hub *Hub) GuestHere(ctx context.Context, ask HereAsk) (Joined, []EndedCast, error) {
	made, err := newCredential(hub.random)
	if err != nil {
		return Joined{}, nil, err
	}
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	joined, found := hub.sessions[ask.SessionID]
	if !found || !joined.isParty() {
		return Joined{}, nil, ErrNoSession
	}
	for _, guest := range joined.members {
		if guest.isHost || guest.person == nil || guest.person.UserID != ask.UserID {
			continue
		}
		if ask, err = hub.prepareMove(joined, guest, ask); err != nil {
			return Joined{}, nil, err
		}
		given := guest.boundAgain(ask.HeldCredential, made)
		moved := hub.partHere(joined, guest, given, partMove{
			toDeviceID: ask.DeviceID, toUserID: ask.UserID, following: ask.Following,
		})
		guest.fromDevices = devicesOf(ask.DeviceID)
		hub.linksChanged()
		return Joined{
			SessionID: joined.id, MemberID: guest.id, MembershipCredential: given.credential, Locator: given.locator,
			CastsMoved: hub.castsGoAlong(ask.DeviceID), CastsFollowed: moved.followed, CastAgain: moved.castAgain,
		}, moved.ended, nil
	}
	return Joined{}, nil, ErrNoMember
}

// partHere moves each cast that is the member's part in the session and follows the move (dest.follows)
// to the asking device, which sends it from now: the cast is lent from the seat, not from a device, so
// its credentials and its devices stay as they are and its castee is told nothing (D871 §3, §5); ends
// each other, movedAway; then makes made the one credential of theirs, every other device cut off and told it
// moved to dest.toDevice, which names the member's device from now (none: the next hello names it), and
// tells the session: the part runs on the asking device alone. A host's move is told to the guests
// before the roster that shows the host on no device, so a guest's page hears a move and not a
// leaving (D740 §4). It returns the casts it ended and those that followed, and the cast a device it
// cut off said its browser made, to offer again (D871 §8), where none followed. The caller holds the mutex.
func (hub *Hub) partHere(movedIn *session, moved *member, made madeCredential, dest partMove) movedPart {
	ended, followed := []EndedCast{}, []int64(nil)
	now := hub.clock.Now()
	toDevice := deviceNameOf(dest.toDevice)
	for _, each := range hub.casts {
		if each.sessionID != movedIn.id || each.memberID != moved.id {
			continue
		}
		if !dest.follows(each) {
			ended = append(ended, EndedCast{CastID: each.id, UserID: each.userID})
			hub.endCastMovedTo(each, toDevice)
			continue
		}
		moved.letGoOfCast(each.id, each.senderDevice, dest.toDeviceID, toDevice)
		each.senderDevice = dest.toDeviceID
		if each.held != "" { // a guest's page holds the membership the move makes now
			each.held = made.credential
		}
		followed = append(followed, each.id)
	}
	slices.Sort(followed)
	moved.deviceName = toDevice
	castAgain := castingOf(moved.devices)
	if len(followed) > 0 {
		castAgain = nil // a seat lends one cast at a time (D871 §4): the one its browser made followed (§6)
	}
	moved.cutOff(moved.deviceName, dest.intoSessionID)
	moved.addCredential(made)
	if moved.isHost {
		// The host's devices are all cut off: every device left is a guest's.
		movedIn.broadcast(Outbound{Type: MessageHostMoved, MemberID: moved.id, Device: moved.deviceName})
	}
	movedIn.touch(now)
	movedIn.leaderStillHere(now, moved.isHost, goneRemoved)
	movedIn.sendRoster()
	return movedPart{ended: ended, followed: followed, castAgain: castAgain}
}

// movedPart is what partHere did: the casts it ended and those that followed, and the cast a device
// it cut off said its browser made, which the device moved to is offered again (D871 §8).
type movedPart struct {
	ended     []EndedCast
	followed  []int64
	castAgain *Casting
}
