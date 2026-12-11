// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/live"
)

// sendRaw sends a live message as its keys say, whatever live.Inbound has.
func (opened liveSocket) sendRaw(message map[string]any) {
	opened.t.Helper()
	ctx, cancel := context.WithTimeout(opened.t.Context(), 5*time.Second)
	defer cancel()
	if err := wsjson.Write(ctx, opened.connection, message); err != nil {
		opened.t.Fatal(err)
	}
}

// awaitRejected reads until a rejected message, failing on a pong first: the message refused was a
// ping, and its answer would be the core acting on it.
func (opened liveSocket) awaitRejected() live.Outbound {
	opened.t.Helper()
	ctx, cancel := context.WithTimeout(opened.t.Context(), 5*time.Second)
	defer cancel()
	for {
		var message live.Outbound
		if err := wsjson.Read(ctx, opened.connection, &message); err != nil {
			opened.t.Fatalf("no rejected message: %v", err)
		}
		if message.Type == live.MessagePong {
			opened.t.Fatalf("answered %+v; want the message refused", message)
		}
		if message.Type == live.MessageError {
			return message
		}
	}
}

// A live message with a key no live message has is refused, unknownKey (the code the web client
// answers a Watch Together key by), naming the key, and nothing in it is acted on: a ping with a
// misspelt key gets no pong (D673 §1). The first is logged at INFO. The connection goes on: its next
// ping, of known keys, is answered.
func TestLive_AMessageWithAnUnknownKeyIsRefusedNamingItAndActedOnNot(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	token := harness.createAdminAndSignIn(t)
	socket := harness.dialLive(t, token)
	socket.awaitConnected()
	socket.sendRaw(map[string]any{"type": "ping", "tMono": 7, "tMonoo": 8})
	refused := socket.awaitRejected()
	if refused.ErrorCode() != readTogetherClient(t).UnknownKeyCode || refused.Key != "tMonoo" {
		t.Errorf("the ping with an unknown key was answered %+v; want rejected, unknownKey, naming tMonoo", refused)
	}
	harness.logs.AwaitEvent(t, "liveUnknownKey", `"level":"INFO"`, `"userId":1`)
	socket.awaitConnected()
}

// A live hello with a key no live message has is refused, unknownKey, naming the key, and the socket
// closed (1008): the device is registered nowhere (D673 §2).
func TestLive_AHelloWithAnUnknownKeyIsRefusedAndRegistersNothing(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	token := harness.createAdminAndSignIn(t)
	device := harness.dialLiveSaying(t, map[string]any{
		"protocolVersion": api.ProtocolVersion, "type": "hello", "channel": "live", "sessionToken": token,
		"isInFrontt": true,
	})
	if refused := device.awaitRejected(); refused.ErrorCode() != "unknownKey" || refused.Key != "isInFrontt" {
		t.Errorf("the hello was answered %+v; want rejected, unknownKey, naming isInFrontt", refused)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	var after live.Outbound
	err := wsjson.Read(ctx, device.connection, &after)
	if status := websocket.CloseStatus(err); status != websocket.StatusPolicyViolation {
		t.Errorf("after the refusal the socket said %+v (%v), status %d; want it closed 1008", after, err, status)
	}
	harness.logs.AwaitEvent(t, "liveUnknownKey")
	if logged := harness.logs.String(); strings.Contains(logged, "liveDeviceConnected") {
		t.Errorf("a device connected by a hello with an unknown key:\n%s", logged)
	}
}

// A live message of a type the core does not know, carrying keys of its own, is logged as a type it
// does not know and not refused for its keys (D673 §3).
func TestLive_AMessageOfAnUnknownTypeIsNotRefusedForItsKeys(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	token := harness.createAdminAndSignIn(t)
	socket := harness.dialLive(t, token)
	socket.awaitConnected()
	socket.sendRaw(map[string]any{"type": "fromTheFuture", "addedLater": true})
	harness.logs.AwaitEvent(t, "liveUnknownType", `"type":"fromTheFuture"`)
	socket.awaitConnected()
	if logged := harness.logs.String(); strings.Contains(logged, "liveUnknownKey") {
		t.Errorf("a message of an unknown type was refused for its keys:\n%s", logged)
	}
}
