// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"github.com/kstenerud/orpheum/internal/core/together"
)

// sendRaw sends a message as its keys say, whatever together.Inbound has.
func (opened socket) sendRaw(message map[string]any) {
	opened.t.Helper()
	ctx, cancel := context.WithTimeout(opened.t.Context(), 5*time.Second)
	defer cancel()
	if err := wsjson.Write(ctx, opened.connection, message); err != nil {
		opened.t.Fatal(err)
	}
}

// awaitPong reads until a pong, failing on a refusal first.
func (opened socket) awaitPong() {
	opened.t.Helper()
	ctx, cancel := context.WithTimeout(opened.t.Context(), 5*time.Second)
	defer cancel()
	for {
		var message together.Outbound
		if err := wsjson.Read(ctx, opened.connection, &message); err != nil {
			opened.t.Fatalf("no pong: %v", err)
		}
		if message.Type == together.MessageError {
			opened.t.Fatalf("refused %+v; want a pong", message)
		}
		if message.Type == together.MessagePong {
			return
		}
	}
}

// A message from an attached device with a key no message has is refused, unknownKey, naming the
// key, in the core's version, and nothing in it is acted on: a ping with a misspelt key gets no
// pong (D670). The device stays attached: its next message, of known keys, is heard.
func TestTogether_AMessageWithAnUnknownKeyIsRefusedNamingItAndActedOnNot(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	host := harness.dialTogetherSignedIn(t, opened.Body.MembershipCredential, admin)
	host.awaitWelcome()
	host.sendRaw(map[string]any{"v": together.ProtocolVersion, "type": "ping", "tMono": 1, "tMonoo": 2})
	refused := host.awaitRejected()
	if refused.ErrorCode() != readTogetherClient(t).UnknownKeyCode || refused.Key != "tMonoo" ||
		refused.V != together.ProtocolVersion {
		t.Errorf("the ping with an unknown key was answered %+v; want rejected, unknownKey, naming tMonoo, in %d",
			refused, together.ProtocolVersion)
	}
	harness.logs.AwaitEvent(t, "unknownKey")
	host.send(together.Inbound{V: together.ProtocolVersion, Type: together.MessagePing, TMono: 3})
	host.awaitPong()
}

// A message of another version with a key this version does not have is refused for its version,
// as another version's keys are other keys.
func TestTogether_AnUnknownKeyOfAnotherVersionIsRefusedForTheVersion(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	host := harness.dialTogetherSignedIn(t, opened.Body.MembershipCredential, admin)
	host.awaitWelcome()
	host.sendRaw(map[string]any{"v": together.ProtocolVersion + 1, "type": "ping", "tMono": 1, "addedLater": true})
	if refused := host.awaitRejected(); refused.ErrorCode() != "versionMismatch" {
		t.Errorf("answered %+v; want rejected, versionMismatch", refused)
	}
}

// A hello with a key no message has is refused, unknownKey, naming the key, and the socket closed:
// the device is attached to nothing (D670).
func TestTogether_AHelloWithAnUnknownKeyIsRefusedAndAttachesNothing(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	device := harness.dialSocket(t)
	device.sendRaw(map[string]any{
		"v": together.ProtocolVersion, "type": "hello", "channel": "together",
		"credential": opened.Body.MembershipCredential, "role": "video", "canSetRat": true,
	})
	if refused := device.awaitRejected(); refused.ErrorCode() != "unknownKey" || refused.Key != "canSetRat" {
		t.Errorf("the hello was answered %+v; want rejected, unknownKey, naming canSetRat", refused)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	var after together.Outbound
	err := wsjson.Read(ctx, device.connection, &after)
	if status := websocket.CloseStatus(err); status != websocket.StatusPolicyViolation {
		t.Errorf("after the refusal the socket said %+v (%v), status %d; want it closed 1008", after, err, status)
	}
	harness.logs.AwaitEvent(t, "unknownKey")
	if logged := harness.logs.String(); strings.Contains(logged, "deviceConnected") {
		t.Errorf("a device connected by a hello with an unknown key:\n%s", logged)
	}
}
