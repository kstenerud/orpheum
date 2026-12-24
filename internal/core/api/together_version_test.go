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
	"github.com/kstenerud/orpheum/internal/core/together"
)

// awaitRejected reads until the device is refused something, and returns the refusal; a pong
// first fails the test, as a ping acted on.
func (opened socket) awaitRejected() together.Outbound {
	opened.t.Helper()
	ctx, cancel := context.WithTimeout(opened.t.Context(), 5*time.Second)
	defer cancel()
	for {
		var message together.Outbound
		if err := wsjson.Read(ctx, opened.connection, &message); err != nil {
			opened.t.Fatalf("not refused: %v", err)
		}
		if message.Type == together.MessageError {
			return message
		}
		if message.Type == together.MessagePong || message.Type == together.MessageWelcome {
			opened.t.Fatalf("answered %+v; want the message refused, nothing in it acted on, attached to nothing",
				message)
		}
	}
}

// A hello of another version than the core's is refused, versionMismatch, and the socket closed:
// the device is attached to nothing, as a page left open across an update must not misread the
// session (a group's state was "Idle" in version 2), and reloads for the client the core serves.
func TestTogether_AHelloOfAnotherVersionIsRefusedAndAttachesNothing(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	old := harness.dialSocket(t)
	old.send(together.Inbound{
		ProtocolVersion: api.OldestProtocolVersion - 1, Type: together.MessageHello, Channel: "together",
		Credential: opened.Body.MembershipCredential, Role: together.RoleVideo,
	})
	refused := old.awaitRejected()
	if refused.ErrorCode() != "versionMismatch" || !refused.IsEnding() {
		t.Errorf("the hello was answered %+v; want rejected, versionMismatch, the connection ending", refused)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	var after together.Outbound
	err := wsjson.Read(ctx, old.connection, &after)
	if status := websocket.CloseStatus(err); status != websocket.StatusPolicyViolation {
		t.Errorf("after the refusal the socket said %+v (%v), status %d; want it closed 1008", after, err, status)
	}
	harness.logs.AwaitEvent(t, "versionMismatch")
	if logged := harness.logs.String(); strings.Contains(logged, "deviceConnected") {
		t.Errorf("a device connected by a hello of another version:\n%s", logged)
	}
}

// A hello that says no version is of a release before the one version (D675 §1), and refused,
// versionMismatch, before anything else in it is read.
func TestTogether_AHelloOfNoVersionIsRefusedVersionMismatch(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	old := harness.dialSocket(t)
	old.send(together.Inbound{
		Type: together.MessageHello, Channel: "together",
		Credential: opened.Body.MembershipCredential, Role: together.RoleVideo,
	})
	if refused := old.awaitRejected(); refused.ErrorCode() != "versionMismatch" {
		t.Errorf("the hello of no version was answered %+v; want rejected, versionMismatch", refused)
	}
}

// A page from before version 7 says its version as "v" (D675, renamed 2026-12-11): its hello is
// refused for its version, versionMismatch, not as a hello with a key the protocol lacks, so the page
// reloads for the client the core serves.
func TestTogether_AnOldPagesHelloSayingVIsRefusedForItsVersion(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	old := harness.dialSocket(t)
	old.sendRaw(map[string]any{
		"v": 4, "type": "hello", "channel": "together",
		"credential": opened.Body.MembershipCredential, "role": string(together.RoleVideo),
	})
	if refused := old.awaitRejected(); refused.ErrorCode() != "versionMismatch" || !refused.IsEnding() {
		t.Errorf("the old page's hello was answered %+v; want rejected, versionMismatch, the connection ending",
			refused)
	}
}

// A message after the hello that says a version is refused for the key, and nothing in it is acted
// on: a ping saying protocolVersion gets no pong (D675 §4: the hello alone says the version).
func TestTogether_AVersionAfterTheHelloIsRefusedAndActedOnNot(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	host := harness.dialTogetherSignedIn(t, opened.Body.MembershipCredential, admin)
	host.awaitWelcome()
	host.send(together.Inbound{ProtocolVersion: api.OldestProtocolVersion - 1, Type: together.MessagePing, TMono: 1})
	if refused := host.awaitRejected(); refused.ErrorCode() != "unknownKey" || refused.Key != "protocolVersion" {
		t.Errorf("the ping saying a version was answered %+v; want rejected, unknownKey, naming protocolVersion",
			refused)
	}
}

// The welcome answers the hello with the range of versions the core speaks, its name and its
// release (D675 §3, §6), for a client to say what it met.
func TestTogether_TheWelcomeSaysTheVersionsNameAndReleaseOfTheCore(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	dependencies, err := harness.server.ReadyDependencies()
	if err != nil {
		t.Fatal(err)
	}
	dependencies.Installation.Version = "v0.9.1-3-gabc"
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	host := harness.dialTogetherSignedIn(t, opened.Body.MembershipCredential, admin)
	welcome := host.awaitWelcome()
	if welcome.ProtocolVersions == nil || welcome.ProtocolVersions.From != api.OldestProtocolVersion ||
		welcome.ProtocolVersions.To != api.ProtocolVersion || welcome.Name != "orpheum-core" ||
		welcome.Release != "v0.9.1-3-gabc" {
		t.Errorf("the welcome said %+v %q %q; want versions %d-%d, orpheum-core and v0.9.1-3-gabc",
			welcome.ProtocolVersions, welcome.Name, welcome.Release, api.OldestProtocolVersion, api.ProtocolVersion)
	}
}

// The core and the web client speak one version of the protocol, 11, the core's ProtocolVersion and
// the SDK's coreProtocolVersion (D675 §1). The SDK's is the shared vectors'
// (testdata/together-client.json).
func TestTogether_TheCoreAndTheClientSpeakOneVersion(t *testing.T) {
	t.Parallel()
	web := readTogetherClient(t).CoreProtocolVersion
	if web != api.ProtocolVersion || api.ProtocolVersion != 11 {
		t.Errorf("the client speaks version %d and the core %d; want both 11", web, api.ProtocolVersion)
	}
}
