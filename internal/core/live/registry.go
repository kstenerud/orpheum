// SPDX-License-Identifier: AGPL-3.0-or-later

package live

import (
	"cmp"
	"context"
	"errors"
	"log/slog"
	"slices"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/core/events"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

var (
	// ErrNotConnected is a cast to a device that is not one of the person's connected now.
	ErrNotConnected = errors.New("that device is not one of yours connected now")
	// ErrToItself is a cast from a device to itself.
	ErrToItself = errors.New("a device cannot cast to itself")
	// ErrNoCast is a cast that is not, or no longer, one of the device's.
	ErrNoCast = errors.New("no such cast")
	// ErrNotInFront is a cast to a device connected now on which no Orpheum tab is in front (D338 §2).
	ErrNotInFront = errors.New("that device has no Orpheum tab in front")
	// ErrCastingHere is a cast to a device that casts, directly or through the devices it casts to,
	// to the asking one: the cast back would close a loop, each device both remote and receiver of the
	// other (the owner's 11-20 batch, finding 6).
	ErrCastingHere = errors.New("that device casts to this one")
)

// Session is the session a cast is in now, as the hub says (its CastSession): its own of one, alone, or
// the Watch Together session its person's part is in (D555 §2, §7). The receiver is handed its id
// (Receive.SessionID) and tells a cast moved by it.
type Session struct {
	// ID is the session's id, the hub's; 0 for a cast the hub does not hold.
	ID int64
	// IsPart is whether it is a Watch Together session, the cast its person's part in it, its
	// receiver taking that part by the cast's own credential.
	IsPart bool
	// IsHost is whether, a part, its person hosts it, its receiver then leading it as their player,
	// else following it (D555 §1).
	IsHost bool
}

// Hand is a credential for a cast's receiver and the session the cast is in, which it was made for
// or kept in. The registry keeps the last one handed with the cast it holds, in memory alone, gone
// with it; Credential is a secret: never logged.
type Hand struct {
	Credential string
	Session    Session
}

// Hands is what to hand deviceID, the receiver of the cast castID that userID cast, given kept, the
// hand it was handed last: the hub's HandCast, which keeps kept's credential while the cast is in the session
// it was made for and admits it, and makes a new one only when it is in another (D555 §7: it joined,
// left or started a Watch Together session) or no longer admitted. Its end is the hub's, which moves
// the cast to play on alone or ends it.
type Hands func(castID, userID, deviceID int64, kept Hand) (Hand, error)

// UnansweredAfter is how long a guest receiver may go uncast to before EndGuests ends it (D465 §1):
// the wait a cast's question is given, together.CastUnansweredAfter (D358 §4), so a guest receiver
// handed the question outlives it. A justified constant.
const UnansweredAfter = 90 * time.Second

// Cast is one device of a person casting to another of theirs: a session with that device, in which
// whatever the person plays on the sender plays on the receiver, until it ends (D337, D364).
type Cast struct {
	// ID is the cast's in Watch Together's hub (together.OpenCast).
	ID               int64
	UserID           int64
	SenderDeviceID   int64
	ReceiverDeviceID int64
	// SenderName and ReceiverName are the devices' names, as the person's list shows them.
	SenderName, ReceiverName string
}

// Handed is what a cast hands its receiver, and its sender's pages show: the hub's alone (D555 §2),
// read at each hand-off (NewRegistry's handedOf).
type Handed struct {
	// FileID is what the receiver plays; 0 while it plays nothing, ready between videos (D364 §5).
	FileID int64
	// ItemID and ItemName are the item the file is, which the remote shows; 0 and "" for none.
	ItemID   int64
	ItemName string
	// DurationMs is how long the film plays, for the remote's timeline; 0 when unknown.
	DurationMs int64
	// PosterSha256 and NoPosterStillSha256 are what the item shows in a poster's place (D876).
	PosterSha256        string
	NoPosterStillSha256 string
	// PositionMs is where the receiver starts it, or nil for where the person left the film.
	PositionMs *int64
	// IsPaused is whether the receiver opens the film paused at PositionMs (the owner, 2026-11-08).
	IsPaused bool
	// IsAccepted is whether the receiver took the session, asking nothing (D468 §1).
	IsAccepted bool
}

// HandedOf is what the cast castID that userID cast hands its receiver now: the hub's CastHandedOf;
// nothing for a cast the hub no longer holds.
type HandedOf func(castID, userID int64) Handed

// Connection is one registered live connection, which Disconnect takes.
type Connection struct {
	ID       int64
	UserID   int64
	DeviceID int64
}

// Registry is every person's live connections and casts, in memory.
type Registry struct {
	// hands is the credential each hand-off carries and the session the cast is in then.
	hands  Hands
	clock  clock.Clock
	logger *slog.Logger
	// handedOf is what each cast hands its receiver and its sender's pages show: the hub's (D555 §2).
	handedOf HandedOf

	mutex  sync.Mutex
	people map[int64]*person // by user; guarded by mutex
	lastID int64             // the last connection id given; guarded by mutex
	// fronts counts the connections that came to the front, ordering them; guarded by mutex.
	fronts int64
}

// person is one person's live connections and the casts between their devices.
type person struct {
	connections map[int64]*connection
	// casts are by receiving device: each receives one cast at most.
	casts map[int64]*heldCast
	// guests are the person's guest receivers, by device (ExpectGuest).
	guests map[int64]*guest
}

// connection is one open page of a device.
type connection struct {
	id       int64
	deviceID int64
	// sessionKey is the session the connection was signed in by (auth's Principal.SessionKey), whose
	// end tells it its sign-in ended (SignedOut).
	sessionKey string
	send       Sender
	// frontSince orders the connections in front: the registry's count as this one last came to the
	// front, or 0 while its tab is behind another (D338 §2).
	frontSince int64
}

// heldCast is a cast, the connection its receiver was handed it on, 0 while none holds it, and the
// hand it was handed last (its first, the one the cast was opened with), which its next hand keeps
// while the hub says so (Hands).
type heldCast struct {
	Cast
	heldBy int64
	hand   Hand
}

// NewRegistry is an empty registry, handing each cast's receiver, and telling its sender's pages, what
// handedOf says the cast plays, from where, and whether its receiver took it, the hub's, which the
// registry keeps none of (D555 §2); handing the receiver its credential and session by hands; keeping
// time by clockSource; and saying by logger what it could not do.
func NewRegistry(handedOf HandedOf, hands Hands, clockSource clock.Clock, logger *slog.Logger) *Registry {
	return &Registry{handedOf: handedOf, hands: hands, clock: clockSource, logger: logger, people: map[int64]*person{}}
}

// newPerson is a person with no connections, casts or guests.
func newPerson() *person {
	return &person{connections: map[int64]*connection{}, casts: map[int64]*heldCast{}, guests: map[int64]*guest{}}
}

// handed is what held hands its receiver now (handedOf). The caller holds the mutex.
func (registry *Registry) handed(held *heldCast) Handed {
	return registry.handedOf(held.ID, held.UserID)
}

// Connect registers a connection of userID's device deviceID, signed in by the session sessionKey
// names, its tab in front or behind (isInFront), sending to send: it is told the person's devices
// connected now and those in front, and so is every other connection of theirs when that changes; a
// cast to the device that no connection holds is handed to it if it is in front (D338 §2). A guest
// receiver's connection tells its sender that it is ready (D684 §1, tellGuestReady).
func (registry *Registry) Connect(userID, deviceID int64, sessionKey string, isInFront bool, send Sender) Connection {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	if owner == nil {
		owner = newPerson()
		registry.people[userID] = owner
	}
	wasConnected, wasInFront := owner.isConnected(deviceID), owner.isInFront(deviceID)
	registry.lastID++
	opened := &connection{id: registry.lastID, deviceID: deviceID, sessionKey: sessionKey, send: send}
	if isInFront {
		registry.fronts++
		opened.frontSince = registry.fronts
	}
	owner.connections[opened.id] = opened
	send(registry.sendingMessage(owner, deviceID)) // before the devices, so the page knows both at once
	if wasConnected && wasInFront == owner.isInFront(deviceID) {
		send(owner.devicesMessage())
	} else {
		owner.tellDevices()
	}
	registry.handOffWaiting(owner, deviceID)
	registry.tellGuestReady(userID, owner, deviceID)
	return Connection{ID: opened.id, UserID: userID, DeviceID: deviceID}
}

// ShowFront notes that the connection's tab came to the front, or went behind (isInFront false):
// the person's connections are told when their devices in front change, and a cast to the device
// that no connection holds is handed to the tab now in front (D338 §2). A connection that holds a
// cast keeps it behind, playing on.
func (registry *Registry) ShowFront(shown Connection, isInFront bool) {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[shown.UserID]
	if owner == nil {
		return
	}
	changed := owner.connections[shown.ID]
	if changed == nil || (changed.frontSince != 0) == isInFront {
		return
	}
	wasInFront := owner.isInFront(shown.DeviceID)
	changed.frontSince = 0
	if isInFront {
		registry.fronts++
		changed.frontSince = registry.fronts
	}
	if wasInFront != owner.isInFront(shown.DeviceID) {
		owner.tellDevices()
	}
	registry.handOffWaiting(owner, shown.DeviceID)
}

// Disconnect removes a connection that ended: its person's other connections are told when its
// device is no longer connected, and a cast it held waits for the device's next connection, the hub
// ending it once its castee is silent (D555 §3).
func (registry *Registry) Disconnect(gone Connection) {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[gone.UserID]
	if owner == nil {
		return
	}
	if _, found := owner.connections[gone.ID]; !found {
		return
	}
	wasInFront := owner.isInFront(gone.DeviceID)
	delete(owner.connections, gone.ID)
	for _, held := range owner.casts {
		if held.heldBy == gone.ID {
			held.heldBy = 0
		}
	}
	if !owner.isConnected(gone.DeviceID) || wasInFront != owner.isInFront(gone.DeviceID) {
		owner.tellDevices()
	}
	registry.handOffWaiting(owner, gone.DeviceID)
	if owner.isEmpty() {
		delete(registry.people, gone.UserID)
	}
}

// SignedOut tells every connection of userID's signed in by one of the sessions sessionKeys names
// that its sign-in ended, however it ended (D621): a page left showing would learn it only at its next
// request. The socket closes on the message (internal/core/api's live socket), and its closing
// disconnects it.
func (registry *Registry) SignedOut(userID int64, sessionKeys []string) {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	if owner == nil {
		return
	}
	for _, each := range owner.connections {
		if slices.Contains(sessionKeys, each.sessionKey) {
			each.send(Outbound{Type: MessageSignedOut})
		}
	}
}

// Connected is userID's devices connected now, by id, in order.
func (registry *Registry) Connected(userID int64) []int64 {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	if owner == nil {
		return []int64{}
	}
	return owner.connectedDevices()
}

// InFront is userID's devices with a tab in front now, by id, in order, guest receivers left out: those
// a cast may go to (D338 §2), as the live "devices" message tells them.
func (registry *Registry) InFront(userID int64) []int64 {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	if owner == nil {
		return []int64{}
	}
	return owner.devicesInFront()
}

// Cast starts cast, handing it by opened, the credential the cast was opened with for its receiver and
// the session it was made for, kept while the hub says so (Hands), to the receiver's tab in front, the one that
// came to the front last (D338 §2), and telling the sender's pages it sends it, and the person's
// connections that the receiver receives now. The receiver must be another of the person's devices,
// connected now, with a tab in front; nor may it cast, directly or through the devices it casts to,
// to the sender, which would close a loop (ErrCastingHere). The cast its sender controlled before, if
// any, ends (D337 §6: each sender controls one receiver), and so does the cast the receiver showed,
// the last cast to a receiver winning (D867 §8), and the one the receiver sends, which would else go on
// as the film cast onward and bounce straight back (D875 §10): each returned in left for its session
// to be ended, the one from another sender as taken over by this one (IsTakenOver), and each sender
// but this one told it sends no more. All are ended only once nothing refuses the cast.
func (registry *Registry) Cast(cast Cast, opened Hand) (started Cast, left []Cast, err error) {
	if cast.ReceiverDeviceID == cast.SenderDeviceID {
		return Cast{}, nil, ErrToItself
	}
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[cast.UserID]
	if owner == nil || !owner.isConnected(cast.ReceiverDeviceID) || cast.ReceiverDeviceID == 0 {
		return Cast{}, nil, ErrNotConnected
	}
	if !owner.mayCast(cast.SenderDeviceID, cast.ReceiverDeviceID) {
		return Cast{}, nil, ErrNotConnected
	}
	if owner.castsTo(cast.ReceiverDeviceID, cast.SenderDeviceID) {
		return Cast{}, nil, ErrCastingHere
	}
	front := owner.frontOf(cast.ReceiverDeviceID)
	if front == nil {
		return Cast{}, nil, ErrNotInFront
	}
	for receiverID, held := range owner.casts {
		if held.SenderDeviceID == cast.SenderDeviceID || receiverID == cast.ReceiverDeviceID ||
			held.SenderDeviceID == cast.ReceiverDeviceID {
			left = append(left, held.Cast)
			owner.endCastTo(receiverID, registry.clock.Now())
		}
	}
	for _, each := range left {
		if each.SenderDeviceID != cast.SenderDeviceID {
			registry.tellSending(owner, each.SenderDeviceID)
		}
	}
	held := &heldCast{Cast: cast, hand: opened}
	owner.casts[cast.ReceiverDeviceID] = held
	if receiving := owner.guests[cast.ReceiverDeviceID]; receiving != nil {
		receiving.hasReceived = true
	}
	registry.handOff(held, front)
	registry.tellSending(owner, cast.SenderDeviceID)
	owner.tellDevices()
	return cast, left, nil
}

// IsTakenOver is whether ended, a cast left as Cast started by, was taken over by it: another
// sender's cast to by's receiver, which by replaced (D867 §8).
func (ended Cast) IsTakenOver(by Cast) bool {
	return ended.SenderDeviceID != by.SenderDeviceID && ended.ReceiverDeviceID == by.ReceiverDeviceID
}

// CastsOf is the casts userID's device deviceID sends or receives.
func (registry *Registry) CastsOf(userID, deviceID int64) []Cast {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	if owner == nil {
		return []Cast{}
	}
	casts := []Cast{}
	for _, held := range owner.casts {
		if held.SenderDeviceID == deviceID || held.ReceiverDeviceID == deviceID {
			casts = append(casts, held.Cast)
		}
	}
	slices.SortFunc(casts, func(one, other Cast) int { return cmp.Compare(one.ID, other.ID) })
	return casts
}

// SendingOf is the cast userID's device deviceID sends, as the live connection's first sending message
// says it (sendingMessage); nil when it sends none. A start's first read carries it, so a page opens
// knowing what it casts before its connection is up (D723 §6).
func (registry *Registry) SendingOf(userID, deviceID int64) *Sending {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	if owner == nil {
		return nil
	}
	return registry.sendingMessage(owner, deviceID).Sending
}

// End ends the cast castID, at the asking of userID's device deviceID, its sender or its receiver,
// for reason (together's CastStopped and the rest), and returns it for its session to be ended. Of
// two devices ending it at once, the first ends it and the second is told ErrNoCast, the cast gone:
// the registry's lock orders them; the hub's end told after (EndsCastsToldBy) finds it ended already.
// A cast to a Google Cast device that a person stopped while its guest receiver's live connection is
// open is said, to its sender's pages, to have been stopped with its receiver (D686 §1).
func (registry *Registry) End(userID, deviceID, castID int64, reason string) (Cast, error) {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	held := owner.castByEither(castID, deviceID)
	if held != nil && reason == together.CastStopped && owner.isGrantedGuestConnected(held.ReceiverDeviceID) {
		return registry.endHeld(userID, held, &StoppedCast{CastID: held.ID})
	}
	return registry.endHeld(userID, held, nil)
}

// EndsCastsToldBy has each cast castEnded tells of ended here, its sender's pages told it sends no
// more (EndHubEnded), however the hub ended it (D621 step 2): its castee silent (D555 §3) or never
// answering (D358 §4), its film not its caster's without the session it left (§7), its caster's seat
// moved to another device (the owner, 2026-11-25), its session ended. One ended here first, by its
// Stop (End) or as its sender cast to another receiver (Cast), is let be. Called as the core is
// built, before the bus is sealed.
func (registry *Registry) EndsCastsToldBy(castEnded *events.Topic[events.CastEnded]) error {
	return castEnded.Subscribe(func(_ context.Context, ended events.CastEnded) {
		_, _ = registry.EndHubEnded(ended.UserID, ended.CastID) //nolint:errcheck // ended here first
	})
}

// EndHubEnded ends userID's cast castID, which the hub ended (EndsCastsToldBy). It returns it, its
// sender told it sends no more; ErrNoCast where it is ended here already.
func (registry *Registry) EndHubEnded(userID, castID int64) (Cast, error) {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	var silent *heldCast
	if owner != nil {
		for _, held := range owner.casts {
			if held.ID == castID {
				silent = held
			}
		}
	}
	return registry.endHeld(userID, silent, nil)
}

// endHeld ends held, a cast of userID's, its sender and their devices told; ErrNoCast for none. Its
// sender's pages are told it was stopped with its receiver where stopped says so (D686 §1), in the
// one sending message that ends it, so no page hears the end without the word. The caller holds the
// mutex.
func (registry *Registry) endHeld(userID int64, held *heldCast, stopped *StoppedCast) (Cast, error) {
	if held == nil {
		return Cast{}, ErrNoCast
	}
	owner := registry.people[userID]
	owner.endCastTo(held.ReceiverDeviceID, registry.clock.Now())
	ended := registry.sendingMessage(owner, held.SenderDeviceID)
	ended.StoppedWithItsReceiver = stopped
	registry.tellDevice(owner, held.SenderDeviceID, ended)
	if stopped != nil {
		registry.logger.Info("live: a cast stopped with its receiver still its own, its sender's pages told",
			slogx.EventKey, "castStoppedWithItsReceiver", "castId", held.ID, "userId", userID,
			"sender", held.SenderDeviceID, "receiver", held.ReceiverDeviceID)
	}
	owner.tellDevices()
	if owner.isEmpty() {
		delete(registry.people, userID)
	}
	return held.Cast, nil
}

// Play hands the cast castID again, at the asking of userID's device deviceID, its sender or its
// receiver, as the hub has it play another film (the hub's CastPuts): whatever the person plays on the
// sender, and the next episode as a film ends (D364 §3; plans/up-next.md), or nothing, the receiver
// ready for the next (§5). The cast goes on; its receiver is handed it again, by the credential it
// holds while the cast stays in its session, on the connection that holds it, or the next one it
// opens, and its sender's pages are told. It returns the cast.
func (registry *Registry) Play(userID, deviceID, castID int64) (Cast, error) {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	held := owner.castByEither(castID, deviceID)
	if held == nil {
		return Cast{}, ErrNoCast
	}
	if holder := owner.connections[held.heldBy]; holder != nil {
		registry.handOff(held, holder)
	}
	registry.tellSending(owner, held.SenderDeviceID)
	return held.Cast, nil
}

// Accept tells the sender's pages that the receiver, userID's device deviceID, took the cast castID,
// which it is asked once (D364 §2), as the hub has it taken (the hub's CastHeard).
func (registry *Registry) Accept(userID, deviceID, castID int64) (Cast, error) {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	if owner == nil {
		return Cast{}, ErrNoCast
	}
	held := owner.casts[deviceID]
	if held == nil || held.ID != castID {
		return Cast{}, ErrNoCast
	}
	registry.tellSending(owner, held.SenderDeviceID)
	return held.Cast, nil
}

// PartChanged hands each cast userID sends again to its receiver, by the connection that holds it,
// as the Watch Together session they are in changed: one started while they cast, which the receiver
// takes their part in, as their host's player leading it with the film it plays (D364 §11, D371 §4,
// D372 §8), the film playing on from where the hub says it stands. It returns the casts handed again.
func (registry *Registry) PartChanged(userID int64) []Cast {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	if owner == nil {
		return []Cast{}
	}
	handed := []Cast{}
	for _, held := range owner.casts {
		if registry.handAgain(owner, held) {
			handed = append(handed, held.Cast)
		}
	}
	slices.SortFunc(handed, func(one, other Cast) int { return cmp.Compare(one.ID, other.ID) })
	return handed
}

// HandAgain hands userID's cast castID again to its receiver, by the connection that holds it, as
// its part moved: its caster's Watch Together session ended or they left it, and it plays on at home,
// in its sender device's own session (D555 §7, D841 §1), from where the hub says it stands. Whether it was handed:
// false where the cast is not the registry's, or its receiver holds no connection now,
// whose next is handed it with the part as it is then.
func (registry *Registry) HandAgain(userID, castID int64) bool {
	registry.mutex.Lock()
	defer registry.mutex.Unlock()
	owner := registry.people[userID]
	if owner == nil {
		return false
	}
	for _, held := range owner.casts {
		if held.ID != castID {
			continue
		}
		return registry.handAgain(owner, held)
	}
	return false
}

// handAgain hands held to the connection of owner's that holds it: whether one did. Its sender's
// pages are told the cast as it is now either way, what it plays the hub's: a castee that went with
// its member plays what their part does, and the remote shows that, not the film it put before; a
// cast moved to another session is handed a new credential (Hands). The caller holds the mutex.
func (registry *Registry) handAgain(owner *person, held *heldCast) bool {
	defer registry.tellSending(owner, held.SenderDeviceID)
	holder := owner.connections[held.heldBy]
	if holder == nil {
		return false // the next connection of the receiver is handed it, with the part as it is then
	}
	registry.handOff(held, holder)
	return true
}

// handOffWaiting hands the cast to deviceID that no connection holds, if any, to its tab in front,
// if any: a receiver loaded again, or a tab of it come to the front (D338 §2).
func (registry *Registry) handOffWaiting(owner *person, deviceID int64) {
	held := owner.casts[deviceID]
	if held == nil || held.heldBy != 0 {
		return
	}
	if front := owner.frontOf(deviceID); front != nil {
		registry.handOff(held, front)
	}
}

// handOff hands held to the connection receiver, by the credential it was handed last while the hub
// keeps it, else a new one, with the session the cast is in now (Hands): the same across a receiver
// loaded again, a tab come to the front and a film moved on to, a new one as the cast moves to
// another session. A hand the hub cannot make leaves it for the next connection, said in a warning.
func (registry *Registry) handOff(held *heldCast, receiver *connection) {
	hand, err := registry.hands(held.ID, held.UserID, held.ReceiverDeviceID, held.hand)
	if err != nil {
		registry.logger.Warn("live: a cast's receiver was not handed it, no credential made for it",
			slogx.EventKey, "castHandOffFailed", "castId", held.ID, "userId", held.UserID,
			"deviceId", held.ReceiverDeviceID, "err", err)
		return
	}
	held.hand = hand
	held.heldBy = receiver.id
	receiver.send(Outbound{Type: MessageReceive, Receive: registry.receiveOf(held)})
}

// receiveOf is the receive message of held, by the hand it was handed last: its credential, the
// same one for the Watch Together session its person is in, if any, and whether the receiver follows
// it, and the session the cast is in, read as the hand was made (which may move it, the hub's
// HandCast); and handed what the hub says it plays (handedOf).
func (registry *Registry) receiveOf(held *heldCast) *Receive {
	hand := held.hand
	partCredential := ""
	if hand.Session.IsPart {
		partCredential = hand.Credential // the one membership: the cast is the person's part (D555 §2)
	}
	cast, handed := held.Cast, registry.handed(held)
	return &Receive{
		CastID: cast.ID, MembershipCredential: hand.Credential, FileID: handed.FileID, ItemName: handed.ItemName,
		ItemID: handed.ItemID, PositionMs: handed.PositionMs, IsPaused: handed.IsPaused,
		FromDeviceID: cast.SenderDeviceID, FromDeviceName: cast.SenderName,
		IsAccepted: handed.IsAccepted, TogetherCredential: partCredential,
		IsTogetherFollower: hand.Session.IsPart && !hand.Session.IsHost, SessionID: hand.Session.ID,
	}
}

// castByEither is the cast castID that deviceID sends or receives; nil for none, or no person.
func (owner *person) castByEither(castID, deviceID int64) *heldCast {
	if owner == nil {
		return nil
	}
	for _, held := range owner.casts {
		if held.ID == castID && (held.SenderDeviceID == deviceID || held.ReceiverDeviceID == deviceID) {
			return held
		}
	}
	return nil
}

// sendingMessage is the sending message of the cast owner's device deviceID sends, what it plays the
// hub's (handedOf), without one when it sends none. The caller holds the mutex.
func (registry *Registry) sendingMessage(owner *person, deviceID int64) Outbound {
	held := owner.sentBy(deviceID)
	if held == nil {
		return Outbound{Type: MessageSending}
	}
	handed := registry.handed(held)
	return Outbound{Type: MessageSending, Sending: &Sending{
		CastID: held.ID, ReceiverDeviceID: held.ReceiverDeviceID, ReceiverName: held.ReceiverName,
		FileID: handed.FileID, ItemName: handed.ItemName, DurationMs: handed.DurationMs,
		PosterSha256: handed.PosterSha256, NoPosterStillSha256: handed.NoPosterStillSha256,
		IsAccepted: handed.IsAccepted, IsGuestReceiver: owner.guests[held.ReceiverDeviceID] != nil,
	}}
}

// tellSending tells every connection of owner's device deviceID the cast it sends now, or that it
// sends none. The caller holds the mutex.
func (registry *Registry) tellSending(owner *person, deviceID int64) {
	registry.tellDevice(owner, deviceID, registry.sendingMessage(owner, deviceID))
}

// tellDevice sends message to every connection of owner's device deviceID. The caller holds the
// mutex.
func (registry *Registry) tellDevice(owner *person, deviceID int64, message Outbound) {
	for _, each := range owner.connections {
		if each.deviceID == deviceID {
			each.send(message)
		}
	}
}

// castsTo is whether from casts to to, directly or through the devices it casts to: each device
// sends one cast at most (D337 §6), so the casts from it form one chain, followed no further than
// there are casts.
func (owner *person) castsTo(from, to int64) bool {
	for range len(owner.casts) {
		next := owner.sentBy(from)
		if next == nil {
			return false
		}
		if next.ReceiverDeviceID == to {
			return true
		}
		from = next.ReceiverDeviceID
	}
	return false
}

// sentBy is the cast deviceID sends, or nil for none.
func (owner *person) sentBy(deviceID int64) *heldCast {
	for _, held := range owner.casts {
		if held.SenderDeviceID == deviceID {
			return held
		}
	}
	return nil
}

// isEmpty is whether the person has nothing the registry keeps: no connection, cast or guest.
func (owner *person) isEmpty() bool {
	return len(owner.connections) == 0 && len(owner.casts) == 0 && len(owner.guests) == 0
}

// mayCast is whether sender may cast to receiver as guests go (D465 §1): a guest receiver casts to
// no one, and is cast to by the device that sent it its grant alone, once.
func (owner *person) mayCast(sender, receiver int64) bool {
	if owner.guests[sender] != nil {
		return false
	}
	receiving := owner.guests[receiver]
	return receiving == nil || receiving.senderDeviceID == sender && !receiving.hasReceived
}

// endCastTo forgets the cast to receiverID, ended at now, a guest receiver's leaving grace starting
// then (GuestLeavesWithin).
func (owner *person) endCastTo(receiverID int64, now time.Time) {
	delete(owner.casts, receiverID)
	if receiving := owner.guests[receiverID]; receiving != nil {
		receiving.castEndedAt = now
	}
}

// isGrantedGuestConnected is whether deviceID is a guest receiver a traded grant made, a Google Cast
// device's receiver (D465 §1), with a live connection open: one another sender took has closed its
// connection at the takeover (D686 §1).
func (owner *person) isGrantedGuestConnected(deviceID int64) bool {
	receiving := owner.guests[deviceID]
	return receiving != nil && !receiving.isByCode && owner.isConnected(deviceID)
}

// isConnected is whether any connection of deviceID is open.
func (owner *person) isConnected(deviceID int64) bool {
	for _, each := range owner.connections {
		if each.deviceID == deviceID {
			return true
		}
	}
	return false
}

// isInFront is whether any connection of deviceID has its tab in front.
func (owner *person) isInFront(deviceID int64) bool {
	return owner.frontOf(deviceID) != nil
}

// frontOf is deviceID's connection whose tab came to the front last, of those in front now; nil for
// none (D338 §2).
func (owner *person) frontOf(deviceID int64) *connection {
	var front *connection
	for _, each := range owner.connections {
		if each.deviceID == deviceID && each.frontSince != 0 && (front == nil || each.frontSince > front.frontSince) {
			front = each
		}
	}
	return front
}

// connectedDevices is the person's devices with a connection open, by id, in order, guest receivers
// left out, as no device of theirs to show (D465 §1).
func (owner *person) connectedDevices() []int64 {
	devices := map[int64]bool{}
	for _, each := range owner.connections {
		devices[each.deviceID] = owner.guests[each.deviceID] == nil
	}
	return listed(devices)
}

// devicesInFront is the person's devices with a tab in front, by id, in order, guest receivers left
// out.
func (owner *person) devicesInFront() []int64 {
	devices := map[int64]bool{}
	for _, each := range owner.connections {
		if each.frontSince != 0 {
			devices[each.deviceID] = owner.guests[each.deviceID] == nil
		}
	}
	return listed(devices)
}

// devicesReceiving is the person's devices that receive a cast now, by id, in order, guest
// receivers left out.
func (owner *person) devicesReceiving() []int64 {
	devices := map[int64]bool{}
	for deviceID := range owner.casts {
		devices[deviceID] = owner.guests[deviceID] == nil
	}
	return listed(devices)
}

// listed is the devices marked true, by id, in order.
func listed(devices map[int64]bool) []int64 {
	ids := []int64{}
	for deviceID, isListed := range devices {
		if isListed {
			ids = append(ids, deviceID)
		}
	}
	slices.Sort(ids)
	return ids
}

// devicesMessage is the devices message of the person's connected devices now, those in front, and
// those receiving a cast.
func (owner *person) devicesMessage() Outbound {
	return Outbound{
		Type: MessageDevices, DeviceIDs: owner.connectedDevices(), InFrontDeviceIDs: owner.devicesInFront(),
		ReceivingDeviceIDs: owner.devicesReceiving(),
	}
}

// tellDevices tells every connection of the person their connected devices now, those in front and
// those receiving.
func (owner *person) tellDevices() {
	message := owner.devicesMessage()
	for _, each := range owner.connections {
		each.send(message)
	}
}
