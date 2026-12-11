// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// wantEnded asserts a socket's next message is an ending error of code, and the close after it has
// status and the code as its reason (D675 §8).
func wantEnded(t *testing.T, connection *websocket.Conn, status websocket.StatusCode, code api.Code) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	var ending together.Outbound
	if err := wsjson.Read(ctx, connection, &ending); err != nil {
		t.Fatalf("no ending error came before the close: %v", err)
	}
	if !ending.IsEnding() || ending.ErrorCode() != string(code) || ending.Error.Message == "" {
		t.Errorf("the last message was %+v; want an ending error, code %s, with a message", ending, code)
	}
	var after anyMessage
	err := wsjson.Read(ctx, connection, &after)
	var closed websocket.CloseError
	if !errors.As(err, &closed) || closed.Code != status || closed.Reason != string(code) {
		t.Errorf("after the ending error the socket said %v; want it closed %d, reason %s", err, status, code)
	}
}

// anyMessage is any message read after an ending error, which must be none.
type anyMessage = map[string]any

// A first message that is no hello ends the socket invalidRequest, said before its close (D675 §8).
func TestSocketError_NoHelloFirstEndsInvalidRequest(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	device := harness.dialSocket(t)
	device.sendRaw(map[string]any{"type": "ping", "tMono": 1})
	wantEnded(t, device.connection, websocket.StatusPolicyViolation, api.CodeInvalidRequest)
}

// A hello naming no session ends the socket notFound, said before its close (D675 §8).
func TestSocketError_AHelloOfNoSessionEndsNotFound(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	device := harness.dialSocket(t)
	device.sendRaw(map[string]any{
		"protocolVersion": api.ProtocolVersion, "type": "hello", "channel": "together",
		"credential": "none", "role": "video",
	})
	wantEnded(t, device.connection, websocket.StatusPolicyViolation, api.CodeNotFound)
}

// A hello of another version ends the socket versionMismatch, the close's reason its code (D675 §8).
func TestSocketError_AHelloOfAnotherVersionEndsVersionMismatch(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	device := harness.dialSocket(t)
	device.sendRaw(map[string]any{
		"protocolVersion": api.OldestProtocolVersion - 1, "type": "hello", "channel": "together",
		"credential": "any", "role": "video",
	})
	wantEnded(t, device.connection, websocket.StatusPolicyViolation, api.CodeVersionMismatch)
}

// A message after the hello that says a version is refused for the key, unknownKey naming protocolVersion, and the
// connection goes on: a socket's version is its hello's, and no later message says one (D675 §4).
func TestSocketError_AVersionAfterTheHelloIsAnUnknownKeyThatDoesNotEnd(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	host := harness.dialTogetherSignedIn(t, opened.Body.MembershipCredential, admin)
	host.awaitWelcome()
	host.send(together.Inbound{ProtocolVersion: api.ProtocolVersion, Type: together.MessagePing, TMono: 1})
	for {
		var message together.Outbound
		ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
		err := wsjson.Read(ctx, host.connection, &message)
		cancel()
		if err != nil {
			t.Fatalf("closed before its refusal: %v", err)
		}
		if message.Type == together.MessageError {
			if message.IsEnding() || message.ErrorCode() != string(api.CodeUnknownKey) ||
				message.Key != "protocolVersion" {
				t.Fatalf("answered %+v; want an error that does not end, unknownKey, naming protocolVersion", message)
			}
			break
		}
	}
	host.send(together.Inbound{Type: together.MessagePing, TMono: 2})
	var after together.Outbound
	if err := wsjson.Read(t.Context(), host.connection, &after); err != nil || after.Type != together.MessagePong {
		t.Errorf("after the refusal the socket said %+v (%v); want the next ping answered", after, err)
	}
}

// A message with an unknown key from a device attached is refused, the connection going on: an error
// that does not end, naming the key (D670, D675 §8).
func TestSocketError_AnUnknownKeyAfterTheHelloIsARefusalThatDoesNotEnd(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	host := harness.dialTogetherSignedIn(t, opened.Body.MembershipCredential, admin)
	host.awaitWelcome()
	host.sendRaw(map[string]any{"type": "ping", "tMono": 1, "tMonoo": 2})
	refused := host.awaitRejected()
	if refused.EndsConnection == nil || *refused.EndsConnection || refused.Error == nil || refused.Error.Message == "" {
		t.Errorf("answered %+v; want an error saying it does not end, with a message", refused)
	}
}

// A live hello signed in by no one ends the socket authRequired, said before its close (D675 §8).
func TestSocketError_ALiveHelloSignedInByNoOneEndsAuthRequired(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	device := harness.dialLiveSaying(t, map[string]any{
		"protocolVersion": api.ProtocolVersion, "type": "hello", "channel": live.ChannelLive,
		"sessionToken": "no-such-token",
	})
	wantEnded(t, device.connection, websocket.StatusPolicyViolation, api.CodeAuthRequired)
}

// A live hello with an unknown key ends the socket unknownKey, naming it, the close's reason the code
// (D673 §2, D675 §8).
func TestSocketError_ALiveHelloWithAnUnknownKeyEndsUnknownKey(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	token := harness.createAdminAndSignIn(t)
	device := harness.dialLiveSaying(t, map[string]any{
		"protocolVersion": api.ProtocolVersion, "type": "hello", "channel": live.ChannelLive, "sessionToken": token,
		"isInFrontt": true,
	})
	wantEnded(t, device.connection, websocket.StatusPolicyViolation, api.CodeUnknownKey)
}

// The two codes only the sockets send are of the API's one set, which its document names (D675 §8).
func TestSocketError_TheSocketsCodesAreTheAPIs(t *testing.T) {
	t.Parallel()
	for _, code := range []api.Code{api.CodeVersionMismatch, api.CodeUnknownKey} {
		found := false
		for _, each := range api.Codes() {
			found = found || each == code
		}
		if !found {
			t.Errorf("%s is not of the API's codes %v", code, api.Codes())
		}
	}
}
