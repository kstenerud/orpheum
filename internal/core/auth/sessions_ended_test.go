// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"context"
	"errors"
	"log/slog"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/events"
)

// toldEnded has service tell a sealed bus's sessions-ended topic, and returns what it
// was told; check, when given, runs as each value is told.
func toldEnded(
	t *testing.T, service *Service, check func(context.Context, events.SessionsEnded),
) *[]events.SessionsEnded {
	t.Helper()
	bus := events.New(slog.New(slog.DiscardHandler), events.InSubscriptionOrder)
	told := &[]events.SessionsEnded{}
	if err := bus.SessionsEnded.Subscribe(func(ctx context.Context, ended events.SessionsEnded) {
		*told = append(*told, ended)
		if check != nil {
			check(ctx, ended)
		}
	}); err != nil {
		t.Fatal(err)
	}
	bus.Seal()
	service.TellsSessionsEndedTo(bus.SessionsEnded)
	return told
}

// sessionKeyOf is the session key token signs in by, which a sessions-ended value names it by.
func sessionKeyOf(t *testing.T, service *Service, token string) string {
	t.Helper()
	principal, err := service.Authenticate(t.Context(), token)
	if err != nil {
		t.Fatal(err)
	}
	return principal.SessionKey
}

// wantTold fails unless told is one value, of userID's sessions keys, in any order.
func wantTold(t *testing.T, how string, told []events.SessionsEnded, userID int64, keys ...string) {
	t.Helper()
	if len(told) != 1 {
		t.Fatalf("%s told %d values %+v; want one", how, len(told), told)
	}
	got := slices.Sorted(slices.Values(told[0].SessionKeys))
	slices.Sort(keys)
	if told[0].UserID != userID || !slices.Equal(got, keys) {
		t.Errorf("%s told %+v; want person %d's sessions %q", how, told[0], userID, keys)
	}
}

// A removed device's sessions are told ended, by their keys, once the removal is committed: a listener
// told finds them already signed out (D621 §2).
func TestRemoveDevice_PublishesTheSessionsEndedAfterTheirCommit(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	id := fixture.createUser(t, "partner", "pw", RoleUser)
	_, television := phoneAndTelevision(t, fixture.service, id)
	televisionKey := sessionKeyOf(t, fixture.service, television)
	televisionID, err := fixture.service.Authenticate(t.Context(), television)
	if err != nil {
		t.Fatal(err)
	}
	told := toldEnded(t, fixture.service, func(ctx context.Context, _ events.SessionsEnded) {
		if _, err := fixture.service.Authenticate(ctx, television); !errors.Is(err, ErrNotAuthenticated) {
			t.Errorf("the television's session as its end was told: %v; want already signed out", err)
		}
	})
	if _, err := fixture.service.RemoveDevice(t.Context(), id, televisionID.DeviceID); err != nil {
		t.Fatal(err)
	}
	wantTold(t, "removing the television", *told, id, televisionKey)
	if got := (*told)[0].DevicesRemoved; !slices.Equal(got, []int64{televisionID.DeviceID}) {
		t.Errorf("removing the television told devices %v removed; want it, %d (D877)", got, televisionID.DeviceID)
	}
}

// A device removed with no session of it live is told removed all the same: a Watch Together session
// it hosts ends with it (D877). Ended any other way, sessions name no device removed, their devices
// staying listed.
func TestSessionsEnded_ADeviceRemovedIsToldWithNoSessionLeftAndNoOtherWayNamesOne(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	id := fixture.createUser(t, "partner", "pw", RoleUser)
	phone, television := phoneAndTelevision(t, fixture.service, id)
	televisionID, err := fixture.service.Authenticate(t.Context(), television)
	if err != nil {
		t.Fatal(err)
	}
	told := toldEnded(t, fixture.service, nil)
	if _, err = fixture.service.SignOutElsewhere(t.Context(), id, phone); err != nil {
		t.Fatal(err)
	}
	if len(*told) != 1 || len((*told)[0].DevicesRemoved) != 0 {
		t.Fatalf("signing out elsewhere told %+v; want one value, no device removed", *told)
	}
	if _, err = fixture.service.RemoveDevice(t.Context(), id, televisionID.DeviceID); err != nil {
		t.Fatal(err)
	}
	if len(*told) != 2 || len((*told)[1].SessionKeys) != 0 ||
		!slices.Equal((*told)[1].DevicesRemoved, []int64{televisionID.DeviceID}) {
		t.Errorf("removing the signed-out television told %+v; want it removed, no session", *told)
	}
}

// However a person's sessions end, the ones that ended are told, by their keys and never their
// tokens, and no other: a sign-out, signing out elsewhere, a changed password and a removed person
// (D621 §1).
func TestSessionsEnded_EveryWayASessionEndsTellsTheSessionsItEnded(t *testing.T) {
	t.Parallel()
	for name, test := range map[string]func(t *testing.T, service *Service, id int64, here, there string) error{
		"a sign-out": func(t *testing.T, service *Service, _ int64, _, there string) error {
			t.Helper()
			return service.SignOut(t.Context(), there)
		},
		"signing out elsewhere": func(t *testing.T, service *Service, id int64, here, _ string) error {
			t.Helper()
			_, err := service.SignOutElsewhere(t.Context(), id, here)
			return err
		},
		"a changed password": func(t *testing.T, service *Service, id int64, here, _ string) error {
			t.Helper()
			return service.ChangePassword(t.Context(), id, "pw", "a-new-longer-password", here)
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			fixture := newFixture(t)
			id := fixture.createUser(t, "partner", "pw", RoleUser)
			here, there := phoneAndTelevision(t, fixture.service, id)
			thereKey := sessionKeyOf(t, fixture.service, there)
			told := toldEnded(t, fixture.service, nil)
			if err := test(t, fixture.service, id, here, there); err != nil {
				t.Fatal(err)
			}
			wantTold(t, name, *told, id, thereKey)
			if slices.Contains((*told)[0].SessionKeys, there) {
				t.Error("a session was told by its token; want its key alone")
			}
		})
	}
}

// A person removed has each of their live sessions told ended, and a sign-out of a session already
// over tells nothing.
func TestSessionsEnded_ARemovedPersonsSessionsAreToldAndAnEndedOneIsNot(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	admin := fixture.createUser(t, "owner", "pw", RoleAdmin)
	id := fixture.createUser(t, "partner", "pw", RoleUser)
	phone, television := phoneAndTelevision(t, fixture.service, id)
	phoneKey, televisionKey := sessionKeyOf(t, fixture.service, phone), sessionKeyOf(t, fixture.service, television)
	if err := fixture.service.SignOut(t.Context(), television); err != nil {
		t.Fatal(err)
	}
	told := toldEnded(t, fixture.service, nil)
	if err := fixture.service.SignOut(t.Context(), television); err != nil {
		t.Fatal(err)
	}
	if len(*told) != 0 {
		t.Errorf("signing out a session already over told %+v; want nothing", *told)
	}
	if err := fixture.service.RemoveUser(t.Context(), admin, id); err != nil {
		t.Fatal(err)
	}
	wantTold(t, "removing the person", *told, id, phoneKey)
	if slices.Contains((*told)[0].SessionKeys, televisionKey) {
		t.Error("the session signed out before the removal was told again")
	}
}
