// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"bytes"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/link"
	"github.com/kstenerud/orpheum/discovery/proof"
	"github.com/kstenerud/orpheum/internal/store"
)

// locateHashOf is the locate hash of a link given out, from its own text (D776 §12).
func locateHashOf(t *testing.T, text string) string {
	t.Helper()
	return rootOf(t, text).LocateHash()
}

// rootOf is the root key of a link given out, from its own text.
func rootOf(t *testing.T, text string) proof.LinkRoot {
	t.Helper()
	read, err := link.Read(text)
	if err != nil {
		t.Fatalf("the link %q reads as %v", text, err)
	}
	root, err := read.Root()
	if err != nil {
		t.Fatal(err)
	}
	return root
}

// Every link is its origin, a kind letter and 145 random bits (D776 §1); the core finds its root key
// by its locate hash while it lives, an invitation's the same root once used as its person's own link,
// and none for a hash it never gave or a link revoked (§11, §12).
func TestLinkRoot_IsTheLiveLinksRootByItsLocateHash(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	id := fixture.createUser(t, "anna", "first", RoleUser)
	invitation, err := fixture.service.IssueRegistrationInvitation(ctx, id, testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	made, err := link.Read(invitation.Link)
	if err != nil || made.Origin != testOrigin || made.Kind != link.KindRegister ||
		made.Secret != invitation.Secret || len(made.Secret) != 29 {
		t.Fatalf("the link %q reads as %+v, %v; want the core's origin, r and a 29-character secret",
			invitation.Link, made, err)
	}
	want := rootOf(t, invitation.Link)
	wantRootOf(t, fixture.service, want.LocateHash(), &want, "a live invitation's")
	typed := strings.ToUpper(invitation.Secret)
	if _, err = fixture.service.Register(ctx, typed, "", "second", NewDevice{}); err != nil {
		t.Fatalf("registering by the secret typed in capitals = %v; want it read as the link's (D776 §1)", err)
	}
	own, _, err := fixture.service.OwnLink(ctx, id)
	if err != nil || own.Link != testOrigin+"/s#"+invitation.Secret {
		t.Errorf("her own link is %q (%v); want the one she registered by, as an own link", own.Link, err)
	}
	wantRootOf(t, fixture.service, want.LocateHash(), &want, "once her own link,")
	wantRootOf(t, fixture.service, link.LocatorHash("never handed out"), nil, "an unknown hash's")
	if err = fixture.service.RevokeOwnLink(ctx, id); err != nil {
		t.Fatal(err)
	}
	wantRootOf(t, fixture.service, want.LocateHash(), nil, "a revoked link's")
}

// wantRootOf checks that LinkRoot finds want by hash, or finds no link when want is nil.
func wantRootOf(t *testing.T, service *Service, hash string, want *proof.LinkRoot, what string) {
	t.Helper()
	root, isLink, err := service.LinkRoot(t.Context(), hash)
	switch {
	case err != nil:
		t.Errorf("%s LinkRoot = %v", what, err)
	case want == nil && isLink:
		t.Errorf("%s LinkRoot found a link; want none", what)
	case want != nil && (!isLink || !bytes.Equal(root.Key(), want.Key())):
		t.Errorf("%s LinkRoot = %x, %v; want the link's own root", what, root.Key(), isLink)
	}
}

// liveLinkHashes are the locate hashes LiveLinks gives, with each one's life from now.
func liveLinkHashes(t *testing.T, service *Service, now time.Time) map[string]time.Duration {
	t.Helper()
	links, err := service.LiveLinks(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	lives := map[string]time.Duration{}
	for _, live := range links {
		lives[live.LocateHash] = live.ExpiresAt.Sub(now)
	}
	return lives
}

func TestLiveLinks_AreEveryLiveLinksHashAndAUsedInvitationLeadsItsPersonBack(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	admin := fixture.createUser(t, "owner", "right", RoleAdmin)
	_, invitation, err := fixture.service.Invite(ctx,
		NewInvitation{Role: RoleUser, AdminNote: "Grandma", Origin: testOrigin},
	)
	if err != nil {
		t.Fatal(err)
	}
	lives := liveLinkHashes(t, fixture.service, fixture.clock.Now())
	if life, isLive := lives[locateHashOf(t, invitation.Link)]; !isLive || life <= 0 {
		t.Fatalf("the live links are %v; want the invitation's locate hash among them, alive", lives)
	}
	for hash := range lives {
		if strings.Contains(hash, invitation.Secret) {
			t.Errorf("a live link's hash %q holds the invitation's secret", hash)
		}
	}
	issued, err := fixture.service.Register(ctx, invitation.Secret, "Grandma", "a password", NewDevice{Name: "phone"})
	if err != nil {
		t.Fatal(err)
	}
	lives = liveLinkHashes(t, fixture.service, fixture.clock.Now())
	if life := lives[locateHashOf(t, invitation.Link)]; life != ownLinkLife {
		t.Errorf("once used, the invitation's link lives %s; want it kept as her own link for %s", life, ownLinkLife)
	}
	_, err = fixture.service.Register(ctx, invitation.Secret, "Grandma2", "x", NewDevice{})
	if !errors.Is(err, ErrBadInvitation) {
		t.Errorf("registering again through the used link = %v; want it refused: it only locates", err)
	}
	principal, err := fixture.service.Authenticate(ctx, issued.Token)
	if err != nil {
		t.Fatal(err)
	}
	if err = fixture.service.RemoveUser(ctx, admin, principal.UserID); err != nil {
		t.Fatal(err)
	}
	lives = liveLinkHashes(t, fixture.service, fixture.clock.Now())
	if _, isLive := lives[locateHashOf(t, invitation.Link)]; isLive {
		t.Error("removing the person left their own link locating")
	}
}

func TestRegister_ARegistrationLinkBecomesItsPersonsOwnLinkAndRevokesTheLast(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	id := fixture.createUser(t, "anna", "first", RoleUser)
	first, err := fixture.service.IssueRegistrationInvitation(ctx, id, testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = fixture.service.Register(ctx, first.Secret, "", "second", NewDevice{}); err != nil {
		t.Fatal(err)
	}
	second, err := fixture.service.IssueRegistrationInvitation(ctx, id, testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	lives := liveLinkHashes(t, fixture.service, fixture.clock.Now())
	if _, isLive := lives[locateHashOf(t, first.Link)]; !isLive {
		t.Error("the used registration link stopped locating; want it her own link")
	}
	if _, err = fixture.service.Register(ctx, second.Secret, "", "third", NewDevice{}); err != nil {
		t.Fatal(err)
	}
	lives = liveLinkHashes(t, fixture.service, fixture.clock.Now())
	if _, isLive := lives[locateHashOf(t, first.Link)]; isLive {
		t.Error("a new password from a new link left her old own link locating")
	}
	if _, isLive := lives[locateHashOf(t, second.Link)]; !isLive {
		t.Error("the new link, used, does not locate; want it her own link now")
	}
}

// A session past its year leads no discovery to the core, however much it was used (D861 §2): its
// locator is neither listed nor found, as an idle one's is not.
func TestLiveLocators_EndWithASessionsYear(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	fixture.createUser(t, "owner", "right", RoleAdmin)
	issued, err := fixture.service.SignIn(ctx, "owner", "right", "192.0.2.1", NewDevice{Name: "laptop"})
	if err != nil {
		t.Fatal(err)
	}
	for day := 1; day <= 365; day++ {
		fixture.clock.Advance(24 * time.Hour)
		if _, err = fixture.service.Authenticate(ctx, issued.Token); err != nil {
			t.Fatalf("a session used daily, %d days after its sign-in: %v", day, err)
		}
		if day%30 == 0 {
			if err = fixture.service.FlushSessionUses(ctx); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err = fixture.service.FlushSessionUses(ctx); err != nil {
		t.Fatal(err)
	}
	hash := link.LocatorHash(issued.Locator)
	if got, listErr := fixture.service.LiveLocators(ctx); listErr != nil || !slices.Equal(got, []string{hash}) {
		t.Fatalf("a year after its sign-in, used daily, the live locators are %v, %v; want the session's", got, listErr)
	}
	fixture.clock.Advance(time.Minute)
	if got, listErr := fixture.service.LiveLocators(ctx); listErr != nil || len(got) != 0 {
		t.Errorf("a year and a minute after its sign-in, the live locators are %v, %v; want none", got, listErr)
	}
	raw, _ := decodedHash(hash)
	if _, findErr := fixture.service.sessionOfLocator(ctx, raw); !errors.Is(findErr, store.ErrNotFound) {
		t.Errorf("a year and a minute after its sign-in, its locator finds %v; want store.ErrNotFound", findErr)
	}
}

func TestLiveLocators_EachSessionHasOneFreshOnEachVisitEndingWithTheSession(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	fixture.createUser(t, "owner", "right", RoleAdmin)
	issued, err := fixture.service.SignIn(ctx, "owner", "right", "192.0.2.1", NewDevice{Name: "laptop"})
	if err != nil {
		t.Fatal(err)
	}
	locators := func() []string {
		t.Helper()
		hashes, listErr := fixture.service.LiveLocators(ctx)
		if listErr != nil {
			t.Fatal(listErr)
		}
		return hashes
	}
	if got := locators(); !slices.Equal(got, []string{link.LocatorHash(issued.Locator)}) || issued.Locator == "" {
		t.Errorf("after signing in the live locators are %v; want the session's own, by its hash", got)
	}
	principal, err := fixture.service.Authenticate(ctx, issued.Token)
	if err != nil {
		t.Fatal(err)
	}
	fresh, err := fixture.service.FreshLocator(ctx, principal)
	if err != nil {
		t.Fatal(err)
	}
	if got := locators(); fresh == issued.Locator || !slices.Equal(got, []string{link.LocatorHash(fresh)}) {
		t.Errorf("after a visit the live locators are %v; want the fresh one alone in place of the last", got)
	}
	if err = fixture.service.SignOut(ctx, issued.Token); err != nil {
		t.Fatal(err)
	}
	if got := locators(); len(got) != 0 {
		t.Errorf("after signing out the live locators are %v; want none", got)
	}
}

func TestFreshLocator_RenewsThePersonsOwnLink(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	id := fixture.createUser(t, "anna", "first", RoleUser)
	registration, err := fixture.service.IssueRegistrationInvitation(ctx, id, testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	issued, err := fixture.service.Register(ctx, registration.Secret, "", "second", NewDevice{})
	if err != nil {
		t.Fatal(err)
	}
	fixture.clock.Advance(30 * 24 * time.Hour)
	principal, err := fixture.service.Authenticate(ctx, issued.Token)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = fixture.service.FreshLocator(ctx, principal); err != nil {
		t.Fatal(err)
	}
	lives := liveLinkHashes(t, fixture.service, fixture.clock.Now())
	if life := lives[locateHashOf(t, registration.Link)]; life != ownLinkLife {
		t.Errorf("after a visit 30 days on, her own link lives %s; want a whole %s again", life, ownLinkLife)
	}
}

func TestOfferKey_IsALiveSessionsHashByItsLocatorAndNoLinksKey(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	fixture.createUser(t, "owner", "right", RoleAdmin)
	issued, err := fixture.service.SignIn(ctx, "owner", "right", "192.0.2.1", NewDevice{Name: "laptop"})
	if err != nil {
		t.Fatal(err)
	}
	_, invitation, err := fixture.service.Invite(ctx, NewInvitation{
		Role: RoleUser, AdminNote: "Grandma", Origin: testOrigin,
	})
	if err != nil {
		t.Fatal(err)
	}
	if key, keyErr := fixture.service.OfferKey(ctx, link.LocatorHash(issued.Locator)); keyErr != nil ||
		string(key) != string(proof.SessionOfferKey(issued.Token)) {
		t.Errorf("the locator's key = %x, %v; want its session's, SHA-256 of the token the client proves with",
			key, keyErr)
	}
	// A link's offer is proven under its root key (LinkRoot), never a key OfferKey gives.
	linkKey, linkKeyErr := fixture.service.OfferKey(ctx, locateHashOf(t, invitation.Link))
	if !errors.Is(linkKeyErr, ErrNoOfferKey) {
		t.Errorf("the link's offer key = %x, %v; want ErrNoOfferKey: its root proves it", linkKey, linkKeyErr)
	}
	_, keyErr := fixture.service.OfferKey(ctx, link.LocatorHash("never handed out"))
	if !errors.Is(keyErr, ErrNoOfferKey) {
		t.Errorf("an unknown hash's key = %v; want ErrNoOfferKey", keyErr)
	}
	if err = fixture.service.SignOut(ctx, issued.Token); err != nil {
		t.Fatal(err)
	}
	if _, keyErr := fixture.service.OfferKey(ctx, link.LocatorHash(issued.Locator)); !errors.Is(keyErr, ErrNoOfferKey) {
		t.Errorf("a signed-out session's locator's key = %v; want ErrNoOfferKey", keyErr)
	}
}

// The admin revokes a person's own link: it locates the core no more and the discovery is told at
// once, the person stays signed in, and their page says until when the link had worked.
func TestRevokeOwnLink_EndsTheLinkAndTellsTheDiscoveryLeavingThePersonSignedIn(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	ctx := t.Context()
	id := fixture.createUser(t, "anna", "first", RoleUser)
	if _, has, err := fixture.service.OwnLink(ctx, id); err != nil || has {
		t.Errorf("before any link was used, OwnLink has one (%v, %v); want none", has, err)
	}
	invitation, err := fixture.service.IssueRegistrationInvitation(ctx, id, testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	issued, err := fixture.service.Register(ctx, invitation.Secret, "", "second", NewDevice{})
	if err != nil {
		t.Fatal(err)
	}
	own, has, err := fixture.service.OwnLink(ctx, id)
	if err != nil || !has || !own.ExpiresAt.Equal(fixture.clock.Now().Add(ownLinkLife).Truncate(time.Millisecond)) {
		t.Errorf("OwnLink = %+v, %v, %v; want her own link, for %s", own, has, err, ownLinkLife)
	}
	told := 0
	fixture.service.OnLinksChanged(func() { told++ })
	if err = fixture.service.RevokeOwnLink(ctx, id); err != nil {
		t.Fatal(err)
	}
	lives := liveLinkHashes(t, fixture.service, fixture.clock.Now())
	if _, isLive := lives[locateHashOf(t, invitation.Link)]; isLive {
		t.Error("a revoked own link still locates")
	}
	if _, has, err = fixture.service.OwnLink(ctx, id); err != nil || has {
		t.Errorf("after the revocation OwnLink has one (%v, %v); want none", has, err)
	}
	if told != 1 {
		t.Errorf("the discovery was told %d times; want once", told)
	}
	if _, err = fixture.service.Authenticate(ctx, issued.Token); err != nil {
		t.Errorf("revoking her own link signed her out: %v", err)
	}
	if err = fixture.service.RevokeOwnLink(ctx, 999); !errors.Is(err, ErrNoUser) {
		t.Errorf("revoking the own link of no one = %v; want ErrNoUser", err)
	}
}
