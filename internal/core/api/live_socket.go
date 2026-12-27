// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/coder/websocket"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/guard"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// The presence socket (D337 §2; plans/cast-to-device.md §3) is a second connection to the session
// socket's address, opened with a hello of its own (live.MessageHello): every signed-in page holds
// one, so the core knows which of a person's devices are open now and can hand one a cast. Sharing
// the address, it travels wherever the session socket does, directly or over a WebRTC data channel
// (D273 §8), with nothing new in the transports.

// The keys log lines name a person, their device and its browser by: a live connection's, a cast's
// and a page's.
const (
	logKeyUserID   = "userId"
	logKeyDeviceID = "deviceId"
	// The film a line is about, and the playback of it, by its number, never its
	// token: every line about a playback carries both (the logging audit of 2026-12-01, C1).
	logKeyFileID     = "fileId"
	logKeyPlaybackID = "playbackId"
	// The browser's own words for itself (ClientFacts).
	logKeyUserAgent = "userAgent"
	// A Watch Together session and its member, which a join's and a device's lines name.
	logKeySessionID = "sessionId"
	logKeyMemberID  = "memberId"
)

// isLiveHello is whether a device's first message opens a live connection rather than a session's.
func isLiveHello(first json.RawMessage) bool {
	var hello struct {
		Type    live.MessageType `json:"type"`
		Channel string           `json:"channel"`
	}
	if strictjson.Unmarshal(first, &hello) != nil {
		return false
	}
	return hello.Type == live.MessageHello && hello.Channel == live.ChannelLive
}

