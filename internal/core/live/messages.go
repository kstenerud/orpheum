// SPDX-License-Identifier: AGPL-3.0-or-later

package live

import "github.com/kstenerud/orpheum/internal/core/together"

// MessageType names one message of a live connection.
type MessageType string

// The messages a device sends.
const (
	// MessageHello, with Channel ChannelLive, opens a live connection: the device's session token,
	// never in the URL (D154). The socket's channels share one hello type (D416 §11, D425 §3).
	MessageHello MessageType = "hello"
	// MessagePing keeps it open, as the session socket's pings do (clientPingEvery).
	MessagePing MessageType = "ping"
	// MessageFront says the device's tab came to the front, or went behind (D338 §2).
	MessageFront MessageType = "front"
)

// The messages the server sends.
const (
	// MessageDevices is the person's devices connected now, those in front and those receiving a
	// cast, sent as the connection opens and each time one of the sets changes.
	MessageDevices MessageType = "devices"
	// MessageReceive hands the device a cast to receive (§4), again each time what it plays changes
	// (D364 §3).
	MessageReceive MessageType = "receive"
	// MessageSending tells the device the cast it sends, or with none that it sends none: as the
	// connection opens, and each time the cast starts, changes or ends (D364 §6, §7).
	MessageSending MessageType = "sending"
	// MessagePong answers a ping, so the device knows its connection lives.
	MessagePong MessageType = "pong"
	// MessageSignedOut tells the device its sign-in ended, the device removed from another (D218 §4):
	// its page asks whether its session still works and, refused, goes to sign in at once rather than
	// at its person's next press (the owner's Fire TV, 2026-10-27).
	MessageSignedOut MessageType = "signedOut"
	// MessageTogether tells the device its person's part in a Watch Together session changed, on this
	// device or another of theirs: started, joined, left, moved, or ended, by any path. Its page reads
	// its part again (GET /me/together) rather than the message carrying it, so the one answer that
	// says it stays the page load's (the owner's staging walk, 2026-11-25: a page open before showed
	// "Start a session" until reloaded).
	MessageTogether MessageType = "together"
	// MessageDevicesChanged tells the device a device of its person's was changed (renamed, its sound
	// offset, data caps or sound range set), on this device or another of theirs. Its page reads its
	// devices again (GET /me/devices) rather than the message carrying them, so every list of devices
	// open shows the new name at once (D752 §6: a renamed device kept its old name in a menu open).
	MessageDevicesChanged MessageType = "devicesChanged"
	// MessageError is an error in the API's one shape (D675 §8): a message refused, nothing in it acted
	// on and the connection going on (UnknownKeyRefusal, D673), or the connection ended, its close next
	// (Ending).
	MessageError MessageType = "error"
	// MessageWelcome answers the hello (D675 §4, amending D673 §1): the versions the core speaks, its
	// name and its release, before anything else the connection says.
	MessageWelcome MessageType = "welcome"
	// MessageGuestReady tells the device that sent a guest receiver its grant that the receiver is
	// ready, its live connection open (D684 §1): the page casting to a Google Cast device takes it or
	// the receiver's own word over the Cast session, whichever comes first, since Chrome on a Mac
	// joined to a receiver already running withheld the receiver's (VQ482).
	MessageGuestReady MessageType = "guestReady"
	// MessageOwnSession hands a signed-in device, as its connection opens, its own play session, the
	// one it plays alone through (D771 §1, D829 §1): the session's id and a credential of its own for
	// it, found again by the device's id on every connection (D771 §8). A Google Cast guest receiver
	// has none (D829 §2).
	MessageOwnSession MessageType = "ownSession"
	// MessagePlaying tells the device that its person's devices it lists may have changed (D872 §1,
	// D875 §7 item 1): a film put on or closed, played or paused, cast or taken over, or a device moved
	// from one network to another. Its page, where it lists them, reads them again (GET
	// /me/local-devices), as MessageTogether's reads a part.
	MessagePlaying MessageType = "playing"
)

// IsKnown is whether the core knows a message of kind, a device's or its own: a message of a kind
// it does not know, from a page of another build, is logged and not refused (D673 §3).
func (kind MessageType) IsKnown() bool {
	switch kind {
	case MessageHello, MessagePing, MessageFront,
		MessageDevices, MessageReceive, MessageSending, MessagePong, MessageSignedOut, MessageTogether,
		MessageDevicesChanged, MessageError, MessageWelcome, MessageGuestReady, MessageOwnSession, MessagePlaying:
		return true
	default:
		return false
	}
}

// CodeUnknownKey is an error's code for a key no live message has: the Watch Together
// socket's code for one (D670), so a page answers both alike.
const CodeUnknownKey = "unknownKey"

