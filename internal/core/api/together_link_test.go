// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

// A session's links: when each expires, whether one admits before its form, and joining while in
// another session.

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/discovery"
)

// The host sees when each waiting link stops admitting anyone, an hour after it was made, both as
// it is made, which its dialog says, and among their links; once that has passed it is gone from
// their links and its join is refused (D346).
func TestTogether_AWaitingLinkSaysWhenItExpiresAndThenAdmitsNoOne(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	path := fmt.Sprintf("/together/%d", opened.Body.SessionID)
	link := harness.do(t, http.MethodPost, path+"/links", admin, map[string]string{"hostNote": "a cousin"})
	var made api.TogetherLinkOutput
	if err := json.Unmarshal([]byte(link.body), &made.Body); err != nil {
		t.Fatal(err)
	}
	var details api.TogetherDetailsOutput
	if err := json.Unmarshal([]byte(harness.do(t, http.MethodGet, path, admin, nil).body), &details.Body); err != nil {
		t.Fatal(err)
	}
	want := harness.clock.Now().Add(time.Hour).UnixMilli()
	if made.Body.ExpiresAt != want {
		t.Errorf("the link made says it expires at %d; want %d", made.Body.ExpiresAt, want)
	}
	if len(details.Body.Links) != 1 || details.Body.Links[0].ExpiresAt != want {
		t.Errorf("the host's links = %+v; want one, expiring at %d", details.Body.Links, want)
	}
	// It says when it was made, which the host's list says of it as it waits (D740).
	madeAt := harness.clock.Now().UnixMilli()
	if len(details.Body.Links) != 1 || details.Body.Links[0].CreatedAt != madeAt {
		t.Errorf("the host's links = %+v; want one made at %d", details.Body.Links, madeAt)
	}
	harness.clock.Advance(time.Hour)
	details.Body.Links = nil
	if err := json.Unmarshal([]byte(harness.do(t, http.MethodGet, path, admin, nil).body), &details.Body); err != nil ||
		len(details.Body.Links) != 0 {
		t.Errorf("an hour on, the host's links = %+v (%v); want none", details.Body.Links, err)
	}
	wantError(t, harness.do(t, http.MethodPost, "/together/join", "",
		map[string]any{"secret": made.Body.Secret, "name": "Kim"}), http.StatusNotFound, api.CodeNotFound)
}

// A link's holder learns whether it would admit them before its join's form: one waiting answers
// 204, and once used, as in another browser, or for a secret no link has, it is refused as the join
// would be, 404 notFound, with nothing of the session (the owner, 2026-10-30, VQ172(3)).
func TestTogether_ALinkSaysWhetherItAdmitsBeforeItsForm(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	made := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/links", opened.Body.SessionID), admin,
		map[string]string{"hostNote": "a cousin"})
	var link api.TogetherLinkOutput
	if err := json.Unmarshal([]byte(made.body), &link.Body); err != nil {
		t.Fatal(err)
	}
	check := func() response {
		return harness.do(t, http.MethodPost, "/together/join/check", "", map[string]string{"secret": link.Body.Secret})
	}
	answer := check()
	if answer.status != http.StatusOK {
		t.Fatalf("a waiting link's check = %d %s; want 200", answer.status, answer.body)
	}
	var admits api.CheckTogetherLinkOutput
	if err := json.Unmarshal([]byte(answer.body), &admits.Body); err != nil {
		t.Fatal(err)
	}
	if admits.Body.Website != discovery.Suggested().Website {
		t.Errorf("a waiting link's check sends a decline to %q; want the suggestion's site", admits.Body.Website)
	}
	if joined := harness.do(t, http.MethodPost, "/together/join", "",
		map[string]any{"secret": link.Body.Secret, "name": "Kim"}); joined.status != http.StatusOK {
		t.Fatalf("POST /together/join = %d %s", joined.status, joined.body)
	}
	used := check()
	wantError(t, used, http.StatusNotFound, api.CodeNotFound)
	if strings.Contains(used.body, "Kim") || strings.Contains(used.body, "cousin") {
		t.Errorf("a used link's check says something of its session: %s", used.body)
	}
	wantError(t, harness.do(t, http.MethodPost, "/together/join/check", "",
		map[string]string{"secret": "no-such-link"}), http.StatusNotFound, api.CodeNotFound)
}

// Joining another session while in one is refused, in_another_session, its detail whose the other
// is, until the join says to leave it: then the person leaves it and joins (D372 §8).
func TestTogether_JoiningAnotherSessionAsksToLeaveTheOneYouAreIn(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	partner := harness.signIn(t, "partner", "partner-password")
	theirs := harness.openTogether(t, partner)
	held := harness.joinByLink(t, partner, theirs.Body.SessionID, "a friend", "Sam")
	mine := harness.openTogether(t, admin)
	made := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/links", mine.Body.SessionID), admin,
		map[string]string{"hostNote": "Sam"})
	var link api.TogetherLinkOutput
	if err := json.Unmarshal([]byte(made.body), &link.Body); err != nil {
		t.Fatal(err)
	}
	asked := map[string]any{"secret": link.Body.Secret, "name": "Sam", "heldCredential": held.Body.MembershipCredential}
	refused := harness.do(t, http.MethodPost, "/together/join", "", asked)
	wantError(t, refused, http.StatusConflict, api.CodeInAnotherSession)
	var problem struct {
		Error struct {
			Detail api.InAnotherSessionDetailBody `json:"detail"`
		} `json:"error"`
	}
	if err := json.Unmarshal([]byte(refused.body), &problem); err != nil ||
		problem.Error.Detail != (api.InAnotherSessionDetailBody{HostName: "partner", IsHost: false}) {
		t.Errorf("the refusal's detail = %+v (%v); want the partner's session", problem.Error.Detail, err)
	}
	asked["shouldLeaveOther"] = true
	if joined := harness.do(t, http.MethodPost, "/together/join", "", asked); joined.status != http.StatusOK {
		t.Fatalf("joining, saying to leave = %d %s", joined.status, joined.body)
	}
	wantError(t, harness.do(t, http.MethodPost, "/together/leave", held.Body.MembershipCredential, nil),
		http.StatusNotFound, api.CodeNotFound)
}
