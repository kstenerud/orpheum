// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/internal/core/api"
)

// scannedServiceCodes is the paid service with one television waiting with abcd-efgh, as a core claims
// a scanned code from it: with no nonce, its key's hash read from the television's QR code (D321).
type scannedServiceCodes struct {
	waiting   discoveryproto.DeviceCodeClaimResponse
	activated []string
	// handOffs are the hand-offs' codes each activation sealed to the television, which it takes its
	// session by (POST /session/redeem).
	handOffs []string
	refused  []string
}

func (codes *scannedServiceCodes) ClaimDeviceCode(
	_ context.Context, code, _ string,
) (discoveryproto.DeviceCodeClaimResponse, bool, error) {
	return codes.waiting, code == "abcd-efgh", nil
}

func (codes *scannedServiceCodes) ActivateDeviceCode(_ context.Context, code, _, handOffCode, _ string) error {
	codes.activated = append(codes.activated, code)
	codes.handOffs = append(codes.handOffs, handOffCode)
	return nil
}

// newScannedServiceCodes is the paid service with a television of platform waiting with abcd-efgh,
// served to harness's core, and the hash of its key its QR code shows.
func newScannedServiceCodes(t *testing.T, harness testHarness, platform string) (*scannedServiceCodes, string) {
	t.Helper()
	private, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	publicKey := base64.RawURLEncoding.EncodeToString(private.PublicKey().Bytes())
	codes := &scannedServiceCodes{waiting: discoveryproto.DeviceCodeClaimResponse{
		PublicKey: publicKey, Platform: platform, AskedSecondsAgo: 5,
	}}
	harness.authService.ClaimDeviceCodesFrom(codes)
	keyHash, err := proof.DeviceKeyHash(publicKey)
	if err != nil {
		t.Fatal(err)
	}
	return codes, keyHash
}

func (codes *scannedServiceCodes) RefuseDeviceCode(_ context.Context, code string) error {
	codes.refused = append(codes.refused, code)
	return nil
}

// A code scanned from a television's QR code, with its key's hash, is shown with no check code and the
// television named by its platform, and activated by one answer; a hash naming another key is refused
// as another device, and the code ended (D321).
func TestActivation_AScannedCodeNeedsNoCheckCodeAndOnlyItsKeyIsActivated(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	codes, keyHash := newScannedServiceCodes(t, harness, "Tizen")
	entered := harness.do(t, http.MethodPost, "/pairings/code", admin,
		map[string]any{"code": "abcd-efgh", "keyHash": keyHash})
	var claim api.ActivationOutput
	if err := json.Unmarshal([]byte(entered.body), &claim.Body); err != nil || entered.status != http.StatusOK ||
		claim.Body.CheckCode != "" || claim.Body.DeviceName != "Tizen" {
		t.Fatalf("POST /pairings/code with the key's hash = %d %s; want no check code, the TV named Tizen",
			entered.status, entered.body)
	}
	if answered := harness.do(t, http.MethodPost, "/pairings/check", admin,
		map[string]any{"code": "abcd-efgh", "isMatch": true}); answered.status != http.StatusNoContent ||
		len(codes.activated) != 1 {
		t.Errorf("activating the scanned code = %d %s, activated %v", answered.status, answered.body, codes.activated)
	}
	other := harness.do(t, http.MethodPost, "/pairings/code", admin,
		map[string]any{"code": "abcd-efgh", "keyHash": "AAAAAAAAAAAAAAAAAAAAAA"})
	wantError(t, other, http.StatusConflict, api.CodeConflict)
	if len(codes.refused) != 1 {
		t.Errorf("refused %v; want the code whose key the hash does not name ended", codes.refused)
	}
}