// serveLiveSocket is a device's live connection, after its hello: registered while it lasts, in front
// or behind as its tab says (D338 §2), its person's connected devices and any cast handed to it
// written to it, its pings answered, until either end closes or it stays silent past the silence
// limit. A sign-in of no device is refused, as one that cannot be cast to (§2).
func (server *Server) serveLiveSocket(
	ctx context.Context, connection togetherSocket, dependencies *Dependencies, first json.RawMessage,
	request *http.Request,
) {
	hello, isHello := server.readLiveHello(ctx, connection, first)
	if !isHello {
		return
	}
	principal, err := dependencies.Auth.Authenticate(ctx, hello.SessionToken)
	if err != nil {
		server.noteSessionRefused(ctx, hello.SessionToken, err)
		status, code, why := websocket.StatusPolicyViolation, CodeAuthRequired, "sign in first"
		if !errors.Is(err, auth.ErrNotAuthenticated) {
			server.logger.ErrorContext(ctx, "live: a device's sign-in could not be checked",
				slogx.EventKey, "liveSignInCheckFailed", "err", err)
			status, code = websocket.StatusInternalError, CodeInternal
			why = "the sign-in could not be checked; try again"
		}
		endLiveSocket(ctx, connection, status, code, why)
		return
	}
	if principal.DeviceID == 0 {
		endLiveSocket(ctx, connection, websocket.StatusPolicyViolation, CodeForbidden, "this sign-in has no device")
		return
	}
	server.noteDeviceSeen(ctx, dependencies, principal) // a page may reach the core by this alone a while
	if principal.IsGuestReceiver() && !dependencies.Live.IsGuest(principal.UserID, principal.DeviceID) {
		// Its cast ended, or none started in time: it is no one's target (D465 §1).
		endLiveSocket(ctx, connection, websocket.StatusPolicyViolation, CodeAuthRequired, "sign in first")
		return
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	outbox := make(chan live.Outbound, outboxSize)
	var closing sync.Once
	send := func(message live.Outbound) {
		select {
		case outbox <- message:
		default:
			closing.Do(cancel) // too far behind: it reads nothing
		}
	}
	send(liveWelcome(dependencies.Installation.Version)) // the hello's answer, before what the connection says
	registered := dependencies.Live.Connect(
		principal.UserID, principal.DeviceID, principal.SessionKey, !hello.IsBehind, send,
	)
	device := []any{
		logKeyUserID, principal.UserID, logKeyDeviceID, principal.DeviceID, "clientScript", claimOf(hello.ClientScript),
		nameKey, claimOf(hello.Name), releaseKey, claimOf(hello.Release),
	}
	server.handOwnSession(ctx, dependencies, principal, send)
	server.logger.DebugContext(ctx, "live: a device connected",
		append([]any{slogx.EventKey, "liveDeviceConnected"}, append(device, slogx.UserAgent(request))...)...)
	written := make(chan struct{})
	guard.Go(ctx, server.logger, "liveWriter", func() {
		defer close(written)
		defer cancel() // a writer that panicked ends the connection, which nothing would be written to
		writeLive(ctx, connection, outbox, cancel)
	})
	heard := liveHearing{
		showFront: func(isInFront bool) { dependencies.Live.ShowFront(registered, isInFront) },
		unknownType: func(kind live.MessageType) {
			server.logger.DebugContext(ctx, "live: a device sent a message of a type this server does not know",
				append(device, slogx.EventKey, "liveUnknownType", "type", string(kind))...)
		},
		unknownKey: onceFor(func(key string) {
			server.logger.InfoContext(ctx, "live: a device sent a key the live protocol does not have",
				append(device, slogx.EventKey, "liveUnknownKey", "err", "the key "+strconv.QuoteToASCII(key))...)
		}),
	}
	ended := readLive(ctx, connection, send, heard, time.Duration(server.togetherSilence.Load()), server.logger)
	dependencies.Live.Disconnect(registered) // nothing is sent to it after this
	server.logger.DebugContext(ctx, "live: a device disconnected",
		append([]any{slogx.EventKey, "liveDeviceDisconnected"}, append(device, "why", ended.Error())...)...)
	close(outbox)
	<-written
}

// endLiveSocket ends a live connection with the error it ends for (D675 §8): the ending error first, then
// the close of status, whose reason is the error's code.
func endLiveSocket(ctx context.Context, connection togetherSocket, status websocket.StatusCode, code Code, why string) {
	_ = connection.writeJSON(ctx, live.Ending(string(code), why)) //nolint:errcheck // closing after it either way
	_ = connection.closeWith(status, string(code))                //nolint:errcheck // closing
}

// readLiveHello reads a device's hello knowing every key, or closes the connection and says it is
// none: a hello with a key no live message has is refused naming it first, and so registered nowhere
// (D673 §2).
func (server *Server) readLiveHello(
	ctx context.Context, connection togetherSocket, first json.RawMessage,
) (live.Inbound, bool) {
	if said, isOutside := versionOutside(first); isOutside {
		// Of another release's client, refused before the rest of its hello is read, as a Watch
		// Together hello is (D675 §4, §7); one that says none is of a release before the live hello
		// said one (D673 §1).
		server.logger.InfoContext(ctx, "live: a device spoke another version of the protocol",
			append([]any{slogx.EventKey, "liveVersionMismatch"}, said...)...)
		endLiveSocket(ctx, connection, websocket.StatusPolicyViolation, CodeVersionMismatch, versionMismatchMessage)
		return live.Inbound{}, false
	}
	var hello live.Inbound
	err := strictjson.UnmarshalKnownKeys(first, &hello)
	if unknown, isUnknown := errors.AsType[*strictjson.UnknownKeyError](err); isUnknown {
		server.logger.InfoContext(ctx, "live: a device sent a key the live protocol does not have",
			slogx.EventKey, "liveUnknownKey", "err", err)
		ending := live.Ending(string(CodeUnknownKey), "the hello has a key the live protocol does not have")
		ending.Key = unknown.Key
		// Closing after it either way.
		_ = connection.writeJSON(ctx, ending)                                             //nolint:errcheck // see above
		_ = connection.closeWith(websocket.StatusPolicyViolation, string(CodeUnknownKey)) //nolint:errcheck // closing
		return live.Inbound{}, false
	}
	if err != nil {
		endLiveSocket(ctx, connection, websocket.StatusPolicyViolation, codeSocketOutOfTurn, "say hello first")
		return live.Inbound{}, false
	}
	return hello, true
}

// liveHearing is what readLive passes on of a device's messages: each move of its tab, to the front
// or behind (D338 §2); a message of a type it does not know, from a page of another build; and a key
// it does not know, which it has answered with its refusal (D673).
type liveHearing struct {
	showFront   func(isInFront bool)
	unknownType func(live.MessageType)
	unknownKey  func(key string)
}

// onceFor is heard called for the first key alone: a connection's first refusal is logged, not each.
func onceFor(heard func(key string)) func(key string) {
	isHeard := false
	return func(key string) {
		if !isHeard {
			isHeard = true
			heard(key)
		}
	}
}

// readLive answers each ping the device sends and passes on the rest as heard says, until the socket
// or ctx ends or the device sends nothing for silence, and says why it ended. A message of a type it
// does not know is only passed on: the live protocol refuses no type. One of a type it knows with a
// key no live message has is answered rejected, unknownKey, naming the key, and nothing in it is acted
// on (D673 §1). The server's own types, sent back, are ignored. Each message is a unit of work of its
// own: one whose handling panics is logged to logger and dropped, and the next is read.
func readLive(
	ctx context.Context, connection togetherSocket, send live.Sender, heard liveHearing, silence time.Duration,
	logger *slog.Logger,
) error {
	for {
		var raw json.RawMessage
		readContext, cancel := context.WithTimeoutCause(ctx, silence, errSilent)
		err := connection.readJSON(readContext, &raw)
		isSilent := errors.Is(context.Cause(readContext), errSilent)
		cancel()
		if isSilent {
			return fmt.Errorf("sent nothing for %s: %w", silence, errSilent)
		}
		if err != nil {
			return err
		}
		message, unknownKey, err := liveInboundOf(raw)
		if err != nil {
			return err
		}
		guard.Run(ctx, logger, "liveMessage", func() { hearLive(message, unknownKey, send, heard) })
	}
}

// hearLive acts on one of a device's live messages, as readLive says.
func hearLive(message live.Inbound, unknownKey string, send live.Sender, heard liveHearing) {
	switch {
	case !message.Type.IsKnown():
		heard.unknownType(message.Type)
	case unknownKey != "":
		send(live.UnknownKeyRefusal(unknownKey)) // acting on nothing in it
		heard.unknownKey(unknownKey)
	case message.Type == live.MessagePing:
		send(live.Outbound{Type: live.MessagePong, TMono: message.TMono})
	case message.Type == live.MessageFront:
		heard.showFront(!message.IsBehind)
	default:
		// The server's own messages, never a page's: a cast's sending (D364; VQ90) and a removed
		// device's signing out (VQ87) among them, and a Watch Together part's change.
	}
}

// liveInboundOf is a device's live message, decoded with every key known (D673), and the first key no
// live message has, "" for none, where it has one; a message of a type the core does not know is
// decoded as before, its keys unchecked, since a type of another build has keys of its own (§3). An
// error is a message that is no message at all.
func liveInboundOf(raw json.RawMessage) (live.Inbound, string, error) {
	var message live.Inbound
	err := strictjson.UnmarshalKnownKeys(raw, &message)
	unknown, isUnknown := errors.AsType[*strictjson.UnknownKeyError](err)
	if !isUnknown {
		if err != nil {
			return message, "", fmt.Errorf("a message that is no live message: %w", err)
		}
		if message.ProtocolVersion != 0 {
			return message, laterVersionKey, nil // the hello alone says the version (D675 §4)
		}
		return message, "", nil
	}
	if err := strictjson.Unmarshal(raw, &message); err != nil {
		return message, "", fmt.Errorf("a message that is no live message: %w", err)
	}
	if !message.Type.IsKnown() {
		return message, "", nil
	}
	return live.Inbound{Type: message.Type}, unknown.Key, nil
}

// writeLive writes the registry's messages to the device until the outbox closes. Once it has written
// that the device's sign-in ended, it ends the connection: the session it was opened by is over, and
// a socket left open would go on telling a signed-out page its person's devices and casts (D621).
func writeLive(ctx context.Context, connection togetherSocket, outbox <-chan live.Outbound, cancel context.CancelFunc) {
	for message := range outbox {
		if err := connection.writeJSON(ctx, message); err != nil {
			cancel()
		}
		if message.Type == live.MessageSignedOut {
			cancel()
		}
	}
}

// handOwnSession opens the signed-in device's own play session, or finds it again by its id, and
// hands the connection a credential for it (D771 §1, §8; D829 §1); a Google Cast guest receiver has
// none (D829 §2). One that cannot be opened is logged, and the connection goes on without it.
func (server *Server) handOwnSession(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, send func(live.Outbound),
) {
	if principal.IsGuestReceiver() {
		return
	}
	opened, err := dependencies.Together.OpenOwn(ctx,
		together.Person{UserID: principal.UserID, Name: principal.Name}, principal.DeviceID)
	if errors.Is(err, together.ErrOwnSuspended) { // its tabs play alone while it is in another's (D842 §2)
		server.logger.InfoContext(ctx, "live: a device's own session is suspended, the device in another's",
			slogx.EventKey, "ownSessionSuspended", logKeyUserID, principal.UserID, logKeyDeviceID, principal.DeviceID)
		return
	}
	if err != nil {
		server.logger.ErrorContext(ctx, "live: a device's own session could not be opened",
			slogx.EventKey, "ownSessionOpenFailed", logKeyUserID, principal.UserID,
			logKeyDeviceID, principal.DeviceID, "err", err)
		return
	}
	send(live.Outbound{Type: live.MessageOwnSession, OwnSession: &live.OwnSession{
		SessionID: opened.SessionID, MembershipCredential: opened.MembershipCredential,
	}})
}
