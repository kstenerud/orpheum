// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"fmt"
	"slices"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/randbytes"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// A cast plays in the session of the device it was sent from, its home (D841 §1): that device's own
// (own.go), the person who casts its host, one member on several devices (D338 §4), or the Watch
// Together part they are in. The device that receives is attached as their video viewer (RoleVideo)
// and leads; the device that cast is their control panel with voice (RolePanel), their remote, which
// plays nothing (D120). At home it has no links and no place among the person's Watch Together
// sessions until Start opens the session (own_open.go). It lasts while the person plays one video
// after another on the receiver (D364): its group goes back to nothing on between them (CastReady),
// and its end lets its devices go, the session living on.

// The reasons a cast ends, which each of its devices is told as it ends (MessageEnded).
const (
	// CastTakenBack is the receiver's person taking control back on it (D337 §4).
	CastTakenBack = "takenBack"
	// CastStopped is the remote's Stop casting.
	CastStopped = "stopped"
	// CastReceiverGone is the castee silent for CastSilentAfter, the hub's end alone (D555 §3): no
	// sender may end a cast so.
	CastReceiverGone = "receiverGone"
	// CastDeclined is the receiver's Not now, asked whether to play it (D358 §3).
	CastDeclined = "declined"
	// CastUnanswered is the receiver's question left unanswered for a minute (D358 §4).
	CastUnanswered = "unanswered"
	// CastSessionEnded is the end of the Watch Together session the receiver took its person's part
	// in, or its caster's leaving it, where the film was theirs only through the session (D389 §1,
	// D555 §7): the cast ends with it.
	CastSessionEnded = "sessionEnded"
	// CastMovedAway is its caster's place moved to another device: their seat in a Watch Together
	// session taken over there (HostHere, GuestHere; the owner, 2026-11-25), or a guest's device casting
	// anew, which replaces its last cast (D520 §1).
	CastMovedAway = "movedAway"
	// CastIdle is a cast to a guest receiver a device code made, ended after nothing played in it
	// for its idle end (D469 §3).
	CastIdle = "idle"
	// CastReceiverRefusedForVersion is the receiver's own end as the core refused its hello for the
	// protocol version it speaks (D675 §9): it cannot go on, and says so at once, after its last
	// report, rather than fall silent for CastSilentAfter (the owner, 2026-12-11). Its receiver's
	// alone: no sender may end a cast so.
	CastReceiverRefusedForVersion = "receiverRefusedForVersion"
	// CastReceiverTakenByAnother is the receiver's own end of the cast it takes as it takes another's
	// in its place (D804): its sender is told at once that another device took the receiver over,
	// rather than after its silence for CastSilentAfter. Its receiver's alone: no sender may end a
	// cast so.
	CastReceiverTakenByAnother = "receiverTakenByAnother"
	// CastReceiverCastOnward is the receiver's own end of the cast it took as it casts the film onward
	// to another device, its own cast there taken (D809 §1): the film comes back to its sender paused
	// at once, rather than played there again after the receiver's silence for CastSilentAfter, and
	// the sender has no part in the onward cast (D809 §2). Its receiver's alone: no sender may end a
	// cast so.
	CastReceiverCastOnward = "receiverCastOnward"
)

// CastMoved is no end of a cast but what its devices at home are told as the cast moves into its
// caster's part in the Watch Together session they are in (moveIntoPart, D555 §2, §7): the cast
// plays on there, and each device says hello again by a credential read anew for it (HandCast), its
// remote showing the cast live throughout. Distinct from every reason a cast ends (the walk on
// staging, 2026-11-25: a remote told nothing took the session's loss for the cast's end).
const CastMoved = "castMoved"

// CastSilentAfter is how long a cast's castee may say nothing before the hub ends its cast, its
// devices told receiverGone (D555 §3): it says where it is each 5 s while it plays, so four of those
// missed, a television switched off or its page closed, while a page loaded again says hello well
// within it. The owner's 20 s.
const CastSilentAfter = 20 * time.Second

// endedCastKept is how long a cast's end is kept for a device of it that says hello after it: a
// remote opened as the cast ends reads the cast, then says hello a moment later, and is told why it
// ended rather than only that it is gone (the browser tier, 2026-10-29). A justified constant: a
// slow phone's read and hello, many times over.
const endedCastKept = time.Minute

