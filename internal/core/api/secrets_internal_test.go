// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"testing"

	"github.com/kstenerud/orpheum/internal/core/secrets"
)

// The DNS provider token is in use only while HTTPS has a public name, whose certificate it
// obtains; every other secret is in use whatever the name, so Services shows the token only where
// it is used (D836 §1).
func TestSecretBody_TheDNSTokenIsInUseOnlyWithAPublicName(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name          secrets.Name
		hasPublicName bool
		want          bool
	}{
		{secrets.DNSProviderToken, false, false},
		{secrets.DNSProviderToken, true, true},
		{secrets.TMDBAPIKey, false, true},
		{secrets.OpenSubtitlesUsername, false, true},
		{secrets.TURNSecret, false, true},
	} {
		if got := secretBody(secrets.Status{Name: test.name}, test.hasPublicName).IsInUse; got != test.want {
			t.Errorf("%s with a public name %v: in use %v, want %v", test.name, test.hasPublicName, got, test.want)
		}
	}
}

// A secret the server makes says only whether it is set: never who set it, nor that it must be
// entered again, since no person can and the server makes it again at its next start (D836 §1).
func TestSecretBody_OneTheServerMakesSaysOnlyWhetherItIsSet(t *testing.T) {
	t.Parallel()
	userID := int64(1)
	body := secretBody(secrets.Status{
		Name: secrets.TURNSecret, IsSet: true, NeedsReentry: true, SetByUserID: &userID, SetAt: 5, LastChars: "WXYZ",
	}, false)
	if !body.IsMadeByServer || !body.IsSet || body.NeedsReentry || body.SetByUserID != nil || body.SetAtMs != 0 ||
		body.LastChars != "" {
		t.Errorf("the TURN secret is shown as %+v; want made by the server, set, and nothing more", body)
	}
}
