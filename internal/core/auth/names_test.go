// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"bytes"
	"errors"
	"testing"

	"github.com/kstenerud/orpheum/discovery/proof"
)

// anotherAdmin is the id of an admin renaming someone who is not them: none of the fixture's people.
const anotherAdmin int64 = 0

// A name made or changed holds ASCII letters, digits, '-', '_' and '.' alone, wherever a name enters:
// a person the admin makes, an invitation's, a rename and an operator's reset (D738 §1).
func TestNames_ANewNameHoldsOnlyLettersDigitsAndThreeSymbols(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	for _, good := range []string{"Sam", "sam.2", "a-b_c"} {
		if err := checkNewName(good); err != nil {
			t.Errorf("%q: %v, want it allowed", good, err)
		}
	}
	for _, bad := range []string{"sam@example.com", "sam smith", "sämi", "sam+1"} {
		if err := checkNewName(bad); !errors.Is(err, ErrBadName) {
			t.Errorf("%q: %v, want ErrBadName", bad, err)
		}
	}
	if _, err := fixture.service.CreateUser(ctx, NewUser{
		Name: "sam@example.com", Password: "pw", Role: RoleUser,
	}); !errors.Is(err, ErrBadName) {
		t.Errorf("making a person: %v, want ErrBadName", err)
	}
	_, link, err := fixture.service.Invite(ctx,
		NewInvitation{Role: RoleUser, AdminNote: "a friend", Origin: testOrigin},
	)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = fixture.service.Register(ctx, link.Secret, "sam smith", "pw", laptop); !errors.Is(err, ErrBadName) {
		t.Errorf("accepting an invitation: %v, want ErrBadName", err)
	}
	id := fixture.createUser(t, "sam", "pw", RoleUser)
	if _, err := fixture.service.RenameUser(ctx, anotherAdmin, id, "sam@example.com", ""); !errors.Is(err, ErrBadName) {
		t.Errorf("renaming: %v, want ErrBadName", err)
	}
	if _, err := fixture.service.ResetAdmin(ctx, "root@example.com", "pw"); !errors.Is(err, ErrBadName) {
		t.Errorf("an operator's reset making the admin: %v, want ErrBadName", err)
	}
}

// Renaming themselves, an admin gives their password and their away-from-home key is made again from
// the new name, under which a sign-in from away finds them; the wrong password renames nothing (D738
// §2).
func TestRenameUser_OfThemselvesMakesTheirKeyFromTheNewName(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	fixture.service.SetRealm("karlnas")
	id := fixture.createUser(t, "karl", "a password", RoleAdmin)
	if _, err := fixture.service.RenameUser(ctx, id, id, "kay", "a guess"); !errors.Is(err, ErrWrongPassword) {
		t.Errorf("with the wrong password: %v, want ErrWrongPassword", err)
	}
	if key := karlsKey(t, fixture.service, "karlnas"); !bytes.Equal(key, karlsPersonKey("a password")) {
		t.Fatal("a refused rename changed karl's name or key")
	}
	isDropped, err := fixture.service.RenameUser(ctx, id, id, "kay", "a password")
	if err != nil || isDropped {
		t.Fatalf("renaming themselves: %t, %v; want renamed, no key dropped", isDropped, err)
	}
	want := proof.PersonKey(fixtureKeySalt, "kay", "a password")
	if key := keyOf(t, fixture.service, "karlnas", "kay"); !bytes.Equal(key, want) {
		t.Errorf("under the new name the key is %x, want the new name's %x", key, want)
	}
}

// Renaming someone else, whose password the core does not have, deletes their away-from-home key,
// which proves the old name alone, and says so; a change of case alone keeps it, as a sign-in from
// away lower-cases the name (D738 §2).
func TestRenameUser_OfSomeoneElseDropsTheirKeyUnlessOnlyTheCaseChanges(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	fixture.service.SetRealm("karlnas")
	id := fixture.createUser(t, "karl", "a password", RoleUser)
	isDropped, err := fixture.service.RenameUser(ctx, anotherAdmin, id, "Karl", "")
	if err != nil || isDropped {
		t.Fatalf("a change of case: %t, %v; want renamed, no key dropped", isDropped, err)
	}
	if key := keyOf(t, fixture.service, "karlnas", "Karl"); !bytes.Equal(key, karlsPersonKey("a password")) {
		t.Error("a change of case lost the key")
	}
	isDropped, err = fixture.service.RenameUser(ctx, anotherAdmin, id, "kay", "")
	if err != nil || !isDropped {
		t.Fatalf("a new name: %t, %v; want renamed and the key dropped", isDropped, err)
	}
	if has, hasErr := fixture.service.HasPersonKey(ctx, id); hasErr != nil || has {
		t.Errorf("after a new name, a key: %t, %v; want none", has, hasErr)
	}
	isDropped, err = fixture.service.RenameUser(ctx, anotherAdmin, id, "kai", "")
	if err != nil || isDropped {
		t.Errorf("with no key left to drop: %t, %v; want none dropped", isDropped, err)
	}
}
