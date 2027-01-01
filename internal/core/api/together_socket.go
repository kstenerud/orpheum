// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/textindex"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/platform/chars"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/guard"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// socketPath is the socket's path, one per device, whose first message names its channel, live or
// together (D416 §11, D425 §3).
const socketPath = Prefix + "/socket"

// channelTogether is the channel a session's hello names. A hello naming none, as a client of the
// release before D425 said it, is refused: the one release it was kept for has passed (D425 §3).
const channelTogether = "together"

// helloWait is how long a device has to say hello once its socket is open: a second's work on any
// network, with room for a slow phone.
const helloWait = 10 * time.Second

// maxTogetherMessageBytes bounds one message a device sends, against abuse: a playback at every
// bound the hub holds it to, its texts counted in characters, four bytes each at most, is under a
// kilobyte since it lists no tracks (D905 §1), and fits a data channel's 64 KiB too
// (TestTogetherMessage_APlaybackAtEveryBoundFitsInOneChannelMessage); voice signalling's
// SDP is a few kilobytes. A message past it closes the device's connection.
const maxTogetherMessageBytes = 256 << 10

// clientPingEvery is how often a device pings while it is attached: the web client's pingEveryMs
// (web/packages/sdk/src/together-connection.ts), which TestTogether_TheSilenceLimitIsThreeOfTheClientsPings
// holds equal.
const clientPingEvery = 15 * time.Second

// silenceLimit is how long a device may send nothing before it is taken for gone: three missed pings.
// A connection cut without a close, as a phone's on an airport's network, otherwise stays attached
// until the operating system gives up on it, many minutes later (staging, 2026-10-06).
const silenceLimit = 3 * clientPingEvery

// liveSilenceLimit is how long a device's live (presence) socket may send nothing before the device is
// taken for gone: five pings, more than a minute, as a hidden tab's timers run about once a minute in
// Chrome and three pings dropped it every few minutes (D889 §2; idiosyncrasies.md).
const liveSilenceLimit = 5 * clientPingEvery

// errSilent is the cause a read's context ends with when the device stayed silent.
var errSilent = errors.New("the device stayed silent")

// outboxSize is how many messages a device may fall behind by before it is closed: a group change
// and a roster each tick at most, so a device this far behind is not reading at all.
const outboxSize = 64

// outboxSender is how the hub sends to one device: into its outbox, or, when the outbox is full,
// closing it once, said with whose device it was so a member's "it dropped me" can be found (the
// logging drill of 2026-12-01).
func (server *Server) outboxSender(
	ctx context.Context, outbox chan<- together.Outbound, whose *atomic.Pointer[[]any], cancel context.CancelFunc,
) func(together.Outbound) {
	var closing sync.Once
	return func(message together.Outbound) {
		select {
		case outbox <- message:
		default:
			closing.Do(func() { // too far behind: it reads nothing
				attributes := []any{slogx.EventKey, "deviceFellBehind"}
				if device := whose.Load(); device != nil {
					attributes = append(attributes, *device...)
				}
				server.logger.WarnContext(ctx, "watch together: a device fell too far behind; closing it",
					attributes...)
				cancel()
			})
		}
	}
}

