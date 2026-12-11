// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"encoding/json"
	"os"
	"reflect"
	"testing"
	"time"

	"github.com/coder/websocket"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/live"
)

// A live hello of a version outside the core's range ends the socket versionMismatch, the close's
// reason the code, and registers the device nowhere (D675 §4, §7).
func TestLive_AHelloOfAnotherVersionEndsVersionMismatch(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	token := harness.createAdminAndSignIn(t)
	for _, said := range []any{api.OldestProtocolVersion - 1, api.ProtocolVersion + 1, nil} {
		hello := map[string]any{"type": "hello", "channel": live.ChannelLive, "sessionToken": token}
		if said != nil {
			hello["protocolVersion"] = said
		}
		device := harness.dialLiveSaying(t, hello)
		wantEnded(t, device.connection, websocket.StatusPolicyViolation, api.CodeVersionMismatch)
	}
	harness.logs.AwaitEvent(t, "liveVersionMismatch")
}

// A page from before version 7 says its version as "v" (D675, renamed 2026-12-11): its live hello is
// refused for its version, versionMismatch, not as a hello with a key the protocol lacks, so the page
// reloads for the client the core serves.
func TestLive_AnOldPagesHelloSayingVIsRefusedForItsVersion(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	token := harness.createAdminAndSignIn(t)
	device := harness.dialLiveSaying(t, map[string]any{
		"v": 4, "type": "hello", "channel": live.ChannelLive, "sessionToken": token,
	})
	wantEnded(t, device.connection, websocket.StatusPolicyViolation, api.CodeVersionMismatch)
}

// The live hello is answered (D675 §4, amending D673 §1): a welcome saying the range of versions the
// core speaks, its name and its release, before anything else.
func TestLive_TheWelcomeSaysTheVersionsNameAndReleaseOfTheCore(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	dependencies, err := harness.server.ReadyDependencies()
	if err != nil {
		t.Fatal(err)
	}
	dependencies.Installation.Version = "v0.9.1-3-gabc"
	token := harness.createAdminAndSignIn(t)
	socket := harness.dialLive(t, token)
	welcome := socket.await(live.MessageWelcome, func(live.Outbound) bool { return true })
	if welcome.ProtocolVersions == nil || welcome.ProtocolVersions.From != api.OldestProtocolVersion ||
		welcome.ProtocolVersions.To != api.ProtocolVersion || welcome.Name != "orpheum-core" ||
		welcome.Release != "v0.9.1-3-gabc" {
		t.Errorf("the welcome said %+v %q %q; want versions %d-%d, orpheum-core and v0.9.1-3-gabc",
			welcome.ProtocolVersions, welcome.Name, welcome.Release, api.OldestProtocolVersion, api.ProtocolVersion)
	}
}

// The live welcome goes over the wire as the shared vectors' (testdata/live-welcome.json), which the
// web client's live connection is tested reading as its welcome (D642): a welcome the client cannot
// read, as every page's did on 2026-12-11, fails a test on one side or the other.
func TestLive_TheWelcomeIsTheFrameTheClientReads(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile("testdata/live-welcome.json")
	if err != nil {
		t.Fatal(err)
	}
	var shared struct {
		Release string          `json:"release"`
		Welcome json.RawMessage `json:"welcome"`
	}
	if err = json.Unmarshal(data, &shared); err != nil {
		t.Fatal(err)
	}
	harness := newHarness(t)
	dependencies, err := harness.server.ReadyDependencies()
	if err != nil {
		t.Fatal(err)
	}
	dependencies.Installation.Version = shared.Release
	socket := harness.dialLive(t, harness.createAdminAndSignIn(t))
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	_, frame, err := socket.connection.Read(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var sent, want any
	if err = json.Unmarshal(frame, &sent); err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(shared.Welcome, &want); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(sent, want) {
		t.Errorf("the core's first live frame was %s; want the shared welcome %s", frame, shared.Welcome)
	}
}

// A live message after the hello that says a version is refused for the key, unknownKey naming protocolVersion,
// and the connection goes on: the hello alone says the version (D675 §4).
func TestLive_AVersionAfterTheHelloIsAnUnknownKey(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	token := harness.createAdminAndSignIn(t)
	socket := harness.dialLive(t, token)
	socket.awaitConnected()
	socket.sendRaw(map[string]any{"protocolVersion": api.ProtocolVersion, "type": "ping", "tMono": 7})
	if refused := socket.awaitRejected(); refused.ErrorCode() != "unknownKey" || refused.Key != "protocolVersion" {
		t.Errorf("the ping saying a version was answered %+v; want rejected, unknownKey, naming protocolVersion",
			refused)
	}
	socket.awaitConnected()
}
