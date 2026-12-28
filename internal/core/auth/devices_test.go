// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// phoneAndTelevision signs a person in on a phone and activates a television by its code (D288), and
// returns the two sessions.
func phoneAndTelevision(t *testing.T, service *Service, userID int64) (phoneToken, televisionToken string) {
	t.Helper()
	phoneToken, television := pairedPhoneAndTelevision(t, service, userID)
	return phoneToken, television.Token
}

// pairedPhoneAndTelevision is phoneAndTelevision with the television's session whole, its device
// secret included.
func pairedPhoneAndTelevision(t *testing.T, service *Service, userID int64) (string, Issued) {
	t.Helper()
	phone, err := service.SignIn(t.Context(), "partner", "pw", "192.0.2.1", NewDevice{Name: "Phone", Platform: "web"})
	if err != nil {
		t.Fatal(err)
	}
	return phone.Token, pairDevice(t, service, [2]int64{userID, userID}, "Living room TV", 0)
}

func TestDevices_AreListedAndARemovedOneIsSignedOutAtItsNextRequest(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	id := fixture.createUser(t, "partner", "pw", RoleUser)
	phone, television := phoneAndTelevision(t, fixture.service, id)
	other := fixture.createUser(t, "owner", "pw", RoleAdmin)
	devices, err := fixture.service.Devices(ctx, id)
	if err != nil || len(devices) != 2 || !devices[0].IsSignedIn || !devices[1].IsSignedIn {
		t.Fatalf("devices = %+v, %v; want the phone and the television, signed in", devices, err)
	}
	televisionID := devices[0].ID
	if devices[0].Name != "Living room TV" {
		televisionID = devices[1].ID
	}
	_, err = fixture.service.RemoveDevice(ctx, other, televisionID)
	if !errors.Is(err, ErrNoDevice) {
		t.Errorf("removing someone else's device: %v, want ErrNoDevice", err)
	}
	err = fixture.service.RenameDevice(ctx, id, televisionID, "Lounge TV")
	if err != nil {
		t.Fatal(err)
	}
	_, err = fixture.service.RemoveDevice(ctx, id, televisionID)
	if err != nil {
		t.Fatal(err)
	}
	_, err = fixture.service.Authenticate(ctx, television)
	if !errors.Is(err, ErrNotAuthenticated) {
		t.Errorf("the removed television's next request: %v, want signed out (D218 §4)", err)
	}
	_, err = fixture.service.Authenticate(ctx, phone)
	if err != nil {
		t.Errorf("the phone after removing the television: %v, want still signed in", err)
	}
	left, err := fixture.service.Devices(ctx, id)
	if err != nil || len(left) != 1 || left[0].Name != "Phone" {
		t.Errorf("devices after removing the television = %+v, %v; want the phone", left, err)
	}
}

func TestSignOutElsewhere_EndsEverySessionButTheAskingOneAndKeepsTheDevicesListed(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	id := fixture.createUser(t, "partner", "pw", RoleUser)
	hereIssued, err := fixture.service.SignIn(ctx, "partner", "pw", "192.0.2.1",
		NewDevice{Name: "Phone", Platform: "web"})
	here := hereIssued.Token
	if err != nil {
		t.Fatal(err)
	}
	secondDevice := NewDevice{Name: "Laptop", Platform: "web"}
	elsewhere, err := tokenOf(fixture.service.SignIn(ctx, "partner", "pw", "192.0.2.1", secondDevice))
	if err != nil {
		t.Fatal(err)
	}
	principal, err := fixture.service.Authenticate(ctx, here)
	if err != nil {
		t.Fatal(err)
	}
	// A second session on this device, which signing out everywhere else kept (the second audit's K1).
	sameDevice, err := tokenOf(fixture.service.SignIn(ctx, "partner", "pw", "192.0.2.1", NewDevice{
		Name: "Phone", Platform: "web", PreviousDeviceID: principal.DeviceID,
		PreviousDeviceProof: hereIssued.DeviceSecret,
	}))
	if err != nil {
		t.Fatal(err)
	}
	sessionsEnded, err := fixture.service.SignOutElsewhere(ctx, id, here)
	if err != nil {
		t.Fatal(err)
	}
	if sessionsEnded != 2 {
		t.Errorf("signing out everywhere else ended %d sessions, it says; want 2, the laptop's and this device's other",
			sessionsEnded)
	}
	_, err = fixture.service.Authenticate(ctx, elsewhere)
	if !errors.Is(err, ErrNotAuthenticated) {
		t.Errorf("the laptop: %v, want signed out", err)
	}
	_, err = fixture.service.Authenticate(ctx, here)
	if err != nil {
		t.Errorf("this device: %v, want still signed in", err)
	}
	if _, err = fixture.service.Authenticate(ctx, sameDevice); !errors.Is(err, ErrNotAuthenticated) {
		t.Errorf("another session on this device: %v, want signed out", err)
	}
	devices, err := fixture.service.Devices(ctx, id)
	if err != nil || len(devices) != 2 {
		t.Fatalf("devices = %+v, %v; want both still listed", devices, err)
	}
	for _, device := range devices {
		if device.IsSignedIn != (device.ID == principal.DeviceID) {
			t.Errorf("%s signed in = %v", device.Name, device.IsSignedIn)
		}
	}
}

