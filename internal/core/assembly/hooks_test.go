// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import "testing"

// Every hook a service's constructor could not take, since what it calls is made after the service,
// is set by the server's wiring: one left at its no-op would fail silently, the feature just not
// happening (architecture audit item 7). Each such service names its own unset hooks (Unwired).
func TestBuild_WiresEveryHookTheServerNeeds(t *testing.T) {
	t.Parallel()
	services, err := Build(t.Context(), testParts(t))
	if err != nil {
		t.Fatal(err)
	}
	for service, unwired := range map[string][]string{
		"the Watch Together hub": services.API.Together.Unwired(),
	} {
		if len(unwired) != 0 {
			t.Errorf("%s has %v unset", service, unwired)
		}
	}
}