// UnknownKeyRefusal is what a device's live message is answered with when it has a key no live
// message has (D673): a refusal, code CodeUnknownKey, naming the key, nothing in it acted on and the
// connection going on. The live protocol carries no version: the page asks the server which client it serves,
// and loads it where it is the older; else the key is a bug in that client.
func UnknownKeyRefusal(key string) Outbound {
	isEnding := false
	return Outbound{
		Type: MessageError, Error: &together.SocketError{
			Code: CodeUnknownKey, Message: "a message has a key the live protocol does not have",
		},
		EndsConnection: &isEnding, Key: key,
	}
}

// Ending is the error a live connection is ended with (D675 §8): the last message before its close,
// whose reason is the error's code.
func Ending(code, message string) Outbound {
	isEnding := true
	return Outbound{
		Type: MessageError, Error: &together.SocketError{Code: code, Message: message}, EndsConnection: &isEnding,
	}
}

// Inbound is one message a device sends.
type Inbound struct {
	// ProtocolVersion, in the hello alone, is the version of the protocol the device speaks (D675 §4).
	ProtocolVersion int         `json:"protocolVersion,omitempty"`
	Type            MessageType `json:"type"`
	// Channel, in a hello, is ChannelLive.
	Channel string `json:"channel,omitempty"`
	// SessionToken, in a hello, is the device's sign-in.
	SessionToken string `json:"sessionToken,omitempty"`
	// ClientScript, in a hello, is the web client's script the page runs, for the log (agent-failures A28).
	ClientScript string `json:"clientScript,omitempty"`
	// Name and Release, in the hello, are what the device says it is (D675 §6), as a Watch Together
	// hello's are (together.Inbound).
	Name    string `json:"name,omitempty"`
	Release string `json:"release,omitempty"`
	// TMono is a ping's monotonic time, which its pong carries back.
	TMono int64 `json:"tMono,omitempty"`
	// IsBehind, in a hello or a front message, is whether the tab is behind another, hidden, rather
	// than in front, where a cast to the device goes (D338 §2).
	IsBehind bool `json:"isBehind,omitempty"`
}

// Outbound is one message the server sends.
type Outbound struct {
	Type MessageType `json:"type"`
	// The welcome's (D675 §3, §6): the versions the core speaks, its name and its release.
	ProtocolVersions *together.Versions `json:"protocolVersions,omitempty"`
	Name             string             `json:"name,omitempty"`
	Release          string             `json:"release,omitempty"`
	// DeviceIDs are a devices message's: the person's devices connected now, this one among them.
	DeviceIDs []int64 `json:"deviceIds,omitempty"`
	// InFrontDeviceIDs are a devices message's: those of DeviceIDs with an Orpheum tab in front,
	// which a cast can go to (D338 §2).
	InFrontDeviceIDs []int64 `json:"inFrontDeviceIds,omitempty"`
	// ReceivingDeviceIDs are a devices message's: those of the person's devices receiving a cast now,
	// which a cast to it takes over (D867 §8). A receiver gone a while stays one.
	ReceivingDeviceIDs []int64 `json:"receivingDeviceIds,omitempty"`
	// Receive is a receive message's cast.
	Receive *Receive `json:"receive,omitempty"`
	// Sending is a sending message's cast; absent, the device sends none.
	Sending *Sending `json:"sending,omitempty"`
	// StoppedWithItsReceiver, in the sending message that ends a cast, says a person stopped it while
	// its receiver, a Google Cast device's guest receiver, was still its own, its live connection open
	// (D686 §1): the page stops the Cast session rather than leave it. Absent for any other end.
	StoppedWithItsReceiver *StoppedCast `json:"stoppedWithItsReceiver,omitempty"`
	// MovedOn, in the sending message that tells a device it sends a cast no longer, says the cast
	// went on from another device of the person's, which a move of their part took it to (D871 §6):
	// the page leaves the cast's Google Cast session without telling its receiver it is done with it,
	// which would stop it. Absent for a cast that ended.
	MovedOn *MovedCast `json:"movedOn,omitempty"`
	// TMono is a pong's: its ping's.
	TMono int64 `json:"tMono,omitempty"`
	// GuestReady is a guestReady message's guest receiver.
	GuestReady *GuestReady `json:"guestReady,omitempty"`
	// OwnSession is an ownSession message's session.
	OwnSession *OwnSession `json:"ownSession,omitempty"`
	// An error's (D675 §8), in the Watch Together socket's shape: the error, whether the connection
	// ends with it, said whether true or false, and for an unknown key, the key (D673).
	Error          *together.SocketError `json:"error,omitempty"`
	EndsConnection *bool                 `json:"endsConnection,omitempty"`
	Key            string                `json:"key,omitempty"`
}

// ErrorCode is an error message's code; "" for any other message.
func (message Outbound) ErrorCode() string {
	if message.Type != MessageError || message.Error == nil {
		return ""
	}
	return message.Error.Code
}