func TestSetSoundOffset_IsKeptOnTheDeviceAndOnlyItsOwnerSetsIt(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	id := fixture.createUser(t, "partner", "pw", RoleUser)
	phoneAndTelevision(t, fixture.service, id)
	other := fixture.createUser(t, "owner", "pw", RoleAdmin)
	devices, err := fixture.service.Devices(ctx, id)
	if err != nil || len(devices) == 0 {
		t.Fatalf("devices = %+v, %v; want some", devices, err)
	}
	if err = fixture.service.SetSoundOffset(ctx, other, devices[0].ID, 300); !errors.Is(err, ErrNoDevice) {
		t.Errorf("setting someone else's device: %v, want ErrNoDevice", err)
	}
	if err = fixture.service.SetSoundOffset(ctx, id, devices[0].ID, 450); err != nil {
		t.Fatal(err)
	}
	device, err := fixture.service.database.Read().GetLiveDeviceOfUser(ctx, sqlcgen.GetLiveDeviceOfUserParams{
		ID: devices[0].ID, UserID: &id,
	})
	if err != nil || device.SoundOffsetMs != 450 {
		t.Errorf("the device after = %+v, %v; want 450 ms kept", device, err)
	}
}

func TestDevices_ADeviceWasLastUsedWhenItsLatestSessionWasIssuedOrUsed(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	id := fixture.createUser(t, "partner", "pw", RoleUser)
	firstIssued, err := fixture.service.SignIn(ctx, "partner", "pw", "192.0.2.1", laptop)
	if err != nil {
		t.Fatal(err)
	}
	first := firstIssued.Token
	fixture.clock.Advance(2 * time.Minute)
	principal, err := fixture.service.Authenticate(ctx, first)
	if err != nil {
		t.Fatal(err)
	}
	fixture.clock.Advance(30 * 24 * time.Hour)
	resumed := NewDevice{
		Name: laptop.Name, Platform: laptop.Platform, PreviousDeviceID: principal.DeviceID,
		PreviousDeviceProof: firstIssued.DeviceSecret,
	}
	if _, err = fixture.service.SignIn(ctx, "partner", "pw", "192.0.2.1", resumed); err != nil {
		t.Fatal(err)
	}
	devices, err := fixture.service.Devices(ctx, id)
	if err != nil || len(devices) != 1 {
		t.Fatalf("devices = %+v, %v; want the laptop", devices, err)
	}
	if want := fixture.clock.Now(); !devices[0].LastUsedAt.Equal(want) {
		t.Errorf("last used %v, want %v: the fresh sign-in, not the old session's last use",
			devices[0].LastUsedAt, want)
	}
}

func TestNames_APersonsNameIsCleanedWhereItEntersAndSignsInAsTyped(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	// A right-to-left override, a zero-width space and a control: what the sanitiser removes
	// (D211 §2). Signing in by the name as typed still finds the person.
	const hostile = "  part\u202ener\u200b\u0007 "
	id := fixture.createUser(t, hostile, "pw", RoleUser)
	if _, err := fixture.service.SignIn(ctx, hostile, "pw", "192.0.2.1", NewDevice{Name: "Phone"}); err != nil {
		t.Fatalf("signing in by the name as typed: %v", err)
	}
	accounts, err := fixture.service.Accounts(ctx)
	if err != nil || len(accounts) != 1 || accounts[0].Name != "partner" {
		t.Errorf("accounts = %+v, %v; want the name cleaned to %q", accounts, err, "partner")
	}
	if _, err = fixture.service.RenameUser(ctx, anotherAdmin, id, "\u202epartner-2 ", ""); err != nil {
		t.Fatal(err)
	}
	accounts, err = fixture.service.Accounts(ctx)
	if err != nil || len(accounts) != 1 || accounts[0].Name != "partner-2" {
		t.Errorf("renamed = %+v, %v; want the name cleaned to %q", accounts, err, "partner-2")
	}
}

