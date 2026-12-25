// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"errors"
	"testing"
)

// Nothing checks watching from away, downloading or deleting media, so no role is given a capability
// for them (D859 §1): an admin's role asking one is refused, as any capability outside the set is.
func TestCreateRole_RefusesTheCapabilitiesNothingChecks(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	for _, capability := range []string{"remoteAccess", "download", "deleteMedia"} {
		change := RoleChange{Name: "kids " + capability, Capabilities: []string{capability}}
		_, err := fixture.service.CreateRole(t.Context(), change)
		if !errors.Is(err, ErrBadRole) {
			t.Errorf("a role given %q: %v, want ErrBadRole", capability, err)
		}
	}
	hosts := RoleChange{Name: "hosts", Capabilities: []string{capabilityHostWatchTogether}}
	if _, err := fixture.service.CreateRole(t.Context(), hosts); err != nil {
		t.Errorf("a role given %q: %v, want it made", capabilityHostWatchTogether, err)
	}
}
