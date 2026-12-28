// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
)

// A cast follows a seat moved only to a device on its receiver's network: the host's other device
// asking on the television's network is told moving the session there ends no cast, and asking from
// another network, that it ends the cast to the television, which stays at home (D871 §5). Moved
// there, the answer says the cast followed, for the phone to go on sending it rather than play.
func TestTogether_ACastFollowsASeatMovedOnlyToADeviceOnItsReceiversNetwork(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	laptopToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signInOn(t, "Silk on Fire TV")
	tv := harness.thisDevice(t, tvToken)
	harness.dialLive(t, tvToken).awaitDevices(tv)
	opened := harness.openTogether(t, laptopToken)
	harness.dialTogetherSignedIn(t, opened.Body.MembershipCredential, laptopToken).awaitWelcome()
	startedCast(t, harness.startCast(t, laptopToken, tv, 0))
	phoneToken := harness.signInOn(t, "Firefox on Android")
	if near := harness.mine(t, phoneToken).Body.Sessions; len(near) != 1 || len(near[0].CastsEnding) != 0 {
		t.Errorf("asked from the television's network, the phone's sessions are %+v; want one, ending no cast", near)
	}
	away := harness.mineFrom(t, phoneToken, "203.0.113.7:40000").Body.Sessions
	if len(away) != 1 || len(away[0].CastsEnding) != 1 || away[0].CastsEnding[0] == "" {
		t.Errorf("asked from another network, the phone's sessions are %+v; want one, ending the cast", away)
	}
	moved := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/host-here", opened.Body.SessionID),
		phoneToken, map[string]any{"move": "takeOverCast"})
	var here api.OpenTogetherOutput
	if err := json.Unmarshal([]byte(moved.body), &here.Body); err != nil || moved.status != http.StatusOK ||
		!here.Body.IsCastFollowing {
		t.Errorf("the phone hosting here = %d %s; want the cast to the television said to follow (D871 §6)",
			moved.status, moved.body)
	}
}

// mineFrom is mine, asked from remote, an address no test connection can come from, through the
// server's whole handler.
func (harness testHarness) mineFrom(t *testing.T, token, remote string) api.MyTogetherOutput {
	t.Helper()
	request := httptest.NewRequestWithContext(t.Context(), http.MethodGet, api.Prefix+"/me/together", http.NoBody)
	request.RemoteAddr = remote
	request.Header.Set("Authorization", "Bearer "+token)
	recorder := httptest.NewRecorder()
	harness.server.Handler().ServeHTTP(recorder, request)
	var mine api.MyTogetherOutput
	if err := json.Unmarshal(recorder.Body.Bytes(), &mine.Body); err != nil || recorder.Code != http.StatusOK {
		t.Fatalf("GET /me/together from %s = %d %s", remote, recorder.Code, recorder.Body.String())
	}
	return mine
}
