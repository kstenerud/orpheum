// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
)

// shellOf is the shell a body holding who is signed in carries (D476), each part as its JSON; nil
// when it carries none.
func shellOf(t *testing.T, label string, user json.RawMessage) map[string]json.RawMessage {
	t.Helper()
	var body struct {
		Shell map[string]json.RawMessage `json:"shell"`
	}
	if err := json.Unmarshal(user, &body); err != nil {
		t.Fatalf("%s: %v in %s", label, err, user)
	}
	return body.Shell
}

// userOfSignIn is the user a sign-in's answer carries.
func userOfSignIn(t *testing.T, answer response) json.RawMessage {
	t.Helper()
	var signedIn struct {
		User json.RawMessage `json:"user"`
	}
	if err := json.Unmarshal([]byte(answer.body), &signedIn); err != nil || signedIn.User == nil {
		t.Fatalf("a sign-in = %d %s", answer.status, answer.body)
	}
	return signedIn.User
}

// wantPart is that part says what the endpoint at path answers token, or, for libraries, its list
// with each library's id, name and kind alone (D723 §5).
func (harness testHarness) wantPart(t *testing.T, label string, part json.RawMessage, path, token string) {
	t.Helper()
	answer := harness.do(t, http.MethodGet, path, token, nil)
	if answer.status != http.StatusOK {
		t.Fatalf("GET %s = %d %s", path, answer.status, answer.body)
	}
	want := json.RawMessage(answer.body)
	if path == "/libraries" {
		var listed struct {
			Libraries []api.LibraryReachedBody `json:"libraries"`
		}
		if err := json.Unmarshal(want, &listed); err != nil {
			t.Fatal(err)
		}
		var err error
		if want, err = json.Marshal(listed.Libraries); err != nil {
			t.Fatal(err)
		}
	}
	var got, wanted bytes.Buffer
	if err := json.Compact(&got, part); err != nil {
		t.Fatalf("%s: %v in %s", label, err, part)
	}
	if err := json.Compact(&wanted, want); err != nil {
		t.Fatal(err)
	}
	if got.String() != wanted.String() {
		t.Errorf("%s = %s; want GET %s's %s", label, got.String(), path, wanted.String())
	}
}

// The shell's one read, GET /me?shell=true, and a sign-in's answer carry what the shell read at five
// endpoints after it, so its first screen waits on one request (D476, principles §30), and only what
// lays a page out (D723 §5): for an admin, the client settings and the update state, each as its
// endpoint says it, the libraries as GET /libraries lists them but each by its id, name and kind
// alone, how many things need them, as many as GET /needs-attention's pages hold, and where their
// account at a discovery is, none while the server is connected to none. A check that the session
// still works (GET /me) carries none of it.
func TestMe_TheShellsReadCarriesWhatTheShellReadsApart(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	harness.createAdminAndSignIn(t)
	harness.shelve(t)
	signedIn := harness.do(t, http.MethodPost, "/session", "", map[string]any{
		"name": "owner", "password": "owner-password", "device": testDevice,
	})
	admin, _ := readSignIn(t, signedIn)

	plain := json.RawMessage(harness.do(t, http.MethodGet, "/me", admin, nil).body)
	if shell := shellOf(t, "GET /me", plain); shell != nil {
		t.Errorf("GET /me carries a shell %v; want none: it checks the session, every minute", shell)
	}
	for label, user := range map[string]json.RawMessage{
		"the sign-in's user":   userOfSignIn(t, signedIn),
		"GET /me?shell=true's": json.RawMessage(harness.do(t, http.MethodGet, "/me?shell=true", admin, nil).body),
	} {
		shell := shellOf(t, label, user)
		if len(shell) != 5 {
			t.Fatalf("%s shell = %v; want its five parts", label, shell)
		}
		if got := string(shell["adminAccountAt"]); got != `""` {
			t.Errorf("%s admin account = %s; want none, connected to no discovery", label, got)
		}
		harness.wantPart(t, label+" client settings", shell["clientSettings"], "/client-settings", admin)
		harness.wantPart(t, label+" libraries", shell["libraries"], "/libraries", admin)
		if got, want := string(shell["attentionCount"]),
			strconv.Itoa(itemsInAll(attentionPages(t, harness, admin))); got != want {
			t.Errorf("%s attention count = %s; want GET /needs-attention's items in all, %s", label, got, want)
		}
		harness.wantPart(t, label+" update", shell["update"], "/system/update", admin)
	}
}

