// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"bytes"
	"slices"
	"strings"
	"testing"
	"time"

	discoverylink "github.com/kstenerud/orpheum/discovery/link"
	"github.com/kstenerud/orpheum/discovery/proof"
)

// An unused link is its origin, t and its secret; it is found by its locate hash, its offers proven
// under its root key, and lives at the discovery to the end of tomorrow (D776 §1, §12); once used
// it still locates the core, as it admits again while its session lasts (D867 §4), and its person's
// device is found by the locator it was handed, its offers proven under its credential (the
// protocol's §3.1, §2.5; A12).
func TestLiveLinks_AreEveryLinkUsedOrNotAndEachMembershipDeviceIsFoundByItsLocator(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	changes := 0
	stage.hub.OnLinksChanged(func() { changes++ })
	made, want := addReadLink(t, stage)
	hash := want.LocateHash()
	checkUnusedLink(t, stage, hash, want)
	// Typed from the QR, the secret is in capitals: it is read in either case (D776 §2).
	joined, err := stage.hub.Join(t.Context(), strings.ToUpper(made.Secret), "Pat", nil, Leaving{})
	if err != nil {
		t.Fatalf("joining by the secret in capitals = %v; want it read as the link's", err)
	}
	// A used link admits again, to move its place (D867 §4, §5): the discovery still finds the core by it.
	if live := stage.hub.LiveLinks(); len(live) != 1 || live[0].LocateHash != hash {
		t.Errorf("the live links once the link was used are %+v; want it still", live)
	}
	if _, found := stage.hub.LinkRoot(hash); !found {
		t.Error("an offer by a used link is no longer proven; want it proven while the session lasts")
	}
	locator := discoverylink.LocatorHash(joined.Locator)
	if locators := stage.hub.LiveLocators(); !slices.Equal(locators, []string{locator}) {
		t.Errorf("the locators are %v; want the joined device's, %s", locators, locator)
	}
	key, found := stage.hub.OfferKey(locator)
	if !found || !bytes.Equal(key, proof.SessionOfferKey(joined.MembershipCredential)) {
		t.Errorf("an offer by the device's locator is proven under %x (%v); want its credential's hash", key, found)
	}
	if changes != 2 {
		t.Errorf("the discovery was told of %d changes; want 2, the link made and the locator handed", changes)
	}
}

// addReadLink makes a link in the stage's session and reads it back: the core's origin, t and its
// secret, and the root it derives.
func addReadLink(t *testing.T, stage sessionStage) (LinkMade, proof.LinkRoot) {
	t.Helper()
	made, err := stage.hub.AddLink(t.Context(),
		stage.opened.SessionID, stage.owner.UserID, "my partner", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	read, err := discoverylink.Read(made.Link)
	if err != nil || read.Origin != testOrigin || read.Kind != discoverylink.KindTogether ||
		read.Secret != made.Secret {
		t.Fatalf("the link %q reads as %+v, %v; want the core's origin, t and its secret", made.Link, read, err)
	}
	root, err := read.Root()
	if err != nil {
		t.Fatal(err)
	}
	return made, root
}

// checkUnusedLink checks that the unused link by hash lives to the end of tomorrow, proves by its
// root alone, and that no one has a locator yet.
func checkUnusedLink(t *testing.T, stage sessionStage, hash string, want proof.LinkRoot) {
	t.Helper()
	tomorrowsEnd := time.Date(2026, 10, 7, 0, 0, 0, 0, time.UTC) // the stage's clock is 2026-10-05 20:00
	if live := stage.hub.LiveLinks(); !slices.Equal(live, []LiveLink{{LocateHash: hash, ExpiresAt: tomorrowsEnd}}) {
		t.Errorf("the live links are %+v; want the unused link's hash, until the end of tomorrow", live)
	}
	if root, found := stage.hub.LinkRoot(hash); !found || !bytes.Equal(root.Key(), want.Key()) {
		t.Errorf("an offer by the link is proven under %x (%v); want the link's root key", root.Key(), found)
	}
	if key, found := stage.hub.OfferKey(hash); found {
		t.Errorf("the link has an offer key, %x; want its root alone to prove it", key)
	}
	if locators := stage.hub.LiveLocators(); len(locators) != 0 {
		t.Errorf("before anyone joined the locators are %v; want none, the host's device having its own", locators)
	}
}

// A member who leaves takes their devices' locators with them: an offer by one proves nothing.
func TestLiveLocators_GoWithAMemberWhoLeaves(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	joined := stage.join(t)
	if err := stage.hub.Leave(t.Context(), joined.MembershipCredential); err != nil {
		t.Fatal(err)
	}
	if locators := stage.hub.LiveLocators(); len(locators) != 0 {
		t.Errorf("a member who left still has locators: %v", locators)
	}
	if _, found := stage.hub.OfferKey(discoverylink.LocatorHash(joined.Locator)); found {
		t.Error("an offer by the locator of a member who left is still proven")
	}
}

// Ending a session drops its links and its members' locators; a signed-in member's other device
// taking their part over has a locator of its own, the one it was on found no more (D555, the
// owner's point 3).
func TestLiveLocators_EndWithTheSessionAndEachDeviceHasItsOwn(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	made, err := stage.hub.AddLink(t.Context(),
		stage.opened.SessionID, stage.owner.UserID, "my partner", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	partner := Person{UserID: 2, Name: "partner"}
	joined, err := stage.hub.Join(t.Context(), made.Secret, "Pat", joiningFrom(partner), Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = stage.hub.AddLink(t.Context(),
		stage.opened.SessionID, stage.owner.UserID, "a friend", testOrigin); err != nil {
		t.Fatal(err)
	}
	other, _, err := stage.hub.GuestHere(t.Context(), HereAsk{
		Move:      MoveHere,
		SessionID: stage.opened.SessionID, UserID: partner.UserID, DeviceID: castingFrom(partner),
	})
	if err != nil || other.Locator == "" || other.Locator == joined.Locator {
		t.Fatalf("the member's other device has %+v, %v; want a locator of its own", other, err)
	}
	hosted, mineErr := stage.hub.Mine(t.Context(), stage.owner.UserID, 0)
	if mineErr != nil || hosted[0].Locator != "" {
		t.Errorf("the host's device was handed a locator, %+v, %v; want none, it has its session's", hosted, mineErr)
	}
	if locators := stage.hub.LiveLocators(); len(locators) != 1 {
		t.Errorf("the locators are %v; want the member's one device's", locators)
	}
	if err = stage.hub.End(t.Context(), stage.opened.SessionID, stage.owner.UserID); err != nil {
		t.Fatal(err)
	}
	if live, locators := stage.hub.LiveLinks(), stage.hub.LiveLocators(); len(live) != 0 || len(locators) != 0 {
		t.Errorf("an ended session left links %+v and locators %v", live, locators)
	}
}
