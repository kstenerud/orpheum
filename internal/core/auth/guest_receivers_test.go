// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/link"
	"github.com/kstenerud/orpheum/discovery/proof"
)

// guestSender is an admin signed in on a laptop, who casts to Google Cast devices, and the session
// the laptop holds.
func guestSender(t *testing.T, service *Service) (Principal, Issued) {
	t.Helper()
	if _, err := service.CreateUser(t.Context(), NewUser{Name: "owner", Password: "pw", Role: RoleAdmin}); err != nil {
		t.Fatal(err)
	}
	issued, err := service.SignIn(t.Context(), "owner", "pw", "192.0.2.10", laptop)
	if err != nil {
		t.Fatal(err)
	}
	sender, err := service.Authenticate(t.Context(), issued.Token)
	if err != nil {
		t.Fatal(err)
	}
	return sender, issued
}

// A guest grant is traded once (D465 §2): the trade signs a guest receiver in as the sender's person,
// on a device of its own named as the Cast device is, and a second trade of the same grant, as a
// listener on the network would try, is refused, as is one unknown.
func TestGuestGrant_IsTradedOnceForAGuestReceiversSession(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	sender, _ := guestSender(t, fixture.service)
	grant, err := fixture.service.IssueGuestGrant(sender, "Living room TV")
	if err != nil {
		t.Fatal(err)
	}
	traded, err := fixture.service.TradeGuestGrant(ctx, grant)
	if err != nil {
		t.Fatal(err)
	}
	if traded.UserID != sender.UserID || traded.SenderDeviceID != sender.DeviceID || traded.DeviceID == 0 ||
		traded.DeviceID == sender.DeviceID || traded.Locator == "" || traded.Name != "Living room TV" {
		t.Errorf("traded = user %d, sender %d, device %d; want the sender's person on a device of its own, "+
			"from the sender's device, with a locator", traded.UserID, traded.SenderDeviceID, traded.DeviceID)
	}
	receiver, err := fixture.service.Authenticate(ctx, traded.Token)
	if err != nil || receiver.UserID != sender.UserID || receiver.DeviceID != traded.DeviceID {
		t.Fatalf("the guest receiver is %+v, %v", receiver, err)
	}
	if _, err := fixture.service.TradeGuestGrant(ctx, grant); !errors.Is(err, ErrNoGuestGrant) {
		t.Errorf("a second trade: %v, want ErrNoGuestGrant", err)
	}
	if _, err := fixture.service.TradeGuestGrant(ctx, "not-a-grant"); !errors.Is(err, ErrNoGuestGrant) {
		t.Errorf("an unknown grant: %v, want ErrNoGuestGrant", err)
	}
}

