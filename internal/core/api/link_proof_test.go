// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/discovery/link"
	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
)

// A client reaching the core directly by a link is answered with the core's key and the link's proof
// of it over the client's nonce, which a holder of the link alone can check (D776 §10, §12); a hash
// no live link has is refused as a wrong secret, and a nonce not of 32 bytes as malformed.
func TestLinkProof_ProvesTheCoresKeyToTheLinksHolder(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	invitation := harness.invite(t, admin, "user", "the partner")
	read, err := link.Read(invitation.Link.Link)
	if err != nil {
		t.Fatal(err)
	}
	root, err := read.Root()
	if err != nil {
		t.Fatal(err)
	}
	nonce := bytes.Repeat([]byte{7}, 32)
	encodedNonce := base64.RawURLEncoding.EncodeToString(nonce)
	answer := harness.do(t, http.MethodPost, "/link-proof", "",
		map[string]string{"hash": root.LocateHash(), "nonce": encodedNonce})
	var proven api.LinkProofOutput
	decodeErr := json.Unmarshal([]byte(answer.body), &proven.Body)
	if decodeErr != nil || answer.status != http.StatusOK {
		t.Fatalf("POST /link-proof = %d %s", answer.status, answer.body)
	}
	encoding, keyErr := base64.RawURLEncoding.DecodeString(proven.Body.PublicKey)
	mac, macErr := base64.RawURLEncoding.DecodeString(proven.Body.Proof)
	if keyErr != nil || macErr != nil {
		t.Fatalf("the key %q or the proof %q is not base64url", proven.Body.PublicKey, proven.Body.Proof)
	}
	key, err := proof.ParseKey(encoding)
	if err != nil {
		t.Fatal(err)
	}
	if !root.VerifyDirectProof(proven.Body.CoreID, nonce, key, mac) {
		t.Errorf("the link's proof %q does not hold for the key it came with", proven.Body.Proof)
	}
	other := bytes.Repeat([]byte{8}, 32)
	if root.VerifyDirectProof(proven.Body.CoreID, other, key, mac) {
		t.Error("the proof holds for a nonce the client did not send")
	}

	wantError(t, harness.do(t, http.MethodPost, "/link-proof", "",
		map[string]string{"hash": "not-a-links-hash", "nonce": encodedNonce}), http.StatusNotFound, api.CodeNotFound)
	wantError(t, harness.do(t, http.MethodPost, "/link-proof", "",
		map[string]string{"hash": root.LocateHash(), "nonce": "c2hvcnQ"}),
		http.StatusUnprocessableEntity, api.CodeInvalidRequest)
}

// A wrong secret is answered 404, and for auth.LinkWait after it every request for a link from the
// same address is answered the same, unread, a right secret too, at any of the core's link
// endpoints; nothing says which it was. Network shows the core's count (D778 §1, §2).
func TestLinkFailures_AWrongSecretIs404AndItsAddressGetsOnly404ForFiveSeconds(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	invitation := harness.invite(t, admin, "user", "the partner")
	byLink := func(secret string) response {
		return harness.do(t, http.MethodPost, "/registration/link", "", map[string]string{"secret": secret})
	}
	wrong := byLink("WRONGSECRET")
	wantError(t, wrong, http.StatusNotFound, api.CodeNotFound)
	waited := byLink(invitation.Link.Secret)
	if waited.status != wrong.status || waited.body != wrong.body || waited.header.Get("Retry-After") != "" {
		t.Errorf("a right secret while its address waits = %d %s (Retry-After %q); want the wrong one's %d %s",
			waited.status, waited.body, waited.header.Get("Retry-After"), wrong.status, wrong.body)
	}
	registered := harness.do(t, http.MethodPost, "/registration", "", map[string]any{
		"secret": invitation.Link.Secret, "name": "partner", "password": "partner-password", "device": testDevice,
	})
	if registered.status != wrong.status || registered.body != wrong.body {
		t.Errorf("registering while the address waits = %d %s; want the wrong secret's", registered.status,
			registered.body)
	}
	harness.clock.Advance(auth.LinkWait)
	if right := byLink(invitation.Link.Secret); !strings.Contains(right.body, `"isInvitation":true`) {
		t.Errorf("a right secret once the wait is over = %d %s, want it answered", right.status, right.body)
	}
	if system := harness.do(t, http.MethodGet, "/system/discovery", admin, nil); !strings.Contains(system.body,
		`"wrongLinkSecretsLastHour":1`) {
		t.Errorf("GET /system/discovery = %s, want the one wrong link secret counted, not the requests that waited",
			system.body)
	}
}
