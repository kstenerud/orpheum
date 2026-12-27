// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// A device a guest's place moved away from takes it back by the membership it held, signed in to
// nothing as much as signed in; the device it leaves is cut off, and the old membership takes it
// back once (D870). Its answer offers again the cast the device it leaves said its browser made
// (D871 §8).
func TestTogether_TheDeviceAPlaceMovedAwayFromTakesItBack(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	made := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/links", opened.Body.SessionID), admin,
		map[string]string{"hostNote": "a friend"})
	var link api.TogetherLinkOutput
	if err := json.Unmarshal([]byte(made.body), &link.Body); err != nil {
		t.Fatal(err)
	}
	first := joinedBy(t, harness.do(t, http.MethodPost, "/together/join", "",
		map[string]any{"secret": link.Body.Secret, "name": "Sam"}))
	second := joinedBy(t, harness.do(t, http.MethodPost, "/together/join", "",
		map[string]any{"secret": link.Body.Secret, "shouldMoveHere": true}))
	moved := harness.dialTogether(t, second.Body.MembershipCredential)
	moved.awaitWelcome()
	saysItCasts(moved, &together.Casting{Kind: together.CastingAirPlay})
	asked := map[string]any{"membershipCredential": first.Body.MembershipCredential}
	back := joinedBy(t, harness.do(t, http.MethodPost, "/together/take-back", "", asked))
	if back.Body.MemberID != first.Body.MemberID || back.Body.SessionID != opened.Body.SessionID {
		t.Errorf("taken back as member %d of session %d; want member %d of %d",
			back.Body.MemberID, back.Body.SessionID, first.Body.MemberID, opened.Body.SessionID)
	}
	if again := back.Body.CastAgain; again == nil || *again != (api.CastAgainBody{Kind: "airPlay"}) {
		t.Errorf("Take back offers %+v again; want the AirPlay cast the device it left made", again)
	}
	harness.logs.AwaitEvent(t, "togetherTakenBack", `"isSignedIn":false`)
	wantError(t, harness.do(t, http.MethodPost, "/together/leave", second.Body.MembershipCredential, nil),
		http.StatusNotFound, api.CodeNotFound)
	wantError(t, harness.do(t, http.MethodPost, "/together/take-back", "", asked),
		http.StatusNotFound, api.CodeNotFound)
	harness.logs.AwaitEvent(t, "togetherTakeBackRefused")
}

// joinedBy is the membership a join or a take back answered with, which must be 200.
func joinedBy(t *testing.T, answered response) api.JoinTogetherOutput {
	t.Helper()
	var membership api.JoinTogetherOutput
	if err := json.Unmarshal([]byte(answered.body), &membership.Body); err != nil || answered.status != http.StatusOK {
		t.Fatalf("answered %d %s; want a membership", answered.status, answered.body)
	}
	return membership
}