// endedCast is one credential of a cast that ended, why, and when; or of a cast that moved from home
// into a Watch Together part, CastMoved.
type endedCast struct {
	hash    [sha256.Size]byte
	reason  string
	endedAt time.Time
}

// CastEndedError is a hello whose credential was a cast's that ended within endedCastKept: why it
// ended, a cast's reason; or CastMoved, the cast moved from home into a part, to read the cast's
// credential anew. It is ErrNoSession too, to every caller that asks only that.
type CastEndedError struct {
	Reason string
}

func (ended *CastEndedError) Error() string {
	return "the cast ended (" + ended.Reason + "): " + ErrNoSession.Error()
}

// Unwrap is ErrNoSession: the session is gone.
func (ended *CastEndedError) Unwrap() error { return ErrNoSession }

// casting is one cast in the hub (D555 §2): a member's playing device, the castee, and its remote,
// the caster's page, in one session under the one membership: at home, its sender device's own
// session (D841 §1); in a Watch Together session, the caster's part in that session, no second
// session beside it. Its credentials are the member's, each marked with the
// cast's id (credential.castID), and its end takes them back.
type casting struct {
	id     int64
	userID int64
	// sessionID is the session the cast is in, and memberID its caster's membership there.
	sessionID, memberID int64
	// isInOwnSession is whether the cast's session is its sender device's own, not a part in another's (D841 §1).
	isInOwnSession bool
	// senderDevice is the person's device the cast was sent from (its SignedIn.DeviceID), whose own
	// session is the cast's home; 0 for a guest's by link.
	senderDevice int64
	// held is the membership the casting page holds as a guest, whose part the cast takes; "" for the
	// person's own. A secret: never logged.
	held string
	// receiverDevice is the person's device the cast was sent to (its SignedIn.DeviceID), whose every
	// word is its castee's, a ready page's that plays nothing too; 0 where not known.
	receiverDevice int64
	// heardAt is when its castee last said anything, its deadline CastSilentAfter on (EndSilentCasts);
	// zero until it first does or takes the cast (CastHeard), the wait for its OK bounded by the
	// live registry's (D358 §4).
	heardAt time.Time
	// sender is, for a guest's cast by link (GuestCastPart), the hash of the credential of the
	// guest's device that cast (D520 §1), its caster known by membership alone, userID 0; zero for a
	// signed-in person's.
	sender [sha256.Size]byte
	// openedAt is when the cast began: a guest's castee that says nothing for the unanswered wait
	// from then ends it (EndGuestCasts).
	openedAt time.Time
	// movedDevices are the devices that said hello by its credentials in the Watch Together part it
	// left for home (moveCastHome), handed it again on their live connections: its end tells
	// them, as a page not yet back on the cast's own session still listens on them.
	movedDevices []*device
	// movedFrom is the Watch Together session movedDevices said hello in, by which one of them gone
	// is found and forgotten (forgetMoved): no session holds them, and a gone device is sent nothing.
	movedFrom int64
	// state is what state its castee last said it is in (D555 §4), kept with its position for a
	// caster coming back; empty until it says, read as CastStarting.
	state CastState
	// handed is what the cast hands its castee to play, from where, and whether the castee took it
	// (cast_handed.go, D555 §2): the live registry keeps none of it.
	handed handed
}

// isGuests is whether the cast is a guest's by link, cast by their device sender.
func (of *casting) isGuests() bool {
	return of.sender != ([sha256.Size]byte{})
}

// castCredentialsKept is how many credentials a cast keeps, its castee's and its remote's, each page
// loaded again adding one: the newest, past every page a cast's two devices could have open.
const castCredentialsKept = 8

// CastOpened is a new cast: its id, a credential each for the device that cast and the one that
// receives, the Watch Together session it is the caster's part in, 0 at a home not opened, and the
// session it is in, which its credentials were made for (Receiver, the hand its receiver keeps
// while the cast stays in it, HandCast).
type CastOpened struct {
	CastID             int64
	SenderCredential   string
	ReceiverCredential string
	TogetherSessionID  int64
	// Receiver is ReceiverCredential and the session the cast is in, which it was made for.
	Receiver CastHand
}

