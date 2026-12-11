// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// The paths and hellos D425 §3 kept for one release are gone, that release long past (v0.3.0): POST
// /activations and /activations/answer and PUT /playback/{token}/interest are no routes, and
// /together/ws opens no socket.
func TestSocket_TheOldPathsAreGone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	token := harness.play(t, admin, chrome(1)).MediaToken
	said := map[string]any{"pictureStream": "q400k360p", "positionMs": 10_000, "isPaused": true}
	for _, route := range []struct{ method, path string }{
		{http.MethodPost, "/activations"},
		{http.MethodPost, "/activations/answer"},
		{http.MethodPut, "/playback/" + token + "/interest"},
	} {
		answer := harness.do(t, route.method, route.path, admin, said)
		if answer.status != http.StatusNotFound && answer.status != http.StatusMethodNotAllowed {
			t.Errorf("%s %s = %d %s; want no route", route.method, route.path, answer.status, answer.body)
		}
	}
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	address := "ws" + strings.TrimPrefix(harness.httpServer.URL, "http") + api.Prefix + "/together/ws"
	connection, answer, err := websocket.Dial(ctx, address, nil)
	if answer != nil && answer.Body != nil {
		_ = answer.Body.Close() //nolint:errcheck // the upgrade's answer is read
	}
	if err == nil {
		_ = connection.CloseNow() //nolint:errcheck // closing what was wrongly opened
		t.Error("/together/ws opened a socket; want none there")
	}
}

// On /socket, a first message that is no hello of a channel the socket serves is refused: a hello
// naming no channel and a "live" hello, which D425 §3 kept for one release, and one naming a channel
// the socket does not serve.
func TestSocket_AHelloNamingNoChannelItServesIsRefused(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	session := harness.openTogether(t, admin)
	credential := session.Body.MembershipCredential
	for name, hello := range map[string]any{
		"a hello naming no channel": together.Inbound{
			ProtocolVersion: api.ProtocolVersion, Type: together.MessageHello, Credential: credential,
			Role: together.RoleVideo,
		},
		"a hello naming channel radio": together.Inbound{
			ProtocolVersion: api.ProtocolVersion, Type: together.MessageHello, Channel: "radio", Credential: credential,
			Role: together.RoleVideo,
		},
		"a live hello": map[string]any{"type": "live", "sessionToken": admin},
	} {
		status := harness.dialLiveSaying(t, hello).closedWith()
		if status != websocket.StatusPolicyViolation {
			t.Errorf("%s ended with %v; want a refusal", name, status)
		}
	}
}

// closedWith reads until the socket ends, and says how the server closed it.
func (opened liveSocket) closedWith() websocket.StatusCode {
	opened.t.Helper()
	ctx, cancel := context.WithTimeout(opened.t.Context(), 5*time.Second)
	defer cancel()
	for {
		if _, _, err := opened.connection.Read(ctx); err != nil {
			return websocket.CloseStatus(err)
		}
	}
}
