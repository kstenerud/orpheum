// SPDX-License-Identifier: AGPL-3.0-or-later

package single

import (
	"crypto/rand"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
)

// makeKey makes a key as `orpheum discovery key` does, at the stage's time.
func (built *stage) makeKey(t *testing.T) string {
	t.Helper()
	made, err := MakeKey(built.discovery.parts.Store, built.clock(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return made
}

// claimWith posts a claim by key, returning the status and the refusal's code.
func (built *stage) claimWith(t *testing.T, token, typed string) (int, string) {
	t.Helper()
	return built.refusalOf(t, http.MethodPost, discoveryproto.PathClaim, token, discoveryproto.ClaimRequest{Key: typed})
}

func TestClaimByKey_TakesOnlyTheLiveKeyOnceInItsHour(t *testing.T) {
	t.Parallel()
	built := newStage(t)
	signer := newKey(t)
	_, enrolled := built.enrol(t, signer)
	token := built.session(t, signer, enrolled.CoreID)
	if status, code := built.claimWith(t, token, "0000-0000-0000-0000"); status != http.StatusForbidden ||
		code != discoveryproto.RefusalWrongKey {
		t.Errorf("a key while none was made = %d %q; want 403 %s", status, code, discoveryproto.RefusalWrongKey)
	}
	expiring := built.makeKey(t)
	built.advance(keyLasts)
	token = built.session(t, signer, enrolled.CoreID)
	if status, code := built.claimWith(t, token, expiring); status != http.StatusForbidden ||
		code != discoveryproto.RefusalWrongKey {
		t.Errorf("a key after its hour = %d %q; want 403 %s", status, code, discoveryproto.RefusalWrongKey)
	}
	replaced := built.makeKey(t)
	made := built.makeKey(t)
	if status, code := built.claimWith(t, token, replaced); status != http.StatusForbidden ||
		code != discoveryproto.RefusalWrongKey {
		t.Errorf("a key a newer one replaced = %d %q; want 403 %s", status, code, discoveryproto.RefusalWrongKey)
	}
	// Typed as a person types it: lower case, no dashes.
	if status, code := built.claimWith(t, token, strings.ToLower(strings.ReplaceAll(made, "-", ""))); status !=
		http.StatusOK {
		t.Fatalf("the live key = %d %q; want 200", status, code)
	}
	var status discoveryproto.StatusResponse
	built.call(t, http.MethodGet, discoveryproto.PathStatus, token, nil, &status)
	if status.State != discoveryproto.StateClaimed || status.ClaimCode != "" {
		t.Errorf("once claimed by its key the status is %+v; want claimed, with no code", status)
	}
	if got, code := built.claimWith(t, token, made); got != http.StatusConflict {
		t.Errorf("the key again, for a claimed core = %d %q; want 409", got, code)
	}
	record, err := built.discovery.parts.Store.Read()
	if err != nil {
		t.Fatal(err)
	}
	if record.Key != nil {
		t.Errorf("the claim left the key %+v; want it spent", record.Key)
	}
}

func TestClaimByKey_TenWrongTriesSpendTheKey(t *testing.T) {
	t.Parallel()
	built := newStage(t)
	signer := newKey(t)
	_, enrolled := built.enrol(t, signer)
	token := built.session(t, signer, enrolled.CoreID)
	made := built.makeKey(t)
	for range keyTries {
		if status, _ := built.claimWith(t, token, "not a key"); status != http.StatusForbidden {
			t.Fatalf("a wrong key = %d; want 403", status)
		}
	}
	if status, code := built.claimWith(t, token, made); status != http.StatusForbidden ||
		code != discoveryproto.RefusalWrongKey {
		t.Errorf("the key after %d wrong tries = %d %q; want 403 %s", keyTries, status, code,
			discoveryproto.RefusalWrongKey)
	}
}

func TestMakeKey_KeepsOnlyTheKeysVerifier(t *testing.T) {
	t.Parallel()
	built := newStage(t)
	made := built.makeKey(t)
	record, err := built.discovery.parts.Store.Read()
	if err != nil {
		t.Fatal(err)
	}
	kept, err := json.Marshal(record)
	if err != nil {
		t.Fatal(err)
	}
	if record.Key == nil || strings.Contains(string(kept), strings.ReplaceAll(made, "-", "")) {
		t.Errorf("the record kept %s; want the key's verifier, not the key", kept)
	}
}