// OpenCast starts a cast by host from their device senderDevice to their device receiverDevice (0
// where not known), the casting page holding the guest's membership held, or "" for the person's own
// part (D555 §2): in the Watch Together session they are in, the caster's part in it, the castee to
// attach as their playing device and the remote as their panel, no session opened beside it; else at
// home, in senderDevice's own session, opened if it has none (D841 §1). One with neither is
// ErrNoOwnDevice. The own session the sender's page cast from, as it was shown it, is fromSession, 0
// for none: one no longer senderDevice's own, taken over while the cast was starting, is ErrChanged, as
// the take over wins (D875 §17).
func (hub *Hub) OpenCast(
	ctx context.Context, host Person, held string, senderDevice, receiverDevice, fromSession int64,
) (CastOpened, error) {
	sender, err := randbytes.Base64URLSecret(hub.random, secretBytes)
	if err != nil {
		return CastOpened{}, fmt.Errorf("make a cast's credential: %w", err)
	}
	receiver, err := randbytes.Base64URLSecret(hub.random, secretBytes)
	if err != nil {
		return CastOpened{}, fmt.Errorf("make a cast's credential: %w", err)
	}
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	opened := &casting{
		userID: host.UserID, held: held, senderDevice: senderDevice, receiverDevice: receiverDevice,
		openedAt: hub.clock.Now(),
	}
	if fromSession != 0 && !hub.isOwnSessionOf(senderDevice, fromSession) {
		return CastOpened{}, ErrChanged
	}
	if !hub.castIntoPart(opened) {
		if senderDevice == 0 {
			return CastOpened{}, ErrNoOwnDevice
		}
		hub.castHome(opened, host)
	}
	hub.lastID++
	opened.id = hub.lastID
	hub.casts[opened.id] = opened
	where, caster := hub.castersPart(opened)
	caster.addCastPart(sender, opened.id, senderDevice)
	caster.addCastPart(receiver, opened.id, receiverDevice)
	in := castPlace{cast: opened, where: where, caster: caster}.session()
	return CastOpened{
		CastID: opened.id, SenderCredential: sender, ReceiverCredential: receiver,
		TogetherSessionID: in.partID(), Receiver: CastHand{Credential: receiver, CastSession: in},
	}, nil
}

// isOwnSessionOf is whether sessionID is deviceID's own session now. The caller holds the mutex.
func (hub *Hub) isOwnSessionOf(deviceID, sessionID int64) bool {
	held, found := hub.sessions[hub.own[deviceID]]
	return found && held.id == sessionID && held.ownDevice == deviceID
}

// castIntoPart puts the cast in its person's part in the Watch Together session it is to play in
// (partOfCast): whether there is one. The caller holds the mutex.
func (hub *Hub) castIntoPart(into *casting) bool {
	taken, found := hub.partOfCast(into)
	if !found {
		return false
	}
	into.sessionID, into.memberID = taken.in.id, taken.as.id
	// home is its sender device's own session; one Host here admitted it into is another's (D842 §1)
	into.isInOwnSession = taken.as.isHost && into.senderDevice != 0 && taken.in.ownDevice == into.senderDevice
	return true
}

// castHome puts the cast at home, in its sender device's own session, hosted by host, opened if the
// device has none (D841 §1). The caller holds the mutex.
func (hub *Hub) castHome(into *casting, host Person) *session {
	home := hub.ownSessionOf(host, into.senderDevice)
	into.sessionID, into.memberID, into.isInOwnSession = home.id, home.hostMember().id, true
	home.touch(hub.clock.Now())
	return home
}

// castersPart is the session the cast is in and its caster's membership there; nil for none, its
// session ended or its member gone. The caller holds the mutex.
func (hub *Hub) castersPart(cast *casting) (*session, *member) {
	where, found := hub.sessions[cast.sessionID]
	if !found {
		return nil, nil
	}
	caster, found := where.members[cast.memberID]
	if !found {
		return nil, nil
	}
	return where, caster
}

