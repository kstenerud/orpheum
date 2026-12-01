// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"reflect"
	"testing"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/internal/core/turn"
)

// The heartbeat's `turn` keeps the voice relay when no own relay is paired, and hands each server
// with its credential as the discovery passes it on.
func TestWithOwnRelay_KeepsTheVoiceRelayAndHandsCredentialsAsFound(t *testing.T) {
	t.Parallel()
	voice := []discoveryproto.ICEServer{{URLs: []string{"turn:203.0.113.7:3478"}, Username: "u", Credential: "p"}}
	got := withOwnRelay(nil, func(context.Context) []discoveryproto.ICEServer { return voice })(t.Context())
	if !reflect.DeepEqual(got, voice) {
		t.Errorf("with no own relay: %v; want the voice relay %v", got, voice)
	}
	if servers := ownRelayForCore(t.Context(), nil); servers != nil {
		t.Errorf("the core's servers with no own relay: %v", servers)
	}
	found := foundServers([]turn.ICEServer{{
		URLs:        []string{"turn:203.0.113.9:3478?transport=udp"},
		Credentials: turn.Credentials{Username: "n", Password: "w"},
	}})
	want := []discoveryproto.ICEServer{{
		URLs: []string{"turn:203.0.113.9:3478?transport=udp"}, Username: "n", Credential: "w",
	}}
	if !reflect.DeepEqual(found, want) {
		t.Errorf("found = %v; want %v", found, want)
	}
}