// serveTogetherSocket is the session WebSocket (cut-a §5.1): the device says hello with its
// membership's credential, and a signed-in person's session token when it has one (D243 §2), never
// in the URL (D154); then its messages go to the hub and the hub's to it, until either end closes.
func (server *Server) serveTogetherSocket(writer http.ResponseWriter, request *http.Request) {
	dependencies, notReady := server.dependenciesOrNotReady()
	if notReady != nil {
		// migrating, as every operation asked before the server is ready answers (D675 §8).
		writeErrorAnswer(writer, notReady)
		return
	}
	connection, err := acceptTogetherSocket(writer, request, server.clientOriginOf(), server.loaderOriginOf())
	if err != nil {
		return // the refusal is answered
	}
	defer func() { _ = connection.closeNow() }() //nolint:errcheck // closing what may be closed
	ctx, cancel := context.WithCancel(request.Context())
	defer cancel()
	hello, isSession := server.sessionHello(ctx, connection, dependencies, request)
	if !isSession {
		return
	}
	signedIn, isGuestReceiver, err := signedInBy(ctx, dependencies, hello.SessionToken, true)
	if err != nil {
		// Could not be checked: the server's failure, and the device comes again (the M4 closing audit).
		server.logger.ErrorContext(ctx, "watch together: a device's sign-in could not be checked",
			slogx.EventKey, "signInUncheckable",
			"err", err)
		endTogetherSocket(ctx, connection, websocket.StatusInternalError, CodeInternal,
			"the sign-in could not be checked; try again")
		return
	}
	outbox := make(chan together.Outbound, outboxSize)
	var whose atomic.Pointer[[]any] // the device's ids once attached; the hub may send before
	toOutbox := server.outboxSender(ctx, outbox, &whose, cancel)
	release := dependencies.Installation.Version
	send := func(message together.Outbound) { toOutbox(togetherWelcomed(message, release)) }
	attachment, isAttached := server.attachDevice(ctx, connection, dependencies, hello, signedIn, send)
	if !isAttached {
		return
	}
	device := append([]any{
		logKeySessionID, attachment.SessionID, logKeyMemberID, attachment.MemberID,
		"memberDeviceId", attachment.DeviceID, "role", string(hello.Role), "clientScript", claimOf(hello.ClientScript),
		nameKey, claimOf(hello.Name), releaseKey, claimOf(hello.Release), "isGuestReceiver", isGuestReceiver,
	}, signedInAttributes(signedIn)...)
	whose.Store(&device)
	server.logger.InfoContext(ctx, "watch together: a device connected",
		append(device, slogx.EventKey, "deviceConnected", slogx.UserAgent(request))...)
	written := make(chan struct{})
	guard.Go(ctx, server.logger, "togetherWriter", func() {
		defer close(written)
		defer cancel() // a writer that panicked ends the connection, which nothing would be written to
		writeOutbox(ctx, connection, outbox, cancel)
	})
	ended := server.readInto(ctx, connection, dependencies.Together, attachment, send,
		time.Duration(server.togetherSilence.Load()))
	gone := together.GoneClosed
	switch {
	case errors.Is(ended, errSilent):
		gone = together.GoneSilent
	case isGuestReceiver && websocket.CloseStatus(ended) == websocket.StatusGoingAway:
		// Its page shut down and said so (1001, going away), as Chrome's own Stop leaves it: its cast
		// ends now, where a connection lost with no close frame waits out the hub's CastSilentAfter
		// (D826 §1). A close the page's script makes, giving up on a socket it heard nothing on, says
		// no status, and waits too: that socket may be alive and only slow.
		gone = together.GoneShut
	}
	dependencies.Together.Detach(ctx, attachment, gone) // nothing is sent to it after this
	server.logger.InfoContext(ctx, "watch together: a device disconnected",
		append(device, slogx.EventKey, "deviceDisconnected", "why", ended.Error())...)
	close(outbox)
	<-written
}

