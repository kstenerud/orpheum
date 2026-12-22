// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/ownrelay"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/relay/relaypair"
)

// harnessOwnRelay is the own relay as the API serves it, its pairing faked: the code it returns
// pairs with any relay at 203.0.113.9, another code is refused, and the address 203.0.113.10 is
// not reached. Its test does not run, so a pairing stays untested.
func harnessOwnRelay(
	t *testing.T, files ownrelay.Files, sealed ownrelay.Secrets, rates ownrelay.Rates, now clock.Clock,
) (*ownrelay.Service, string) {
	t.Helper()
	code, err := relaypair.NewCode(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	publicKey, _, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	fingerprinted, err := proof.ParseKey(publicKey)
	if err != nil {
		t.Fatal(err)
	}
	service, err := ownrelay.New(t.Context(), ownrelay.Parts{
		Files: files, Secrets: sealed, Rates: rates, Clock: now, Logger: slog.New(slog.DiscardHandler),
		CoreID: "core-under-test",
		Pair: func(_ context.Context, address, typedCode, coreID string) (ownrelay.Paired, error) {
			if address == "203.0.113.10:443" {
				return ownrelay.Paired{}, errors.New("reach the relay: connection refused")
			}
			if typedCode != code {
				return ownrelay.Paired{}, ownrelay.ErrCodeRefused
			}
			return ownrelay.Paired{
				Household: relaypair.Household(coreID), Secret: secrets.NewValue(strings.Repeat("s", 32)),
				PublicKey: fingerprinted, FingerprintText: proof.FingerprintText(fingerprinted),
			}, nil
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	return service, code
}

func ownRelayOf(t *testing.T, got response) api.OwnRelayBody {
	t.Helper()
	if got.status != http.StatusOK {
		t.Fatalf("own relay: %d %s", got.status, got.body)
	}
	var body api.OwnRelayBody
	if err := json.Unmarshal([]byte(got.body), &body); err != nil {
		t.Fatal(err)
	}
	return body
}

// An admin pairs the core with its own relay by address and code, and the page shows it paired and
// not yet tested, so not yet handed out; a wrong code, an address that is not an IP and a relay not
// reached are refused at the field to mend, keeping no relay.
func TestOwnRelay_AnAdminPairsItAndSeesItsStanding(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)

	if before := ownRelayOf(t, harness.do(t, http.MethodGet, "/system/own-relay", admin, nil)); before.IsPaired {
		t.Fatalf("before pairing: %+v; want no relay", before)
	}
	pairing := func(address, code string) map[string]string {
		return map[string]string{"address": address, "code": code}
	}
	wantInvalidAt(t, harness.do(t, http.MethodPost, "/system/own-relay", admin,
		pairing("relay.example.com", harness.ownRelayCode)), http.StatusUnprocessableEntity, "body.address")
	wrong, err := relaypair.NewCode(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	wantInvalidAt(t, harness.do(t, http.MethodPost, "/system/own-relay", admin, pairing("203.0.113.9", wrong)),
		http.StatusUnprocessableEntity, "body.code")
	wantError(t, harness.do(t, http.MethodPost, "/system/own-relay", admin,
		pairing("203.0.113.10", harness.ownRelayCode)), http.StatusBadGateway, api.CodeProviderError)
	if refused := ownRelayOf(t, harness.do(t, http.MethodGet, "/system/own-relay", admin, nil)); refused.IsPaired {
		t.Fatalf("after refusals: %+v; want no relay", refused)
	}

	paired := ownRelayOf(t, harness.do(t, http.MethodPost, "/system/own-relay", admin,
		pairing("203.0.113.9", harness.ownRelayCode)))
	if !paired.IsPaired || paired.Address != "203.0.113.9:443" || paired.Fingerprint == "" ||
		paired.PairedAtMs != harness.clock.Now().UnixMilli() || paired.Test != "untested" || paired.TestedAtMs != 0 ||
		paired.IsHandedOut {
		t.Fatalf("after pairing: %+v; want the relay paired, untested, not handed out", paired)
	}
	if shown := ownRelayOf(t, harness.do(t, http.MethodGet, "/system/own-relay", admin, nil)); shown != paired {
		t.Fatalf("the page's standing %+v; want what the pairing answered, %+v", shown, paired)
	}

	unpaired := harness.do(t, http.MethodDelete, "/system/own-relay", admin, nil)
	if unpaired.status != http.StatusNoContent {
		t.Fatalf("DELETE /system/own-relay = %d %s", unpaired.status, unpaired.body)
	}
	if after := ownRelayOf(t, harness.do(t, http.MethodGet, "/system/own-relay", admin, nil)); after.IsPaired {
		t.Fatalf("after unpairing: %+v; want no relay", after)
	}
}

// Only an admin sees or pairs the own relay.
func TestOwnRelay_IsAnAdminsAlone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	stranger := harness.signInStranger(t, admin)
	for _, method := range []string{http.MethodGet, http.MethodPost, http.MethodDelete} {
		var body any
		if method == http.MethodPost {
			body = map[string]string{"address": "203.0.113.9", "code": harness.ownRelayCode}
		}
		wantError(t, harness.do(t, method, "/system/own-relay", stranger, body), http.StatusForbidden,
			api.CodeForbidden)
	}
	if standing := ownRelayOf(t, harness.do(t, http.MethodGet, "/system/own-relay", admin, nil)); standing.IsPaired {
		t.Fatalf("a stranger paired the relay: %+v", standing)
	}
}