// A guest grant waits a minute to be traded, and no longer (google-cast.md §2, step 1); a sending
// device keeps guestGrantsPerDevice waiting at most, a new one forgetting the oldest.
func TestGuestGrant_ExpiresAfterAMinuteAndASenderKeepsFewWaiting(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	sender, _ := guestSender(t, fixture.service)
	late, err := fixture.service.IssueGuestGrant(sender, "TV")
	if err != nil {
		t.Fatal(err)
	}
	fixture.clock.Advance(guestGrantLife - time.Second)
	inTime, err := fixture.service.IssueGuestGrant(sender, "TV")
	if err != nil {
		t.Fatal(err)
	}
	fixture.clock.Advance(time.Second)
	if _, err = fixture.service.TradeGuestGrant(ctx, late); !errors.Is(err, ErrNoGuestGrant) {
		t.Errorf("a grant traded a minute after it was made: %v, want ErrNoGuestGrant", err)
	}
	if _, err = fixture.service.TradeGuestGrant(ctx, inTime); err != nil {
		t.Errorf("a grant traded within its minute: %v", err)
	}
	first, err := fixture.service.IssueGuestGrant(sender, "TV")
	if err != nil {
		t.Fatal(err)
	}
	for range guestGrantsPerDevice {
		fixture.clock.Advance(time.Millisecond)
		if _, err := fixture.service.IssueGuestGrant(sender, "TV"); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := fixture.service.TradeGuestGrant(ctx, first); !errors.Is(err, ErrNoGuestGrant) {
		t.Errorf("the oldest of more grants than a device keeps: %v, want ErrNoGuestGrant", err)
	}
}

// A guest receiver's session carries nothing of its person's role (D465 §2): not administering, not
// hosting, not the account's security; it is known as a guest receiver, and cannot itself ask for a
// grant. Nor can a session of no device.
func TestGuestGrant_TheGuestReceiversSessionCarriesNoCapabilityAndSendsNoGrant(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	sender, _ := guestSender(t, fixture.service)
	if sender.IsGuestReceiver() {
		t.Fatal("the sender's own session is taken for a guest receiver's")
	}
	grant, err := fixture.service.IssueGuestGrant(sender, "TV")
	if err != nil {
		t.Fatal(err)
	}
	receiver, err := fixture.service.TradeGuestGrant(ctx, grant)
	if err != nil {
		t.Fatal(err)
	}
	principal, err := fixture.service.Authenticate(ctx, receiver.Token)
	if err != nil {
		t.Fatal(err)
	}
	if !principal.IsGuestReceiver() || len(principal.Capabilities) != 0 || principal.IsAdmin() ||
		principal.CanManageAccount() || principal.CanHostWatchTogether() {
		t.Errorf("the guest receiver is %+v; want a guest receiver with no capability", principal)
	}
	if _, err := fixture.service.IssueGuestGrant(principal, "TV"); !errors.Is(err, ErrGuestSender) {
		t.Errorf("a guest receiver asking for a grant: %v, want ErrGuestSender", err)
	}
	noDevice := Principal{UserID: sender.UserID}
	if _, err := fixture.service.IssueGuestGrant(noDevice, "TV"); !errors.Is(err, ErrGuestSender) {
		t.Errorf("a session of no device asking for a grant: %v, want ErrGuestSender", err)
	}
}

// guestTraded is a guest receiver of sender's, its grant traded.
func guestTraded(t *testing.T, service *Service, sender Principal) GuestReceiver {
	t.Helper()
	grant, err := service.IssueGuestGrant(sender, "TV")
	if err != nil {
		t.Fatal(err)
	}
	traded, err := service.TradeGuestGrant(t.Context(), grant)
	if err != nil {
		t.Fatal(err)
	}
	return traded
}

// isSignedIn is whether token's session is live.
func isSignedIn(t *testing.T, service *Service, token string) bool {
	t.Helper()
	_, err := service.Authenticate(t.Context(), token)
	if err != nil && !errors.Is(err, ErrNotAuthenticated) {
		t.Fatal(err)
	}
	return err == nil
}

// A guest receiver is never one of its person's devices to list (D465 §1), and keeps nothing once
// removed: its session ends, and no other's.
func TestGuestGrant_AGuestReceiverIsUnlistedAndRemovedWithItsSession(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	sender, _ := guestSender(t, fixture.service)
	removed, kept := guestTraded(t, fixture.service, sender), guestTraded(t, fixture.service, sender)
	devices, err := fixture.service.Devices(ctx, sender.UserID)
	if err != nil || len(devices) != 1 || devices[0].ID != sender.DeviceID {
		t.Fatalf("the person's devices are %+v, %v; want the laptop alone", devices, err)
	}
	if err = fixture.service.RemoveGuestReceiver(ctx, sender.UserID, removed.DeviceID); err != nil {
		t.Fatal(err)
	}
	if isSignedIn(t, fixture.service, removed.Token) {
		t.Error("a removed guest receiver's session is still signed in")
	}
	if !isSignedIn(t, fixture.service, kept.Token) {
		t.Error("the other guest receiver's session, not removed, was signed out")
	}
}

// At start every guest receiver a stopped core left is removed, and no other device, nor one signed
// in since.
func TestGuestGrant_TheGuestReceiversAStoppedCoreLeftAreRemoved(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	sender, senderSession := guestSender(t, fixture.service)
	left, since := guestTraded(t, fixture.service, sender), guestTraded(t, fixture.service, sender)
	isLive := func(_, deviceID int64) bool { return deviceID == since.DeviceID }
	if err := fixture.service.RemoveEveryGuestReceiver(t.Context(), isLive); err != nil {
		t.Fatal(err)
	}
	if isSignedIn(t, fixture.service, left.Token) {
		t.Error("a guest receiver left at start is still signed in")
	}
	if !isSignedIn(t, fixture.service, since.Token) || !isSignedIn(t, fixture.service, senderSession.Token) {
		t.Error("a guest receiver signed in since the start, or the sender, was signed out")
	}
}

// A Google Cast device proves its first offer by its grant (google-cast.md §2, step 2): the grant's
// key holds under the locator of the session that asked for it while the grant waits, and under no
// other locator, nor once traded or expired.
func TestGuestGrant_ItsOfferKeyHoldsUnderItsSendersLocatorWhileItWaits(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	sender, senderSession := guestSender(t, fixture.service)
	underSender := link.LocatorHash(senderSession.Locator)
	keysUnder := func(hash string) [][]byte {
		t.Helper()
		keys, err := fixture.service.GuestGrantOfferKeys(ctx, hash)
		if err != nil {
			t.Fatal(err)
		}
		return keys
	}
	traded, err := fixture.service.IssueGuestGrant(sender, "TV")
	if err != nil {
		t.Fatal(err)
	}
	expired, err := fixture.service.IssueGuestGrant(sender, "TV")
	if err != nil {
		t.Fatal(err)
	}
	holds := func(keys [][]byte, grant string) bool {
		want := proof.GuestGrantOfferKey(grant)
		return slices.ContainsFunc(keys, func(key []byte) bool { return bytes.Equal(key, want) })
	}
	keys := keysUnder(underSender)
	if len(keys) != 2 || !holds(keys, traded) || !holds(keys, expired) {
		t.Errorf("the keys under the sender's locator are %d; want both waiting grants'", len(keys))
	}
	if others := keysUnder(link.LocatorHash("another device's locator")); len(others) != 0 {
		t.Errorf("another locator has %d grant keys; want none", len(others))
	}
	if _, err = fixture.service.TradeGuestGrant(ctx, traded); err != nil {
		t.Fatal(err)
	}
	keys = keysUnder(underSender)
	if len(keys) != 1 || !holds(keys, expired) {
		t.Errorf("after one trade the keys are %d; want the other grant's alone", len(keys))
	}
	fixture.clock.Advance(guestGrantLife)
	if left := keysUnder(underSender); len(left) != 0 {
		t.Errorf("after the grant's minute %d keys are left; want none", len(left))
	}
}

// A code its person scanned for themselves is answered by casting to its device (D469 §1): the
// device takes a guest receiver's session as an activated one takes its own, sealed through the paid
// service (D321), of the person, on a device listed nowhere, which the sending device alone casts to;
// the code is answered once, and one entered for someone else, or by a guest receiver, is cast to by
// no one.
func TestCastToPairing_SignsTheDeviceInAsAGuestReceiverOfTheSender(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	sender, _ := guestSender(t, fixture.service)
	codes := scannedPairing(t, fixture.service, sender.UserID, sender.UserID, "Upstairs TV")
	traded, err := fixture.service.CastToPairing(ctx, sender, scannedCode)
	if err != nil {
		t.Fatal(err)
	}
	if traded.UserID != sender.UserID || traded.SenderDeviceID != sender.DeviceID || traded.DeviceID == 0 ||
		traded.DeviceID == sender.DeviceID || traded.Name != "Upstairs TV" {
		t.Errorf("cast to = %+v; want the sender's person on a device of its own, named as entered", traded)
	}
	token, err := tokenOf(fixture.service.TakeHandOff(ctx, codes.activated[scannedCode]))
	if err != nil {
		t.Fatal(err)
	}
	receiver, err := fixture.service.Authenticate(ctx, token)
	if err != nil || receiver.DeviceID != traded.DeviceID || !receiver.IsGuestReceiver() {
		t.Fatalf("the device signed in as %+v, %v; want the guest receiver", receiver, err)
	}
	devices, err := fixture.service.Devices(ctx, sender.UserID)
	if err != nil || slices.ContainsFunc(devices, func(each Device) bool { return each.ID == traded.DeviceID }) {
		t.Errorf("devices = %+v, %v; want the guest receiver listed nowhere", devices, err)
	}
	if _, err = fixture.service.CastToPairing(ctx, sender, scannedCode); !errors.Is(err, ErrNoPairing) {
		t.Errorf("answered twice: %v, want ErrNoPairing", err)
	}
	if _, err = fixture.service.CastToPairing(ctx, receiver, scannedCode); !errors.Is(err, ErrGuestSender) {
		t.Errorf("a guest receiver casting: %v, want ErrGuestSender", err)
	}
}

// A code its person entered for someone else is cast to by no one (D469 §1): casting signs the
// device in as the sender's own person, which a code claimed for another must not become.
func TestCastToPairing_RefusesACodeEnteredForSomeoneElse(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	sender, _ := guestSender(t, fixture.service)
	partner := fixture.createUser(t, "partner", "pw", RoleUser)
	scannedPairing(t, fixture.service, sender.UserID, partner, "Their TV")
	if _, err := fixture.service.CastToPairing(t.Context(), sender, scannedCode); !errors.Is(err, ErrNoPairing) {
		t.Errorf("a code entered for someone else: %v, want ErrNoPairing", err)
	}
}

// A typed code is cast to by no one (D469's status): its check code must match before its device
// signs in (D288 §3), so it stays Claim's, which still answers it after the refusal.
func TestCastToPairing_RefusesATypedCodeWhoseCheckCodeIsClaims(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	sender, _ := guestSender(t, fixture.service)
	asked, err := fixture.service.RequestPairing(ctx, "", "Fire TV", PreviousDevice{}, "192.0.2.10")
	if err != nil {
		t.Fatal(err)
	}
	claim, err := fixture.service.ClaimPairing(ctx, sender.UserID, sender.UserID, asked.Code, "Upstairs TV")
	if err != nil || claim.CheckCode == "" {
		t.Fatalf("typing the code: %+v, %v; want a check code", claim, err)
	}
	if _, err = fixture.service.CastToPairing(ctx, sender, asked.Code); !errors.Is(err, ErrNoPairing) {
		t.Errorf("casting to a typed code: %v, want ErrNoPairing", err)
	}
	if err = fixture.service.AnswerPairing(ctx, sender.UserID, asked.Code, true); err != nil {
		t.Errorf("the typed code's match after the refusal: %v; want it answered as Claim answers it", err)
	}
}

// scannedCode is the code scannedPairing's television waits with at the paid service.
const scannedCode = "abcd-efgh"

// scannedPairing is a television waiting with scannedCode at the paid service, its code scanned from
// its QR code (D321) by byUserID for forUserID and named name; the service's codes keep the hand-off
// its activation passes on.
func scannedPairing(t *testing.T, service *Service, byUserID, forUserID int64, name string) *fakeServiceCodes {
	t.Helper()
	codes := newFakeServiceCodes(map[string]fakeDevice{scannedCode: newWaitingDevice(t, "Tizen", 5)})
	service.ClaimDeviceCodesFrom(codes)
	keyHash, err := proof.DeviceKeyHash(codes.waiting[scannedCode].claim.PublicKey)
	if err != nil {
		t.Fatal(err)
	}
	claim, err := service.ClaimScannedPairing(t.Context(), byUserID, forUserID, scannedCode, keyHash, name)
	if err != nil || claim.CheckCode != "" {
		t.Fatalf("scanning the code: %+v, %v; want a claim with no check code", claim, err)
	}
	return codes
}

// A grant a Watch Together guest by link asks for (D518 §1) is bound to their membership: it signs
// nothing in when traded but answers the membership, once, within a minute, its offer key passed on
// for that membership alone while it waits; none is made for no membership.
func TestGuestGrant_AWatchTogetherGuestsIsBoundToTheirMembershipAndSignsNothingIn(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	pat, other := GrantMembership{SessionID: 3, MemberID: 5}, GrantMembership{SessionID: 3, MemberID: 6}
	if _, err := fixture.service.IssueMembershipGuestGrant(GrantMembership{}, "TV"); !errors.Is(err, ErrGuestSender) {
		t.Errorf("a grant for no membership: %v, want ErrGuestSender", err)
	}
	grant, err := fixture.service.IssueMembershipGuestGrant(pat, "Living Room TV")
	if err != nil {
		t.Fatal(err)
	}
	keys := fixture.service.MembershipGuestGrantOfferKeys(pat.SessionID, pat.MemberID)
	if len(keys) != 1 || !bytes.Equal(keys[0], proof.GuestGrantOfferKey(grant)) {
		t.Errorf("the membership's waiting offer keys are %x; want its grant's", keys)
	}
	if keys := fixture.service.MembershipGuestGrantOfferKeys(other.SessionID, other.MemberID); len(keys) != 0 {
		t.Errorf("another membership's offer keys are %x; want none", keys)
	}
	traded, err := fixture.service.TradeGuestGrant(ctx, grant)
	if err != nil {
		t.Fatal(err)
	}
	if !traded.IsForMembership() || traded.Membership != pat || traded.Name != "Living Room TV" ||
		traded.Token != "" || traded.UserID != 0 || traded.DeviceID != 0 {
		t.Errorf("the guest's grant traded for %+v; want their membership and nothing signed in", traded)
	}
	if _, err = fixture.service.TradeGuestGrant(ctx, grant); !errors.Is(err, ErrNoGuestGrant) {
		t.Errorf("the guest's grant traded twice: %v, want ErrNoGuestGrant", err)
	}
	if keys := fixture.service.MembershipGuestGrantOfferKeys(pat.SessionID, pat.MemberID); len(keys) != 0 {
		t.Errorf("a traded grant's offer key is still passed on: %x", keys)
	}
}

// A grant keeps which of the guest's devices asked for it (D520 §1), and its offer key is still found
// by the session and the member alone, which is all the discovery's hash names: looked up by a
// membership with no device, none was found, and every guest's Cast device was refused (production,
// 2026-11-30).
func TestGuestGrant_AGuestsOfferKeyIsFoundWhicheverOfTheirDevicesAsked(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	asked := GrantMembership{SessionID: 3, MemberID: 5, Sender: sha256.Sum256([]byte("the phone's credential"))}
	grant, err := fixture.service.IssueMembershipGuestGrant(asked, "Living Room TV")
	if err != nil {
		t.Fatal(err)
	}
	keys := fixture.service.MembershipGuestGrantOfferKeys(asked.SessionID, asked.MemberID)
	if len(keys) != 1 || !bytes.Equal(keys[0], proof.GuestGrantOfferKey(grant)) {
		t.Errorf("the membership's waiting offer keys are %x; want the grant its device asked for", keys)
	}
	if keys = fixture.service.MembershipGuestGrantOfferKeys(asked.SessionID, 6); len(keys) != 0 {
		t.Errorf("another member's offer keys are %x; want none", keys)
	}
}

// A Watch Together guest's grant (D518 §1) lives a minute, as a person's does, and their membership
// keeps four waiting at most, as a device does.
func TestGuestGrant_AWatchTogetherGuestsExpiresAfterAMinuteAndTheyKeepFewWaiting(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	pat := GrantMembership{SessionID: 3, MemberID: 5}
	late, err := fixture.service.IssueMembershipGuestGrant(pat, "TV")
	if err != nil {
		t.Fatal(err)
	}
	fixture.clock.Advance(time.Minute)
	if _, err = fixture.service.TradeGuestGrant(ctx, late); !errors.Is(err, ErrNoGuestGrant) {
		t.Errorf("the guest's grant traded after a minute: %v, want ErrNoGuestGrant", err)
	}
	first, err := fixture.service.IssueMembershipGuestGrant(pat, "TV")
	if err != nil {
		t.Fatal(err)
	}
	for range guestGrantsPerDevice {
		if _, err = fixture.service.IssueMembershipGuestGrant(pat, "TV"); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = fixture.service.TradeGuestGrant(ctx, first); !errors.Is(err, ErrNoGuestGrant) {
		t.Errorf("the oldest of five waiting grants traded: %v, want it forgotten", err)
	}
	keys := fixture.service.MembershipGuestGrantOfferKeys(pat.SessionID, pat.MemberID)
	if len(keys) != guestGrantsPerDevice {
		t.Errorf("the membership keeps %d grants waiting; want %d", len(keys), guestGrantsPerDevice)
	}
}
