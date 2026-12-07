// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi

import (
	"encoding/json"
	"os"
	"testing"
	"time"
)

// clientLimits are testdata/client-limits.json: the web client's transport bounds, the shared vectors
// its own tests hold it to (D642).
type clientLimits struct {
	MaxMessageBytes        int64 `json:"maxMessageBytes"`
	ClientConnections      int64 `json:"clientConnections"`
	RequestsPerConnection  int64 `json:"requestsPerConnection"`
	GrantEvery             int64 `json:"grantEvery"`
	GatherAfterReflexiveMs int64 `json:"gatherAfterReflexiveMs"`
}

// The web client's transport keeps to the core's bounds, which nothing else holds it to: a lowered
// channelLimit or MaxMessageBytes on one side alone refused requests or broke large answers, and
// only over WebRTC, where it is hardest to see (the audit of 2026-10-25, R3). Each pair is the
// same, or the client's within the core's: requests in flight under the channels a connection
// serves, a Watch Together socket holding one more; a grant asked for within the credit the core
// starts each answer with, or the answer would wait for a grant that never comes. The client's are
// the shared vectors' (testdata/client-limits.json), the sizes the test's own literals.
func TestWebClient_KeepsToTheCoresBounds(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile("testdata/client-limits.json")
	if err != nil {
		t.Fatal(err)
	}
	var client clientLimits
	if err := json.Unmarshal(data, &client); err != nil {
		t.Fatal(err)
	}
	if got := client.MaxMessageBytes; got != 64*1024 || MaxMessageBytes != 64*1024 {
		t.Errorf("the client's messages hold %d bytes, the core's %d; want both 64 KiB", got, MaxMessageBytes)
	}
	if got := client.ClientConnections; got != 2 || ClientConnections != 2 {
		t.Errorf("the client opens %d connections, the core expects %d; want both 2", got, ClientConnections)
	}
	if got := client.RequestsPerConnection; got == 0 || got >= channelLimit {
		t.Errorf("the client sends %d requests a connection, the core serves %d; want fewer, a Watch "+
			"Together socket holding one", got, channelLimit)
	}
	if got := client.GrantEvery; got == 0 || got > InitialCreditMessages {
		t.Errorf("the client grants every %d messages, the core starts with %d; want a grant within them",
			got, InitialCreditMessages)
	}
	gather := time.Duration(client.GatherAfterReflexiveMs) * time.Millisecond
	if gather != 300*time.Millisecond || gatherAfterReflexive != 300*time.Millisecond {
		t.Errorf("the client gathers %v after its reflexive candidate, the core %v; want both 300ms", gather,
			gatherAfterReflexive)
	}
}