// CastPart is the Watch Together session the cast castID that userID cast is their part in, 0 at a
// home not opened to others, and whether they host it: its castee leads that session as their
// player if so, and follows it as any guest's player does if not (D555 §1, §2). CastIn says the
// session either way.
func (hub *Hub) CastPart(castID, userID int64) (sessionID int64, isHost bool) {
	in := hub.CastIn(castID, userID)
	if !in.IsPart {
		return 0, false
	}
	return in.SessionID, in.IsHost
}

// CastSession is the session a cast is in now, as the session itself says: its home, its sender
// device's own session, or the Watch Together session its person's part is in (D555 §2, §7). A
// cast's receiver tells a move by it; nothing outside the hub reads a cast's id for its session's.
type CastSession struct {
	// SessionID is the session's id; 0 for a cast the hub does not hold.
	SessionID int64
	// IsPart is whether it is a Watch Together session, the cast its person's part in it: another's,
	// or its home opened by Start (D841 §1); false at a home not opened.
	IsPart bool
	// IsHost is whether, a part, its person hosts that session, its castee then leading it as their
	// player, else following it (D555 §1).
	IsHost bool
}

// partID is the Watch Together session the cast is a part in, 0 for one not opened to others.
func (in CastSession) partID() int64 {
	if !in.IsPart {
		return 0
	}
	return in.SessionID
}

// CastIn is the session the cast castID that userID cast is in now; the zero CastSession for a cast
// the hub does not hold, or not theirs.
func (hub *Hub) CastIn(castID, userID int64) CastSession {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	place, err := hub.castOf(castID, userID)
	if err != nil {
		return CastSession{}
	}
	return place.session()
}

// moveIntoPart moves the cast, at home, into its person's part in the Watch Together session they are
// in, its devices at home let go, told so to say hello again by the credential handed them
// (letMovedGo, D555 §2): whether they are in one other than its home. It follows the session, handed
// the session's film from where the session stands, its own film left behind (§1, §7): a guest's
// player as any guest's does, and a host's moved to the film it took over, which it then leads as
// their player (D875 §7 item 7, amending D555 §7, under which it led with its own film). The caller
// holds the mutex.
func (hub *Hub) moveIntoPart(cast *casting) bool {
	home, homeCaster := hub.castersPart(cast)
	if home == nil || !hub.castIntoPart(cast) {
		return false
	}
	if cast.isInOwnSession { // its home is open, and the session they are in
		cast.sessionID, cast.memberID = home.id, homeCaster.id
		return false
	}
	now := hub.clock.Now()
	hub.letMovedGo(home, homeCaster, cast.id, now)
	into, caster := hub.castersPart(cast)
	cast.handed.follow(into, now)
	hub.logger.Info("watch together: a cast took its caster's part in the session they are in",
		slogx.EventKey, "togetherCastJoined",
		"castId", cast.id, sessionIDAttribute, into.id, "isHost", caster.isHost)
	return true
}

// letMovedGo lets the cast castID's devices at home go as the cast moved into a Watch Together part,
// the session living on: each is told CastMoved, and a device saying hello by one of the cast's
// credentials there within endedCastKept is told so too, so each reads the cast's credential anew
// rather than take the cast for ended (D555 §2). The caller holds the mutex.
func (hub *Hub) letMovedGo(home *session, caster *member, castID int64, now time.Time) {
	taken, _ := home.takeCastOut(now, caster, castID, &Outbound{Type: MessageEnded, Reason: CastMoved})
	hub.endedCasts = hub.endedCastsKeptAt(now)
	for _, held := range taken {
		hub.endedCasts = append(hub.endedCasts, endedCast{hash: held.hash, reason: CastMoved, endedAt: now})
	}
}

// EndCast ends the cast castID that userID cast: each of its devices is told why and let go, and its
// credentials admit nothing more; a device saying hello with one within endedCastKept is told why too
// (Attach's *CastEndedError). The session goes on, at home or Watch Together's, with the caster's
// other devices in it (D555 §2, D841 §1).
func (hub *Hub) EndCast(ctx context.Context, castID, userID int64, reason string) error {
	return hub.EndCastAt(ctx, castID, userID, reason, nil)
}