// attachDevice attaches the device that said hello, welcomed with how to follow its group as the
// settings say now; when it cannot, it closes the socket saying why and reports false, a cast that
// just ended sending first the end its devices were sent.
func (server *Server) attachDevice(
	ctx context.Context, connection togetherSocket, dependencies *Dependencies, hello together.Inbound,
	signedIn *together.SignedIn, send together.Sender,
) (together.Attachment, bool) {
	tuning, err := server.togetherTuning(ctx, dependencies)
	if err != nil {
		endTogetherSocket(ctx, connection, websocket.StatusInternalError, CodeInternal,
			"the settings could not be read")
		return together.Attachment{}, false
	}
	attachment, err := dependencies.Together.Attach(ctx, hello, signedIn, tuning, send)
	if err != nil {
		server.logger.InfoContext(ctx, "watch together: a device's hello named no session or member",
			slogx.EventKey, "togetherHelloUnmatched",
			"role", string(hello.Role), "err", err)
		if castEnded, isCastEnded := errors.AsType[*together.CastEndedError](err); isCastEnded {
			// Told why, as its devices attached were: a remote opened as the cast ended says the
			// receiver took control back, not only that it is over (the browser tier, 2026-10-29).
			ended := together.Outbound{
				Type: together.MessageEnded, Reason: castEnded.Reason,
			}
			_ = connection.writeJSON(ctx, ended) //nolint:errcheck // closing after it either way
		}
		endTogetherSocket(ctx, connection, websocket.StatusPolicyViolation, CodeNotFound, "no such session")
		return together.Attachment{}, false
	}
	return attachment, true
}

// togetherTuning is how a device follows its group, as the settings say now (D250 §1).
func (server *Server) togetherTuning(ctx context.Context, dependencies *Dependencies) (together.Tuning, error) {
	var tuning together.Tuning
	for _, read := range []struct {
		key  settings.Key
		into *int64
	}{
		{settings.TogetherDriftLeftAloneMs, &tuning.LeaveDriftUpToMs},
		{settings.TogetherNudgeMostPercent, &tuning.NudgeMostPercent},
		{settings.TogetherSeekDriftBeyondMs, &tuning.SeekDriftBeyondMs},
		{settings.TogetherSeekOnlyDriftLeftAloneMs, &tuning.SeekOnlyLeaveDriftUpToMs},
		{settings.TogetherReceiverDriftLeftAloneMs, &tuning.ReceiverLeaveDriftUpToMs},
		{settings.TogetherSnapSeeksBeyondMs, &tuning.SnapSeeksBeyondMs},
		{settings.TogetherCatchUpBufferPercent, &tuning.CatchUpBufferPercent},
		{settings.TogetherSettleAfterChangeMs, &tuning.SettleAfterChangeMs},
	} {
		value, err := dependencies.Settings.Int(ctx, read.key)
		if err != nil {
			return together.Tuning{}, server.settingsError(ctx, "read "+string(read.key), err)
		}
		*read.into = value
	}
	for _, read := range []struct {
		key  settings.Key
		into *bool
	}{
		{settings.ShouldTogetherNudgeKeepPitch, &tuning.ShouldNudgeKeepPitch},
		{settings.ShouldTogetherVoiceCancelEcho, &tuning.ShouldCancelMicrophoneEcho},
		{settings.ShouldTogetherVoiceBrowserLevelMicrophone, &tuning.ShouldBrowserLevelMicrophone},
	} {
		value, err := dependencies.Settings.Bool(ctx, read.key)
		if err != nil {
			return together.Tuning{}, server.settingsError(ctx, "read "+string(read.key), err)
		}
		*read.into = value
	}
	return tuning, nil
}