// OwnSession is a device's own play session as it is handed it (MessageOwnSession).
type OwnSession struct {
	SessionID int64 `json:"sessionId"`
	// MembershipCredential attaches the device's pages to it on the session socket, signed in as the
	// device: a new one at each connection, kept in the page's memory alone. A secret: never logged.
	MembershipCredential string `json:"membershipCredential"`
}

// Receive is a cast as its receiver is handed it: the session it plays in, by a credential of
// its own, the film, its name and where it starts, and the device that cast it, whose name it shows
// as it asks whether to play it (D358 §1).
type Receive struct {
	CastID int64 `json:"castId"`
	// MembershipCredential is the receiver's for the session the cast is in (SessionID): the one the cast was
	// opened with, the same at every hand while the cast stays in that session and the hub admits it,
	// new as it moves to another or is no longer admitted (Hands). A secret: never logged.
	MembershipCredential string `json:"membershipCredential"`
	FileID               int64  `json:"fileId"`
	ItemName             string `json:"itemName"`
	// ItemID is the title FileID plays as, the one it was opened from: one file filed both as a film
	// and as an episode plays as the one opened, whose Up next is the cast's (B0 question 20).
	ItemID int64 `json:"itemId,omitempty"`
	// PositionMs is where the sender stood; absent, the receiver starts where the person left the
	// film, as a cast from a title's page does.
	PositionMs *int64 `json:"positionMs,omitempty"`
	// IsPaused is whether the receiver opens the film paused at PositionMs, as the sender had it.
	IsPaused       bool   `json:"isPaused,omitempty"`
	FromDeviceID   int64  `json:"fromDeviceId"`
	FromDeviceName string `json:"fromDeviceName"`
	// IsAccepted is whether the receiver took the cast already, asking nothing (D468 §1).
	IsAccepted bool `json:"isAccepted,omitempty"`
	// TogetherCredential is a credential for the Watch Together session the person is in, if any: one
	// they host, which the receiver plays as their player, leading it, so what they play plays for the
	// group (D364 §11), or, IsTogetherFollower, one they joined as a guest, which the receiver follows as
	// just another follower (D371 §4).
	TogetherCredential string `json:"togetherCredential,omitempty"`
	IsTogetherFollower bool   `json:"isTogetherFollower,omitempty"`
	// SessionID is the hub's session the cast is in now, as the hub names it (Session): its own of
	// one, or the Watch Together session its person's part is in (D555 §2, §7). A receiver tells a cast
	// moved to another session by this, which a new Credential comes with; Credential is the same
	// across hands while the cast stays in its session, but a new one also comes as the hub no longer
	// admits the last (Hands), so a new Credential alone is no move.
	SessionID int64 `json:"sessionId,omitempty"`
}

// Sending is the cast a device sends, as its pages show it: to which device, what it plays there
// (FileID 0 for nothing, ready between videos, D364 §5), and whether its receiver took it.
type Sending struct {
	CastID           int64  `json:"castId"`
	ReceiverDeviceID int64  `json:"receiverDeviceId"`
	ReceiverName     string `json:"receiverName"`
	FileID           int64  `json:"fileId"`
	ItemName         string `json:"itemName"`
	DurationMs       int64  `json:"durationMs"`
	// PosterSha256 and NoPosterStillSha256 are what the film shows in a poster's place (D876), which
	// the sender's own row shows; omitted where none.
	PosterSha256        string `json:"posterSha256,omitempty"`
	NoPosterStillSha256 string `json:"noPosterStillSha256,omitempty"`
	IsAccepted          bool   `json:"isAccepted"`
	// IsGuestReceiver says the receiver is a guest receiver (D465 §1), in no devices message: its
	// sender hears it by its session alone (D550 §2, amended 2026-11-25).
	IsGuestReceiver bool `json:"isGuestReceiver,omitempty"`
}

// StoppedCast is a cast a person stopped with its receiver still its own (D686 §1), as its sender's
// pages are told it: the cast, which the page matches to the Cast session it linked to it.
type StoppedCast struct {
	CastID int64 `json:"castId"`
}

// MovedCast is a cast sent from another device now, which a move of its person's part took there, as
// the device it was sent from is told it (D871 §6).
type MovedCast struct {
	CastID int64 `json:"castId"`
}

// GuestReady is a guest receiver ready for its cast (D684 §1), as its sender is told it: the device
// the core made of it, which the sender casts to, and its name as the sender's Cast menu showed it,
// the name the sender asked its grant under, by which the page knows the receiver it waits for.
type GuestReady struct {
	ReceiverDeviceID int64  `json:"receiverDeviceId"`
	ReceiverName     string `json:"receiverName"`
}

// ChannelLive is the channel a live connection's hello names on the socket (D416 §11).
const ChannelLive = "live"

// Sender takes the messages for one live connection: its socket's writer, which must never block.
type Sender func(message Outbound)