// CastPlace is where a castee says its film stood as it ended its cast itself: its position, and
// whether it stood paused there.
type CastPlace struct {
	PositionMs int64 `json:"positionMs"`
	IsPaused   bool  `json:"isPaused"`
}

// EndCastAt ends the cast castID that userID cast as EndCast does, its devices told where its castee
// said its film stood as it ended it (place; nil where it said not), so its remote takes the film
// back from the television's own place, not from where it guesses a castee lost to it got to (D675
// §9; the device walk of 2026-12-11).
func (hub *Hub) EndCastAt(ctx context.Context, castID, userID int64, reason string, place *CastPlace) error {
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	ended, found := hub.casts[castID]
	if !found || ended.userID != userID || ended.isGuests() {
		return ErrNoSession
	}
	hub.endCastAt(ended, reason, place)
	return nil
}

// endCast ends the cast ended for reason (EndCast), the one end a cast has (D555 §2): castEnded is
// told it as the lock is let go (unlockTelling). The caller holds the mutex.
func (hub *Hub) endCast(ended *casting, reason string) {
	hub.endCastAt(ended, reason, nil)
}

// endCastAt ends the cast ended for reason as endCast does, its devices told place with its end, where
// its castee said where its film stood (EndCastAt). The caller holds the mutex.
func (hub *Hub) endCastAt(ended *casting, reason string, place *CastPlace) {
	hub.endCastTold(ended, Outbound{Type: MessageEnded, Reason: reason, Place: place})
}

// endCastMovedTo ends the cast ended as its caster's part moved to the device named toDevice, which
// its sender's page names as the device that took its film over (D872 §5). The caller holds the mutex.
func (hub *Hub) endCastMovedTo(ended *casting, toDevice string) {
	hub.endCastTold(ended, Outbound{Type: MessageEnded, Reason: CastMovedAway, Device: toDevice})
}

// endCastTold ends the cast ended as endCast does, its devices told told. The caller holds the mutex.
func (hub *Hub) endCastTold(ended *casting, told Outbound) {
	reason := told.Reason
	hub.forget(ended, reason)
	where, caster := hub.castersPart(ended)
	if where == nil {
		return
	}
	now := hub.clock.Now()
	hub.endedCasts = hub.endedCastsKeptAt(now)
	for _, held := range caster.credentials {
		if held.castID == ended.id {
			hub.endedCasts = append(hub.endedCasts, endedCast{hash: held.hash, reason: reason, endedAt: now})
		}
	}
	for _, moved := range ended.movedDevices {
		moved.send(told)
	}
	where.letCastGo(now, caster, ended.id, told)
}

// forgetMoved forgets gone's device among those a cast left behind in the session it said hello in
// (movedDevices), which no session holds: its connection ended, and nothing is sent to it after
// (Detach). The caller holds the mutex.
func (hub *Hub) forgetMoved(gone Attachment) {
	for _, cast := range hub.casts {
		if cast.movedFrom != gone.SessionID {
			continue
		}
		cast.movedDevices = slices.DeleteFunc(cast.movedDevices, func(moved *device) bool {
			return moved.id == gone.DeviceID
		})
	}
}

// castsLeave takes each cast that is a part in the Watch Together session from as it ends, or as its
// caster gone leaves it (nil for every member's), out of it: the castee goes where its member goes
// (D555 §7). A signed-in person's goes home, playing on (moveCastHome), whose caster's right to its
// film without the session is weighed once the lock is let go (OnCastMoved); a guest's by link,
// whose rights came from the session, ends, told reason; and one at home ends with its home, ended
// (gone nil). The caller holds the mutex.
func (hub *Hub) castsLeave(from *session, gone *member, reason string) {
	for _, each := range hub.casts {
		if each.sessionID != from.id || (gone != nil && each.memberID != gone.id) {
			continue
		}
		if each.isGuests() || each.isInOwnSession {
			hub.endCast(each, reason)
			continue
		}
		hub.moveCastHome(each)
	}
}

