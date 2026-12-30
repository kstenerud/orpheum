// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"bytes"
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// postHello posts hello as it is, carrying no code the test did not set and the secret kept for
// carrying (0 for none), and answers as the core did.
func (harness *fixture) postHello(
	t *testing.T, hello nodeproto.Hello, carrying int64,
) (nodeproto.HelloReply, httpAnswer) {
	t.Helper()
	hello.ProtocolVersion = nodeproto.ProtocolVersion
	hello.ByteSocketPath = "/run/orpheum-test/node.sock"
	encoded, err := json.Marshal(hello)
	if err != nil {
		t.Fatal(err)
	}
	answer := harness.post(t, nodeproto.PathHello, carrying, bytes.NewReader(encoded))
	var reply nodeproto.HelloReply
	if answer.status == http.StatusOK {
		if err := json.Unmarshal(answer.body, &reply); err != nil {
			t.Fatal(err)
		}
	}
	return reply, answer
}

// statusAnswer is the status the core answers a node's empty status with, carrying what secret the
// harness keeps for nodeID.
func (harness *fixture) statusAnswer(t *testing.T, nodeID int64) int {
	t.Helper()
	return harness.post(t, nodeproto.PathStatus, nodeID, bytes.NewReader([]byte(`{}`))).status
}

func TestEnrolment_AHelloWithNeitherSecretNorCodeIsRefusedAndRecorded(t *testing.T) {
	harness := newFixture(t, time.Second)
	if _, answer := harness.postHello(t, nodeproto.Hello{Name: "den"}, 0); answer.status != http.StatusUnauthorized {
		t.Fatalf("a hello with no secret and no code answered %d %s; want 401", answer.status, answer.body)
	}
	harness.clock.Advance(time.Second)
	_, answer := harness.postHello(t, nodeproto.Hello{Name: "den", PairingCode: "abcd-efgh"}, 0)
	if answer.status != http.StatusUnauthorized {
		t.Fatalf("a hello with a code no admin made answered %d; want 401", answer.status)
	}
	refused := harness.service.RefusedAttempts()
	if len(refused) != 2 || refused[0].Why != RefusedUnknownCode || refused[1].Why != RefusedNoSecret ||
		refused[0].NodeName != "den" {
		t.Errorf("refused attempts = %+v; want den's unknown code, then den's missing secret", refused)
	}
}

func TestEnrolment_AnAdminsCodeIsTradedForASecretOnce(t *testing.T) {
	harness := newFixture(t, time.Second)
	code, _, err := harness.service.MakePairingCode(t.Context(), "den")
	if err != nil {
		t.Fatal(err)
	}
	reply, answer := harness.postHello(t, nodeproto.Hello{Name: "den", PairingCode: code}, 0)
	if answer.status != http.StatusOK || reply.Secret == "" {
		t.Fatalf("the first hello with the admin's code answered %d with secret %t; want 200 and a secret",
			answer.status, reply.Secret != "")
	}
	if _, again := harness.postHello(t, nodeproto.Hello{Name: "den", PairingCode: code}, 0); again.status !=
		http.StatusUnauthorized {
		t.Errorf("a second hello with the same code answered %d; want 401: a code is one-time", again.status)
	}
	if _, other := harness.postHello(t, nodeproto.Hello{Name: "attic", PairingCode: code}, 0); other.status !=
		http.StatusUnauthorized {
		t.Errorf("another node's hello with the code answered %d; want 401", other.status)
	}
}

func TestEnrolment_AnAdminsCodeExpires(t *testing.T) {
	harness := newFixture(t, time.Second)
	code, _, err := harness.service.MakePairingCode(t.Context(), "den")
	if err != nil {
		t.Fatal(err)
	}
	harness.clock.Advance(PairingCodeLifetime + time.Second)
	if _, answer := harness.postHello(t, nodeproto.Hello{Name: "den", PairingCode: code}, 0); answer.status !=
		http.StatusUnauthorized {
		t.Errorf("a hello with an expired code answered %d; want 401", answer.status)
	}
}

func TestEnrolment_TheLocalCodeIsRenewedAfterEachTrade(t *testing.T) {
	harness := newFixture(t, time.Second)
	used := harness.localCode()
	if reply, answer := harness.postHello(t, nodeproto.Hello{Name: "den", PairingCode: used}, 0); answer.status !=
		http.StatusOK || reply.Secret == "" {
		t.Fatalf("a hello with the local code answered %d; want 200 and a secret", answer.status)
	}
	if harness.localCode() == used {
		t.Fatal("the local code was not renewed after its trade")
	}
	if _, answer := harness.postHello(t, nodeproto.Hello{Name: "attic", PairingCode: used}, 0); answer.status !=
		http.StatusUnauthorized {
		t.Errorf("a hello with a traded local code answered %d; want 401", answer.status)
	}
}

func TestEnrolment_ARequestWithoutItsNodesSecretIsRefused(t *testing.T) {
	harness := newFixture(t, time.Second)
	den := harness.hello(t, nodeproto.Hello{Name: "den"})
	attic := harness.hello(t, nodeproto.Hello{Name: "attic"})
	if status := harness.statusAnswer(t, den.NodeID); status != http.StatusOK {
		t.Fatalf("den's status with its secret answered %d; want 200", status)
	}
	harness.keepSecret(den.NodeID, harness.secretOf(attic.NodeID))
	if status := harness.statusAnswer(t, den.NodeID); status != http.StatusUnauthorized {
		t.Errorf("den's status with attic's secret answered %d; want 401", status)
	}
	harness.keepSecret(den.NodeID, "not-a-secret-the-core-made")
	if status := harness.statusAnswer(t, den.NodeID); status != http.StatusUnauthorized {
		t.Errorf("den's status with an unknown secret answered %d; want 401", status)
	}
	harness.keepSecret(den.NodeID, "")
	if status := harness.statusAnswer(t, den.NodeID); status != http.StatusUnauthorized {
		t.Errorf("den's status with no secret answered %d; want 401", status)
	}
}

func TestEnrolment_ARestartedCoreKnowsTheSecretsItTraded(t *testing.T) {
	before := newFixture(t, time.Second)
	den := before.hello(t, nodeproto.Hello{Name: "den"})
	after := restartedFixture(t, before)
	reply, answer := after.postHello(t, nodeproto.Hello{Name: "den"}, den.NodeID)
	if answer.status != http.StatusOK || reply.NodeID != den.NodeID {
		t.Errorf("den's hello with its kept secret and no code answered %d as node %d; want 200 as %d",
			answer.status, reply.NodeID, den.NodeID)
	}
}