// sessionHello reads a device's first message: a session's hello, which it returns; else, having
// served the live connection a live hello opens, or closed the socket, false: refused (1008) for a
// first message that is no hello, to try again (1013) for none in time.
func (server *Server) sessionHello(
	ctx context.Context, connection togetherSocket, dependencies *Dependencies, request *http.Request,
) (together.Inbound, bool) {
	first, err := readFirst(ctx, connection)
	if err != nil {
		// No hello within helloWait, or the connection failed: no refusal, which ends a device's page
		// for good, but a close the device answers by connecting again (principles §28: a slow phone's
		// late hello must not end its live connection or its session until a reload).
		endTogetherSocket(ctx, connection, websocket.StatusTryAgainLater, codeSocketOutOfTurn, "no hello in time")
		return together.Inbound{}, false
	}
	if isLiveHello(first) {
		server.serveLiveSocket(ctx, connection, dependencies, first, request)
		return together.Inbound{}, false
	}
	if said, isOutside := versionOutside(first); isOutside {
		// A page of another client: refused before its hello is read, as its fields may mean other
		// things, and attached to nothing; its page reloads for the client the core serves. A hello
		// that says none is of a release whose every message said its own (D675 §4).
		server.logger.InfoContext(ctx, "watch together: a device spoke another version of the protocol",
			append([]any{slogx.EventKey, "versionMismatch"}, said...)...)
		endTogetherSocket(ctx, connection, websocket.StatusPolicyViolation, CodeVersionMismatch,
			versionMismatchMessage)
		return together.Inbound{}, false
	}
	hello, err := togetherHelloOf(first)
	if unknown, isUnknown := errors.AsType[*strictjson.UnknownKeyError](err); isUnknown {
		// A hello with a key no message has: refused naming it, and attached to nothing (D670).
		server.logger.InfoContext(ctx, "watch together: a device sent a key the protocol does not have",
			slogx.EventKey, "unknownKey", "err", err)
		ending := together.Ending(string(CodeUnknownKey), "the hello has a key the protocol does not have")
		ending.Key = unknown.Key
		// Closing after it either way.
		_ = connection.writeJSON(ctx, ending)                                             //nolint:errcheck // see above
		_ = connection.closeWith(websocket.StatusPolicyViolation, string(CodeUnknownKey)) //nolint:errcheck // closing
		return hello, false
	}
	if err != nil {
		endTogetherSocket(ctx, connection, websocket.StatusPolicyViolation, codeSocketOutOfTurn, "say hello first")
		return hello, false
	}
	return hello, true
}

// versionOutside is whether a hello, a JSON object, says a version the core does not speak, none
// included, and, where it does, what it said of itself for the log: its version, the core's range,
// and its name and release, capped (D675 §6, §10: the core logs its own refusal). A first message
// that is no hello, a JSON object or not, is refused as no hello.
func versionOutside(hello json.RawMessage) ([]any, bool) {
	var said struct {
		Type            string `json:"type"`
		ProtocolVersion int    `json:"protocolVersion"`
		Name            string `json:"name"`
		Release         string `json:"release"`
	}
	err := strictjson.Unmarshal(hello, &said)
	if err != nil || said.Type != "hello" || speaksProtocol(said.ProtocolVersion) {
		return nil, false
	}
	return []any{
		"protocolVersion", said.ProtocolVersion, "oldestSpoken", OldestProtocolVersion,
		"newestSpoken", ProtocolVersion,
		nameKey, claimOf(said.Name), releaseKey, claimOf(said.Release),
	}, true
}

// readFirst reads a device's first message, within helloWait: a session's hello, or a live one.
func readFirst(ctx context.Context, connection togetherSocket) (json.RawMessage, error) {
	helloContext, cancel := context.WithTimeout(ctx, helloWait)
	defer cancel()
	var first json.RawMessage
	if err := connection.readJSON(helloContext, &first); err != nil {
		return nil, err
	}
	return first, nil
}

// togetherHelloOf is a device's first message as a session's hello, which must carry a credential
// and no key the protocol does not have (a *strictjson.UnknownKeyError, D670).
func togetherHelloOf(first json.RawMessage) (together.Inbound, error) {
	var hello together.Inbound
	if err := strictjson.UnmarshalKnownKeys(first, &hello); err != nil {
		return hello, fmt.Errorf("the first message is not a message of the protocol: %w", err)
	}
	var channel struct {
		Channel string `json:"channel"`
	}
	if err := strictjson.Unmarshal(first, &channel); err != nil || channel.Channel != channelTogether {
		return hello, errors.New("the first message names no channel the socket serves")
	}
	if hello.Type != together.MessageHello || hello.Credential == "" {
		return hello, errors.New("the first message is not a hello with a credential")
	}
	return hello, nil
}

