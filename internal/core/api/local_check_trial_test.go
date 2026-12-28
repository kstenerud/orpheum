// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
)

// trialRead is GET /me/local-check-trial's messages to token after seq after, which must be 200.
func (harness testHarness) trialRead(t *testing.T, token string, after int64) []api.LocalCheckTrialMessage {
	t.Helper()
	answered := harness.do(t, http.MethodGet, fmt.Sprintf("/me/local-check-trial?after=%d", after), token, nil)
	var read api.LocalCheckTrialReadOutput
	if err := json.Unmarshal([]byte(answered.body), &read.Body); err != nil || answered.status != http.StatusOK {
		t.Fatalf("GET /me/local-check-trial = %d %s", answered.status, answered.body)
	}
	return read.Body.Messages
}

// trialSend sends a trial message from token's device, which must be 204.
func (harness testHarness) trialSend(t *testing.T, token string, toDeviceID int64, kind string) {
	t.Helper()
	body := map[string]any{"toDeviceId": toDeviceID, "kind": kind, "pair": "p1", "data": "d"}
	if answered := harness.do(t, http.MethodPost, "/me/local-check-trial", token, body); answered.status !=
		http.StatusNoContent {
		t.Fatalf("POST /me/local-check-trial = %d %s", answered.status, answered.body)
	}
}

// The browser check's trial passes a message to the person's other devices, all or the one named, and
// never back to its sender nor to another person (same-network.md §3.7).
func TestLocalCheckTrial_PassesAMessageToThePersonsOtherDevicesAlone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	macToken := harness.createAdminAndSignIn(t)
	phoneToken := harness.signIn(t, "owner", "owner-password")
	laptopToken := harness.signIn(t, "owner", "owner-password")
	harness.do(t, http.MethodPost, "/users", macToken,
		map[string]string{"name": "partner", "password": "partner-password", "role": "admin"})
	partnerToken := harness.signIn(t, "partner", "partner-password")
	phone := harness.thisDevice(t, phoneToken)
	harness.trialSend(t, macToken, 0, "call")
	harness.trialSend(t, macToken, phone, "offer")
	if read := harness.trialRead(t, phoneToken, 0); len(read) != 2 || read[1].Kind != "offer" ||
		read[1].Seq != 2 || read[1].FromDeviceID != harness.thisDevice(t, macToken) {
		t.Errorf("the phone reads %+v; want the call and the offer to it", read)
	}
	if read := harness.trialRead(t, phoneToken, 1); len(read) != 1 {
		t.Errorf("the phone reads %+v after the first; want the offer alone", read)
	}
	if read := harness.trialRead(t, laptopToken, 0); len(read) != 1 || read[0].Kind != "call" {
		t.Errorf("the laptop reads %+v; want the call alone, the offer not its", read)
	}
	if read := harness.trialRead(t, macToken, 0); len(read) != 0 {
		t.Errorf("the Mac reads its own %+v; want none", read)
	}
	if read := harness.trialRead(t, partnerToken, 0); len(read) != 0 {
		t.Errorf("another person reads %+v; want none", read)
	}
}
