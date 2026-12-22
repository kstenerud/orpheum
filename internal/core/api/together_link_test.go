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
	"github.com/kstenerud/orpheum/internal/testutil"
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
	if made.Body.ExpiresAtMs != want {
		t.Errorf("the link made says it expires at %d; want %d", made.Body.ExpiresAtMs, want)
	}
	if len(details.Body.Links) != 1 || details.Body.Links[0].ExpiresAtMs != want {
		t.Errorf("the host's links = %+v; want one, expiring at %d", details.Body.Links, want)
	}
	// It says when it was made, which the host's list says of it as it waits (D740).
	madeAt := harness.clock.Now().UnixMilli()
	if len(details.Body.Links) != 1 || details.Body.Links[0].CreatedAtMs != madeAt {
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

// Only a secret no link the core holds has is a wrong one (D780 §1): a link used, withdrawn or past
// its lifetime is refused 404 at the check and the join alike, but its address does not wait, so a
// live link from it straight after is admitted, and the System page counts none of them; an unknown
// secret still makes its address wait, and is counted. The refusal is logged at debug (D780 §3).
func TestTogether_ALinkTheCoreHoldsThatAdmitsNoOneIsNoWrongSecret(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	path := fmt.Sprintf("/together/%d", opened.Body.SessionID)
	makeLink := func(note string) api.TogetherLinkOutput {
		var made api.TogetherLinkOutput
		answer := harness.do(t, http.MethodPost, path+"/links", admin, map[string]string{"hostNote": note})
		if err := json.Unmarshal([]byte(answer.body), &made.Body); err != nil {
			t.Fatalf("POST %s/links = %d %s", path, answer.status, answer.body)
		}
		return made
	}
	check := func(secret string) response {
		return harness.do(t, http.MethodPost, "/together/join/check", "", map[string]string{"secret": secret})
	}
	join := func(secret, name string) response {
		return harness.do(t, http.MethodPost, "/together/join", "", map[string]any{"secret": secret, "name": name})
	}
	wantAdmitted := func(why string) {
		t.Helper()
		if answer := check(makeLink("next").Body.Secret); answer.status != http.StatusOK {
			t.Errorf("a live link's check after %s = %d %s; want 200, its address not made to wait", why,
				answer.status, answer.body)
		}
	}

	expired := makeLink("a cousin")
	harness.clock.Advance(time.Hour)
	wantError(t, check(expired.Body.Secret), http.StatusNotFound, api.CodeNotFound)
	wantError(t, join(expired.Body.Secret, "Kim"), http.StatusNotFound, api.CodeNotFound)
	wantAdmitted("an expired link")
	harness.logs.AwaitEvent(t, "togetherLinkRefused", `"level":"DEBUG"`, `"way":"check"`, `"isWrongSecret":false`)

	used := makeLink("a friend")
	if joined := join(used.Body.Secret, "Lee"); joined.status != http.StatusOK {
		t.Fatalf("POST /together/join = %d %s", joined.status, joined.body)
	}
	wantError(t, check(used.Body.Secret), http.StatusNotFound, api.CodeNotFound)
	wantError(t, join(used.Body.Secret, "Lee"), http.StatusNotFound, api.CodeNotFound)
	wantAdmitted("a used link")

	withdrawn := makeLink("an aunt")
	if removed := harness.do(t, http.MethodDelete, fmt.Sprintf("%s/links/%d", path, withdrawn.Body.LinkID), admin,
		nil); removed.status >= http.StatusBadRequest {
		t.Fatalf("DELETE the link = %d %s", removed.status, removed.body)
	}
	wantError(t, check(withdrawn.Body.Secret), http.StatusNotFound, api.CodeNotFound)
	wantError(t, join(withdrawn.Body.Secret, "Ash"), http.StatusNotFound, api.CodeNotFound)
	wantAdmitted("a withdrawn link")

	if system := harness.do(t, http.MethodGet, "/system", admin, nil); !strings.Contains(system.body,
		`"wrongLinkSecretsLastHour":0`) {
		t.Errorf("GET /system = %s; want no wrong link secret counted for links the core holds", system.body)
	}

	wantError(t, check("no-such-link"), http.StatusNotFound, api.CodeNotFound)
	if waited := check(makeLink("later").Body.Secret); waited.status != http.StatusNotFound {
		t.Errorf("a live link's check straight after an unknown secret = %d %s; want 404, its address waiting",
			waited.status, waited.body)
	}
	harness.clock.Advance(auth.LinkWait)
	if system := harness.do(t, http.MethodGet, "/system", admin, nil); !strings.Contains(system.body,
		`"wrongLinkSecretsLastHour":1`) {
		t.Errorf("GET /system = %s; want the unknown secret counted", system.body)
	}
}

// A refused Watch Together link, checked or joined by, is logged at debug one line a minute at most
// across the process, each line with how many refusals it stands for since the last (D780 §3): two
// refusals inside a minute log one line, and one a minute later a second.
func TestTogether_RefusedLinksAreLoggedAtDebugOneLineAMinute(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	opened := harness.openTogether(t, admin)
	var expired api.TogetherLinkOutput
	answer := harness.do(t, http.MethodPost, fmt.Sprintf("/together/%d/links", opened.Body.SessionID), admin,
		map[string]string{"hostNote": "a cousin"})
	if err := json.Unmarshal([]byte(answer.body), &expired.Body); err != nil {
		t.Fatalf("POST the link = %d %s", answer.status, answer.body)
	}
	harness.clock.Advance(time.Hour)
	refuse := func(path string, body map[string]any) {
		t.Helper()
		body["secret"] = expired.Body.Secret
		wantError(t, harness.do(t, http.MethodPost, path, "", body), http.StatusNotFound, api.CodeNotFound)
	}
	refuse("/together/join/check", map[string]any{})
	refuse("/together/join", map[string]any{"name": "Kim"})
	event := testutil.EventInJSON("togetherLinkRefused")
	if got := harness.logs.CountLines(event); got != 1 {
		t.Errorf("two refusals inside a minute logged %d lines; want 1:\n%s", got, harness.logs.String())
	}
	harness.clock.Advance(time.Minute)
	refuse("/together/join", map[string]any{"name": "Kim"})
	if got := harness.logs.CountLines(event); got != 2 {
		t.Errorf("a refusal a minute later made %d lines in all; want 2:\n%s", got, harness.logs.String())
	}
	harness.logs.AwaitEvent(t, "togetherLinkRefused", `"level":"DEBUG"`, `"refusalCount":2`, `"way":"join"`)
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