// moveCastHome moves the cast, a part in a Watch Together session, home to its sender device's own
// session, playing what it played from where it stood (D555 §7, D841 §1): its devices leave the
// session told nothing yet, to be handed their new part (onCastMoved) and then told it moved
// (tellMovedDevices); and its credentials go with it, so a device saying hello by one comes to the
// cast where it is now. The caller holds the mutex.
func (hub *Hub) moveCastHome(cast *casting) {
	where, caster := hub.castersPart(cast)
	if where == nil || cast.senderDevice == 0 {
		hub.endCast(cast, CastSessionEnded)
		return
	}
	now := hub.clock.Now()
	playing := where.group
	// Before its devices go: the session's only player gone pauses the session it leaves, and the
	// cast would be handed its film paused as that (the walk on staging, 2026-11-25).
	cast.handed.leave(where, now)
	taken, devices := where.takeCastOut(now, caster, cast.id, nil)
	cast.movedDevices = devices
	cast.movedFrom = where.id
	home := hub.castHome(cast, Person{UserID: cast.userID, Name: caster.name})
	home.takeUp(now, playing)
	cast.handed.putSeq = home.group.seq
	home.hostMember().credentials = append(home.hostMember().credentials, taken...)
	cast.held = ""
	hub.movedToTell = append(hub.movedToTell, EndedCast{CastID: cast.id, UserID: cast.userID})
	hub.logger.Info("watch together: a cast left its caster's part, to play at home",
		slogx.EventKey, "togetherCastLeft", "castId", cast.id, sessionIDAttribute, where.id, "homeId", home.id)
}

// tellMovedDevices tells each device the cast moved left behind in the session it took a part in
// (moveCastAlone) that it moved, as a move into a part tells them (letMovedGo), once onCastMoved has
// weighed it and it plays on: the remote reads its credential anew and joins the cast where it is
// now (the owner, 2026-12-21, whose bar, told nothing, held a connection no session did, and its
// pause went nowhere). A cast ended meanwhile told them its end.
func (hub *Hub) tellMovedDevices(moved EndedCast) {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	cast, found := hub.casts[moved.CastID]
	if !found || cast.userID != moved.UserID {
		return
	}
	for _, each := range cast.movedDevices {
		each.send(Outbound{Type: MessageEnded, Reason: CastMoved})
	}
	cast.movedDevices = nil
}

// letCastGo takes back the credentials of the cast castID from its caster and lets go each device
// that said hello with one, telling it told; the lead passes on as a device's going passes it. The
// caller holds the mutex.
func (current *session) letCastGo(now time.Time, caster *member, castID int64, told Outbound) {
	current.takeCastOut(now, caster, castID, &told)
}

// takeCastOut is letCastGo telling each device told, or nothing for nil, and returns the credentials
// it took and the devices it let go. The caller holds the mutex.
func (current *session) takeCastOut(
	now time.Time, caster *member, castID int64, told *Outbound,
) ([]credential, []*device) {
	hashes := map[[sha256.Size]byte]bool{}
	var taken []credential
	var gone []*device
	caster.credentials = slices.DeleteFunc(caster.credentials, func(kept credential) bool {
		if kept.castID == castID {
			hashes[kept.hash] = true
			taken = append(taken, kept)
			return true
		}
		return false
	})
	for id, attached := range caster.devices {
		if !hashes[attached.credentialHash] {
			continue
		}
		if told != nil {
			attached.send(*told)
		}
		gone = append(gone, attached)
		delete(caster.devices, id)
		current.endRun(caster, attached, string(goneRemoved))
		if id == current.leaderID {
			current.leaderGone(now, caster.isHost, goneRemoved)
		}
	}
	current.sendRoster()
	return taken, gone
}

// endedCastsKeptAt is the ended casts' credentials still kept at now (endedCastKept), the oldest
// first. The caller holds the mutex.
func (hub *Hub) endedCastsKeptAt(now time.Time) []endedCast {
	kept := hub.endedCasts
	for len(kept) > 0 && now.Sub(kept[0].endedAt) >= endedCastKept {
		kept = kept[1:]
	}
	return kept
}

// noSessionFor is why credential, which names no member, admits nothing: a *CastEndedError when it
// was a cast's that ended within endedCastKept, else ErrNoSession. The caller holds the mutex.
func (hub *Hub) noSessionFor(credential string) error {
	hash := sha256.Sum256([]byte(credential))
	for _, each := range hub.endedCastsKeptAt(hub.clock.Now()) {
		if subtle.ConstantTimeCompare(each.hash[:], hash[:]) == 1 {
			return &CastEndedError{Reason: each.reason}
		}
	}
	return ErrNoSession
}