// readInto hands each message the device sends to the hub, until the socket or ctx ends or the
// device sends nothing for silence, and says why it ended: the close the device sent, the
// connection lost, its silence, or the server closing it. A message with a key no message has, the
// version among them, is answered by send with its refusal, and goes no further (inboundOf); the
// first unknown key of a connection is logged.
func (server *Server) readInto(
	ctx context.Context, connection togetherSocket, hub *together.Hub, attachment together.Attachment,
	send together.Sender, silence time.Duration,
) error {
	isUnknownKeyLogged := false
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
		message, refusal, err := inboundOf(raw)
		if err != nil {
			return err
		}
		if refusal == nil {
			// One message is a unit of work of its own: one whose handling panics is dropped, logged,
			// and the next is read. The hub holds its lock by a defer, so a panic leaves it free.
			guard.Run(ctx, server.logger, "togetherMessage", func() { hub.Handle(ctx, attachment, message) })
			continue
		}
		send(*refusal) // acting on nothing in it
		if refusal.Key != "" && !isUnknownKeyLogged {
			isUnknownKeyLogged = true
			server.logger.InfoContext(ctx, "watch together: a device sent a key the protocol does not have",
				slogx.EventKey, "unknownKey",
				logKeySessionID, attachment.SessionID, logKeyMemberID, attachment.MemberID,
				"memberDeviceId", attachment.DeviceID, "err", "the key "+strconv.QuoteToASCII(refusal.Key))
		}
	}
}

// inboundOf is a device's message after its hello as the hub takes it, or else the refusal it is
// answered with, nothing in it acted on: a message with a key no message of the protocol has
// (together.UnknownKeyRefusal, D670), the version among them, which the hello alone says (D675 §4).
// An error is a message that is no message at all.
func inboundOf(raw json.RawMessage) (together.Inbound, *together.Outbound, error) {
	var message together.Inbound
	err := strictjson.UnmarshalKnownKeys(raw, &message)
	if unknown, isUnknown := errors.AsType[*strictjson.UnknownKeyError](err); isUnknown {
		refusal := together.UnknownKeyRefusal(unknown.Key)
		return message, &refusal, nil
	}
	if err != nil {
		return message, nil, fmt.Errorf("a message that is no message of the protocol: %w", err)
	}
	if message.ProtocolVersion != 0 {
		refusal := together.UnknownKeyRefusal(laterVersionKey)
		return message, &refusal, nil
	}
	return message, nil, nil
}

// endTogetherSocket ends a device's socket with the error it ends for (D675 §8): the ending error first,
// then the close of status, whose reason is the error's code.
func endTogetherSocket(
	ctx context.Context, connection togetherSocket, status websocket.StatusCode, code Code, why string,
) {
	_ = connection.writeJSON(ctx, together.Ending(string(code), why)) //nolint:errcheck // closing after it either way
	_ = connection.closeWith(status, string(code))                    //nolint:errcheck // closing
}

// writeOutbox writes the hub's messages to the device until the outbox closes; an ended session's
// last message, or an ending error, closes the socket after it.
func writeOutbox(
	ctx context.Context, connection togetherSocket, outbox <-chan together.Outbound, cancel context.CancelFunc,
) {
	for message := range outbox {
		if err := connection.writeJSON(ctx, message); err != nil {
			cancel()
			continue // drain, so the hub's sends never block
		}
		if message.Type == together.MessageEnded {
			_ = connection.closeWith(websocket.StatusNormalClosure, message.Reason) //nolint:errcheck // closing
			cancel()
		}
		if message.IsEnding() {
			// Refused for its version mid-connection: ended, the close's reason the error's code (D675 §8).
			_ = connection.closeWith(websocket.StatusPolicyViolation, message.ErrorCode()) //nolint:errcheck // closing
			cancel()
		}
	}
}