func TestNames_ADevicesNameAndPlatformAreCleanedWhereTheyEnter(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	id := fixture.createUser(t, "partner", "pw", RoleUser)
	_, err := fixture.service.SignIn(ctx, "partner", "pw", "192.0.2.1",
		NewDevice{Name: "Pho\u202ene\u2066", Platform: "we\u200bb"})
	if err != nil {
		t.Fatal(err)
	}
	asked, err := fixture.service.RequestPairing(ctx, "", "we\u200bb", PreviousDevice{}, "192.0.2.10")
	if err != nil {
		t.Fatal(err)
	}
	claim, err := fixture.service.ClaimPairing(ctx, id, id, asked.Code, "Living\u202e room\u0000")
	if err != nil || claim.DeviceName != "Living room" {
		t.Errorf("the entered device = %+v, %v; want its name cleaned to %q", claim, err, "Living room")
	}
	devices, err := fixture.service.Devices(ctx, id)
	if err != nil || len(devices) != 1 || devices[0].Name != "Phone" || devices[0].Platform != "web" {
		t.Fatalf("devices = %+v, %v; want the phone's name and platform cleaned", devices, err)
	}
	if err = fixture.service.RenameDevice(ctx, id, devices[0].ID, "\u202ePhone 2"); err != nil {
		t.Fatal(err)
	}
	if devices, err = fixture.service.Devices(ctx, id); err != nil || devices[0].Name != "Phone 2" {
		t.Errorf("the renamed device = %+v, %v; want %q", devices, err, "Phone 2")
	}
}

// TestDevices_TwoSignedInDevicesOfOneNameAreToldApartByANumber is D875 §11: the second of a name
// signed in is "(2)" and the third "(3)", by first sign-in and not by last use; a signed-out device
// counts for none, and a rename takes a device out of its old name's count.
func TestDevices_TwoSignedInDevicesOfOneNameAreToldApartByANumber(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	id := fixture.createUser(t, "partner", "pw", RoleUser)
	pixel := NewDevice{Name: "Pixel", Platform: "web"}
	tokens := make([]string, 3)
	for index := range tokens {
		token, err := tokenOf(fixture.service.SignIn(ctx, "partner", "pw", "192.0.2.1", pixel))
		if err != nil {
			t.Fatal(err)
		}
		tokens[index] = token
		fixture.clock.Advance(time.Minute)
	}
	if _, err := fixture.service.Authenticate(ctx, tokens[0]); err != nil { // the first is now the last used
		t.Fatal(err)
	}
	shownNames(t, fixture.service, id, "Pixel", "Pixel (2)", "Pixel (3)")
	if err := fixture.service.SignOut(ctx, tokens[0]); err != nil {
		t.Fatal(err)
	}
	shownNames(t, fixture.service, id, "Pixel", "Pixel", "Pixel (2)")
	third, err := fixture.service.Authenticate(ctx, tokens[2])
	if err != nil {
		t.Fatal(err)
	}
	if err = fixture.service.RenameDevice(ctx, id, third.DeviceID, "Pixel 8"); err != nil {
		t.Fatal(err)
	}
	shownNames(t, fixture.service, id, "Pixel", "Pixel", "Pixel 8")
}

// shownNames fails t unless the person's devices, in the order they were first signed in, show want.
func shownNames(t *testing.T, service *Service, userID int64, want ...string) {
	t.Helper()
	devices, err := service.Devices(t.Context(), userID)
	if err != nil {
		t.Fatal(err)
	}
	slices.SortFunc(devices, func(a, b Device) int { return a.AddedAt.Compare(b.AddedAt) })
	got := make([]string, 0, len(devices))
	for _, device := range devices {
		got = append(got, device.ShownName())
	}
	if !slices.Equal(got, want) {
		t.Errorf("the devices show %q, want %q (D875 §11)", got, want)
	}
}