// CastPosition is where the cast castID that userID cast stands now, in milliseconds, and whether it
// plays, in the session it is in, its own or the Watch Together session: where a remote offers to
// play from once the cast ends (§9 Q5). A cast standing to play for its receiver (Waiting, as a
// Google Cast receiver that put the film on stands until its first picture) plays: Cancel during the
// start brought the film back here paused, though it was playing as it was cast (the lead's walk on
// a Chromecast, 2026-11-27). Never 0 for a place unknown (D752 §13): before the cast's group has
// moved on with the film handed, it stands where it was handed, playing as it was put; after a stop
// took it off, where the stop left it; nil where the cast plays nothing and was handed nothing.
func (hub *Hub) CastPosition(castID, userID int64) (positionMs *int64, isPlaying bool, err error) {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	place, err := hub.castOf(castID, userID)
	if err != nil {
		return nil, false, err
	}
	stands, isPlaying := place.cast.handed.standsIn(place.where, hub.clock.Now())
	return stands, isPlaying, nil
}

// CastStateOf is what state the cast castID that userID cast is in, as its castee last said, for a
// caster coming back to it (D555 §4): CastStarting until it says; empty for a cast that is none of
// theirs or ended.
func (hub *Hub) CastStateOf(castID, userID int64) CastState {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	place, err := hub.castOf(castID, userID)
	switch {
	case err != nil:
		return ""
	case place.cast.state == "":
		return CastStarting
	}
	return place.cast.state
}

// CastPlays is the film the cast castID that userID cast plays in its session now; FileID 0 for none.
func (hub *Hub) CastPlays(castID, userID int64) Played {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	place, err := hub.castOf(castID, userID)
	if err != nil {
		return Played{}
	}
	return Played{FileID: place.where.group.fileID, ItemID: place.where.group.itemID}
}

// CastIdleFor is how long nothing has played in the cast castID that userID cast: none while it
// plays, else since its group last changed, a film stopped, paused or put on (D469 §3).
func (hub *Hub) CastIdleFor(castID, userID int64) (time.Duration, error) {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	place, err := hub.castOf(castID, userID)
	if err != nil {
		return 0, err
	}
	if place.where.group.state == GroupPlaying {
		return 0, nil
	}
	return hub.clock.Now().Sub(place.where.group.at), nil
}

// CastReady has the cast castID that userID cast play nothing, its receiver ready between videos
// (D364 §5): the next video is put on afresh, from where it is asked to start, even the one that
// played before. A cast in a Watch Together session leaves the session's film to the session, and one
// at home to another player of it that plays it (D841 §1).
func (hub *Hub) CastReady(castID, userID int64) error {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	place, err := hub.castOf(castID, userID)
	if err != nil {
		return err
	}
	where := place.where
	if !place.cast.isInOwnSession || where.group.fileID == 0 || where.anotherPlaysThan(place.cast.id) {
		return nil
	}
	where.takeOff(hub.clock.Now()) // nothing on, no one leads (D374 §1)
	where.change(hub.clock.Now(), GroupIdle, EventStopped, 0)
	return nil
}

// castOf is the cast userID cast by castID, the session it is in and its caster's membership there.
// The caller holds the mutex.
func (hub *Hub) castOf(castID, userID int64) (castPlace, error) {
	held, found := hub.casts[castID]
	if !found || held.userID != userID || held.isGuests() {
		return castPlace{}, ErrNoSession
	}
	where, caster := hub.castersPart(held)
	if where == nil {
		return castPlace{}, ErrNoSession
	}
	return castPlace{cast: held, where: where, caster: caster}, nil
}

// castPlace is a cast, the session it is in and its caster's membership there.
type castPlace struct {
	cast   *casting
	where  *session
	caster *member
}

// session is the session the cast is in, read from that session. The caller holds the mutex.
func (place castPlace) session() CastSession {
	isPart := place.where.isParty()
	return CastSession{SessionID: place.where.id, IsPart: isPart, IsHost: isPart && place.caster.isHost}
}