// The libraries the shell's read carries are each its id, name and kind and no more: no count of its
// titles, nor an admin's roots and files, which the admin's Libraries page reads itself (D723 §5).
func TestMe_TheShellsLibrariesAreEachItsIDNameAndKindAlone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	var answer struct {
		Shell struct {
			Libraries []map[string]json.RawMessage `json:"libraries"`
		} `json:"shell"`
	}
	harness.readJSON(t, "/me?shell=true", admin, &answer)
	if len(answer.Shell.Libraries) == 0 {
		t.Fatal("GET /me?shell=true carries no library; want the one shelved")
	}
	for _, library := range answer.Shell.Libraries {
		var names []string
		for name := range library {
			names = append(names, name)
		}
		slices.Sort(names)
		if got := strings.Join(names, ","); got != "id,kind,name" {
			t.Errorf("the shell's library carries %s; want id, kind and name alone", got)
		}
	}
}

// Someone who does not administer is told the client settings and the libraries they reach, and
// nothing of the admin's: no counts of what needs one, no update state (D476).
func TestMe_TheShellOfSomeoneWhoDoesNotAdministerCarriesNoAdminsData(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	invitation := harness.invite(t, admin, "user", "a friend")
	registered := harness.do(t, http.MethodPost, "/registration", "", map[string]any{
		"secret": invitation.Link.Secret, "name": "friend", "password": "friend-password", "device": testDevice,
	})
	friend, _ := readSignIn(t, registered)

	for label, user := range map[string]json.RawMessage{
		"the registration's user": userOfSignIn(t, registered),
		"GET /me?shell=true's":    json.RawMessage(harness.do(t, http.MethodGet, "/me?shell=true", friend, nil).body),
	} {
		shell := shellOf(t, label, user)
		if _, has := shell["attentionCount"]; has {
			t.Errorf("%s shell carries attentionCount %s; want none to someone who does not administer",
				label, shell["attentionCount"])
		}
		if _, has := shell["update"]; has {
			t.Errorf("%s shell carries update %s; want none to someone who does not administer", label, shell["update"])
		}
		if _, has := shell["adminAccountAt"]; has {
			t.Errorf("%s shell carries adminAccountAt %s; want none to someone who does not administer",
				label, shell["adminAccountAt"])
		}
		harness.wantPart(t, label+" client settings", shell["clientSettings"], "/client-settings", friend)
		harness.wantPart(t, label+" libraries", shell["libraries"], "/libraries", friend)
	}
}

// Connected to a discovery that keeps its households' admin accounts, the admin's shell says where,
// for the menu's link to their account there (the owner, 2026-11-20).
func TestMe_TheAdminsShellSaysWhereTheirAccountAtTheDiscoveryIs(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	fake, identity := enrollingDiscovery(t)
	connected := harness.do(t, http.MethodPost, "/system/discovery", admin, connecting(fake.URL, identity))
	if connected.status != http.StatusOK {
		t.Fatalf("connect = %d %s", connected.status, connected.body)
	}
	shell := shellOf(t, "GET /me?shell=true's",
		json.RawMessage(harness.do(t, http.MethodGet, "/me?shell=true", admin, nil).body))
	if got := string(shell["adminAccountAt"]); got != `"https://account.example"` {
		t.Errorf("the admin account = %s; want the discovery's, https://account.example", got)
	}
}

// GET /me carries the rights the host's next link starts with, read where a session's nextRights
// are, so the invite shows them before any session is on (D740 §3; the owner, 2026-12-17).
func TestMe_CarriesTheRightsTheHostsLastLinkGave(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	readNext := func() *api.TogetherRightsBody {
		var user api.UserBody
		if err := json.Unmarshal([]byte(harness.do(t, http.MethodGet, "/me", admin, nil).body), &user); err != nil {
			t.Fatal(err)
		}
		return user.NextLinkRights
	}
	if next := readNext(); next == nil || *next != (api.TogetherRightsBody{}) {
		t.Errorf("before any link, /me's nextLinkRights = %+v; want none given", next)
	}
	path := "/together/" + strconv.FormatInt(harness.openTogether(t, admin).Body.SessionID, 10) + "/links"
	body := map[string]any{"hostNote": "Grandma", "rights": map[string]bool{"canPlayPause": true, "canSeek": true}}
	if made := harness.do(t, http.MethodPost, path, admin, body); made.status != http.StatusCreated {
		t.Fatalf("POST %s = %d %s", path, made.status, made.body)
	}
	want := api.TogetherRightsBody{CanPlayPause: true, CanSeek: true}
	if next := readNext(); next == nil || *next != want {
		t.Errorf("after a link given play, pause and seek, /me's nextLinkRights = %+v; want %+v", next, want)
	}
}