// togetherSocket is a device's connection to its session: a WebSocket, or a request over a WebRTC
// data channel that asked to become one (D273 §8), each message one JSON object.
type togetherSocket interface {
	readJSON(ctx context.Context, into any) error
	writeJSON(ctx context.Context, value any) error
	closeWith(code websocket.StatusCode, reason string) error
	closeNow() error
}

// acceptTogetherSocket accepts a device's connection: the message connection a request over a data
// channel asked to become, else a WebSocket from the core's own page, from the client the core's
// discovery serves, clientOrigin, or from a Cast receiver at its loader's, loaderOrigin (D467), never
// another (the discovery protocol's §3.4; discovery-core.md K10). A refusal is answered by the time
// it returns.
func acceptTogetherSocket(
	writer http.ResponseWriter, request *http.Request, clientOrigin, loaderOrigin string,
) (togetherSocket, error) {
	if conn, isChannel := rtcapi.MessageConnFrom(request.Context()); isChannel {
		if err := conn.Accept(); err != nil {
			return nil, err //nolint:wrapcheck // the channel's own words; nothing reads them
		}
		return channelSocket{conn: conn}, nil
	}
	options := &websocket.AcceptOptions{}
	for _, allowed := range []string{clientOrigin, loaderOrigin} {
		if origin, err := url.Parse(allowed); allowed != "" && err == nil && origin.Host != "" {
			options.OriginPatterns = append(options.OriginPatterns, origin.Host)
		}
	}
	connection, err := websocket.Accept(writer, request, options)
	if err != nil {
		return nil, err //nolint:wrapcheck // Accept has answered
	}
	connection.SetReadLimit(maxTogetherMessageBytes)
	return webSocket{conn: connection}, nil
}

// webSocket is a device's WebSocket.
type webSocket struct{ conn *websocket.Conn }

func (socket webSocket) readJSON(ctx context.Context, into any) error {
	return wsjson.Read(ctx, socket.conn, into) //nolint:wrapcheck // the socket's own words are the why
}

func (socket webSocket) writeJSON(ctx context.Context, value any) error {
	return wsjson.Write(ctx, socket.conn, value) //nolint:wrapcheck // the socket's own words
}

func (socket webSocket) closeWith(code websocket.StatusCode, reason string) error {
	return socket.conn.Close(code, reason) //nolint:wrapcheck // closing
}

func (socket webSocket) closeNow() error {
	return socket.conn.CloseNow() //nolint:wrapcheck // closing
}

// channelSocket is a device's connection over a data channel: a message is at most
// rtcapi.MaxMessageBytes, as maxTogetherMessageBytes holds a WebSocket's to.
type channelSocket struct{ conn *rtcapi.MessageConn }

func (socket channelSocket) readJSON(ctx context.Context, into any) error {
	message, err := socket.conn.Read(ctx)
	if err != nil {
		return err //nolint:wrapcheck // the channel's own words are the why
	}
	return strictjson.Unmarshal(message, into) //nolint:wrapcheck // not JSON: the device's fault, said as it is
}

func (socket channelSocket) writeJSON(ctx context.Context, value any) error {
	encoded, err := json.Marshal(value)
	if err != nil {
		return fmt.Errorf("encode a message: %w", err)
	}
	return socket.conn.Write(ctx, encoded) //nolint:wrapcheck // the channel's own words
}

func (socket channelSocket) closeWith(code websocket.StatusCode, reason string) error {
	return socket.conn.Close(int(code), reason) //nolint:wrapcheck // closing
}

func (socket channelSocket) closeNow() error {
	return socket.conn.CloseNow() //nolint:wrapcheck // closing
}

// claimMost is the most of what a hello claims of its device logged, in characters (D675 §6): its
// client script's name is some 20 characters, its name and release fewer, and anything longer is
// not one.
const claimMost = 64

// claimOf is what a hello claimed, its client script, its name or its release, as one line no longer
// than claimMost.
func claimOf(said string) string {
	return chars.First(textindex.Line(said), claimMost)
}
