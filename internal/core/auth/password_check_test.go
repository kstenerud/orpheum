// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
)

// A signed-in person's own password, asked again before something that matters (a restore, linking a
// discovery, a rename), has a limit of its own: past the failed sign-in limit within its window it is
// refused unchecked, the right one too, and the person still signs in; the limit lifts after the window
// (file-picker.md §10: CheckPassword had no limit, and each try costs Argon2id's memory).
func TestCheckPassword_LimitsWrongPasswordsApartFromSigningIn(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	const limit = 3
	settingstest.Set(t, fixture.settings, settings.SignInFailureLimit, fmt.Sprint(limit))
	settingstest.Set(t, fixture.settings, settings.SignInFailureWindowSeconds, "300")
	admin := fixture.createUser(t, "owner", "right", RoleAdmin)
	other := fixture.createUser(t, "partner", "right", RoleUser)
	for range limit {
		if err := fixture.service.CheckPassword(ctx, admin, "wrong"); !errors.Is(err, ErrWrongPassword) {
			t.Fatalf("a wrong password: %v, want ErrWrongPassword", err)
		}
	}
	if err := fixture.service.CheckPassword(ctx, admin, "right"); !errors.Is(err, ErrTooManyPasswordChecks) {
		t.Errorf("the right password after %d wrong ones: %v, want ErrTooManyPasswordChecks", limit, err)
	}
	if err := fixture.service.CheckPassword(ctx, other, "right"); err != nil {
		t.Errorf("another person's own check: %v, want nil", err)
	}
	if _, err := fixture.service.SignIn(ctx, "owner", "right", "198.51.100.1", laptop); err != nil {
		t.Errorf("signing in once the checks are limited: %v, want signed in", err)
	}
	fixture.clock.Advance(301 * time.Second)
	if err := fixture.service.CheckPassword(ctx, admin, "right"); err != nil {
		t.Errorf("the right password after the window: %v, want nil", err)
	}
}

// A right password withdraws its attempt, so checks that pass never add up to the limit.
func TestCheckPassword_ARightPasswordCountsNothing(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	settingstest.Set(t, fixture.settings, settings.SignInFailureLimit, "2")
	admin := fixture.createUser(t, "owner", "right", RoleAdmin)
	for index := range 5 {
		if err := fixture.service.CheckPassword(ctx, admin, "right"); err != nil {
			t.Fatalf("check %d of the right password: %v", index+1, err)
		}
	}
}

// Failed sign-ins in the person's name, however many, do not lock them out of the check: its count is
// its own.
func TestCheckPassword_FailedSignInsDoNotCountAgainstIt(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	settingstest.Set(t, fixture.settings, settings.SignInFailureLimit, "2")
	settingstest.Set(t, fixture.settings, settings.SignInFailureWindowSeconds, "3600")
	admin := fixture.createUser(t, "owner", "right", RoleAdmin)
	for range 3 {
		//nolint:errcheck // failing on purpose
		_, _ = fixture.service.SignIn(ctx, "owner", "wrong", "198.51.100.1", laptop)
	}
	if err := fixture.service.CheckPassword(ctx, admin, "right"); err != nil {
		t.Errorf("the check after failed sign-ins: %v, want nil", err)
	}
}
