// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
)

// listedCastKeeping is the one cast GET /me/casts lists for the device token signed in on, the page
// sending kept back in the cast memberships header (none for "").
func (harness testHarness) listedCastKeeping(t *testing.T, token, kept string) api.CastBody {
	t.Helper()
	header := http.Header{}
	if kept != "" {
		header.Set(api.CastMembershipsHeaderName, kept)
	}
	listed := harness.doWithHeader(t, http.MethodGet, "/me/casts", token, header, nil)
	var mine api.MyCastsOutput
	if err := json.Unmarshal([]byte(listed.body), &mine.Body); err != nil || listed.status != http.StatusOK ||
		len(mine.Body.Casts) != 1 {
		t.Fatalf("GET /me/casts = %d %s; want the one cast", listed.status, listed.body)
	}
	return mine.Body.Casts[0]
}

// keptPair is the header's pair for cast: its id, the session given and the credential given.
func keptPair(cast api.CastBody, sessionID int64, credential string) string {
	return fmt.Sprintf("%d:%d:%s", cast.CastID, sessionID, credential)
}

// A remote's page loaded again, sending back the credential and session it was handed for its cast,
// is handed the same credential while the cast stays in that session and the hub admits it, as its
// receiver is (the owner, 2026-12-03): a new one at every load pushed older ones out of the few the
// hub keeps per cast. A pair named for a cast not the asker's beside it gains nothing.
func TestCast_AListHandsBackTheCredentialItsPageKeeps(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	started, tokens, _ := harness.sessionWithNothingOn(t)
	if started.SessionID == 0 {
		t.Fatal("the cast started naming no session; want the one its credential was made for")
	}
	kept := "999:1:someone-elses, " + keptPair(started, started.SessionID, started.MembershipCredential)
	for range 10 { // past the credentials the hub keeps per cast: each load keeps the same one
		listed := harness.listedCastKeeping(t, tokens[0], kept)
		if listed.MembershipCredential != started.MembershipCredential || listed.SessionID != started.SessionID {
			t.Fatalf("GET /me/casts sending the kept pair listed session %d, the same credential %v; "+
				"want the same credential in session %d", listed.SessionID,
				listed.MembershipCredential == started.MembershipCredential, started.SessionID)
		}
	}
}

// A page sending a pair the cast cannot keep, or none, or one not as described, is handed a new
// credential, never an error: the cast is in another session than the pair's, or the credential is
// not one the hub keeps for it.
func TestCast_AListHandsANewCredentialForAPairItCannotKeep(t *testing.T) {
	t.Parallel()
	for name, kept := range map[string]func(api.CastBody) string{
		"none":             func(api.CastBody) string { return "" },
		"not as described": func(started api.CastBody) string { return started.MembershipCredential },
		"session not a number": func(started api.CastBody) string {
			return fmt.Sprintf("%d:x:%s", started.CastID, started.MembershipCredential)
		},
		"another session": func(started api.CastBody) string {
			return keptPair(started, started.SessionID+1, started.MembershipCredential)
		},
		"not the hub's": func(started api.CastBody) string {
			return keptPair(started, started.SessionID, "never-handed")
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			harness := newHarness(t)
			started, tokens, _ := harness.sessionWithNothingOn(t)
			listed := harness.listedCastKeeping(t, tokens[0], kept(started))
			if listed.MembershipCredential == "" || listed.MembershipCredential == started.MembershipCredential ||
				listed.MembershipCredential == "never-handed" || listed.SessionID != started.SessionID {
				t.Errorf("GET /me/casts sending %s listed session %d, a new credential %v; want a new one in "+
					"session %d", name, listed.SessionID, listed.MembershipCredential != started.MembershipCredential,
					started.SessionID)
			}
		})
	}
}

// A credential the hub has let go is not handed back though its pair is sent: the page's loads
// without it pushed it out of the few the hub keeps per cast.
func TestCast_AListHandsANewCredentialForOneTheHubLetGo(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	started, tokens, _ := harness.sessionWithNothingOn(t)
	for range 10 { // past the credentials the hub keeps per cast
		harness.listedCastKeeping(t, tokens[0], "")
	}
	kept := keptPair(started, started.SessionID, started.MembershipCredential)
	listed := harness.listedCastKeeping(t, tokens[0], kept)
	if listed.MembershipCredential == started.MembershipCredential {
		t.Error("GET /me/casts handed back a credential the hub let go; want a new one")
	}
}

// The remote's play, sending its kept pair, is answered with the same credential, as its list is: an
// answer minting one at each film pushed the remote's and the receiver's out of the few the hub keeps.
func TestCast_PlayHandsBackTheCredentialItsPageKeeps(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	started, tokens, _ := harness.sessionWithNothingOn(t)
	playPath := fmt.Sprintf("/me/casts/%d/play", started.CastID)
	header := http.Header{api.CastMembershipsHeaderName: {
		keptPair(started, started.SessionID, started.MembershipCredential),
	}}
	for range 10 {
		played := harness.doWithHeader(t, http.MethodPost, playPath, tokens[0], header, map[string]any{"fileId": 1})
		var body api.CastBody
		if err := json.Unmarshal([]byte(played.body), &body); err != nil || played.status != http.StatusOK ||
			body.MembershipCredential != started.MembershipCredential {
			t.Fatalf("POST %s sending the kept pair = %d, the same credential %v; want it", playPath,
				played.status, body.MembershipCredential == started.MembershipCredential)
		}
	}
}
