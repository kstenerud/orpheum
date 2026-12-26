// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"crypto/rand"
	"log/slog"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// partsHeard is a hub telling each person whose part changed into told.
type partsHeard struct {
	hub   *Hub
	clock *clocktest.Fake
	told  []int64
}

func newPartsHeard() *partsHeard {
	fakeClock := clocktest.NewFake(time.Date(2026, 11, 25, 20, 0, 0, 0, time.UTC))
	heard := &partsHeard{clock: fakeClock}
	heard.hub = NewHub(fakeClock, rand.Reader, func(context.Context, int64, int64) bool { return true },
		slog.New(slog.DiscardHandler))
	heard.hub.OnPartChanged(func(userID int64) { heard.told = append(heard.told, userID) })
	return heard
}

// expect fails the test unless exactly want were told since it was last asked, after what, and
// forgets them.
func (heard *partsHeard) expect(t *testing.T, what string, want ...int64) {
	t.Helper()
	told := heard.told
	heard.told = nil
	if !slices.Equal(told, want) {
		t.Errorf("after %s the hub told the parts of %v; want %v", what, told, want)
	}
}

// Each signed-in person's pages show their part in a session, and learn it changed, whatever
// changed it, by the hub alone telling each person whose part changed as its lock is let go: their
// start, a device of theirs attached or gone, their join signed in, its move to another device, their
// leave, the host's end; never those whose part stayed as it was (the owner's staging walk,
// 2026-11-25: a page open before showed "Start a session" until reloaded).
func TestOnPartChanged_TellsEachPersonWhosePartChangedByAnyPath(t *testing.T) {
	t.Parallel()
	heard := newPartsHeard()
	hub := heard.hub
	owner, partner := Person{UserID: 1, Name: "owner"}, Person{UserID: 2, Name: "partner"}
	opened, err := hub.Open(t.Context(), owner, 0)
	if err != nil {
		t.Fatal(err)
	}
	heard.expect(t, "the owner's start", owner.UserID)
	laptop, err := hub.Attach(t.Context(),
		Inbound{Credential: opened.MembershipCredential, Role: RoleBoth, CanSetRate: false},
		&SignedIn{Person: owner, DeviceID: 10}, testTuning, (&inbox{}).send)
	if err != nil {
		t.Fatal(err)
	}
	heard.expect(t, "the owner's laptop attached", owner.UserID)
	made, err := hub.AddLink(t.Context(), opened.SessionID, owner.UserID, "my partner", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	joined, err := hub.Join(t.Context(), made.Secret, partner.Name, joiningFrom(partner), Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	heard.expect(t, "the partner's join, signed in", partner.UserID)
	if _, err = hub.Attach(t.Context(),
		Inbound{Credential: joined.MembershipCredential, Role: RoleVideo, CanSetRate: false},
		&SignedIn{Person: partner, DeviceID: 20}, testTuning, (&inbox{}).send); err != nil {
		t.Fatal(err)
	}
	heard.expect(t, "the partner's phone attached", partner.UserID)
	moved, _, err := hub.GuestHere(t.Context(), HereAsk{
		SessionID: opened.SessionID, UserID: partner.UserID, DeviceID: castingFrom(partner),
	})
	if err != nil {
		t.Fatal(err)
	}
	heard.expect(t, "the partner's part moved to another device", partner.UserID)
	if err = hub.Leave(t.Context(), moved.MembershipCredential); err != nil {
		t.Fatal(err)
	}
	heard.expect(t, "the partner's leave", partner.UserID)
	phone, err := hub.HostHere(t.Context(), HereAsk{
		SessionID: opened.SessionID, UserID: owner.UserID, DeviceID: 0, ToDevice: "",
	})
	if err != nil {
		t.Fatal(err)
	}
	heard.expect(t, "the owner's session moved from the laptop", owner.UserID)
	hub.Detach(t.Context(), laptop, GoneClosed)
	heard.expect(t, "the laptop, cut off, closing")
	attached, err := hub.Attach(t.Context(),
		Inbound{Credential: phone.Credential, Role: RoleBoth, CanSetRate: false},
		&SignedIn{Person: owner, DeviceID: 11}, testTuning, (&inbox{}).send)
	if err != nil {
		t.Fatal(err)
	}
	heard.expect(t, "the owner's phone attached", owner.UserID)
	hub.Detach(t.Context(), attached, GoneSilent)
	heard.expect(t, "the owner's phone gone silent", owner.UserID)
	if err := hub.End(t.Context(), opened.SessionID, owner.UserID); err != nil {
		t.Fatal(err)
	}
	heard.expect(t, "the host's end", owner.UserID)
}

// A session's end tells each signed-in person in it once, however it ends: the host starting another
// tells the host (whose part is now in the new one) and the guest; an idle end tells them too. A
// guest by link, signed out, has no part to tell.
func TestOnPartChanged_TellsEveryoneInASessionAsItEnds(t *testing.T) {
	t.Parallel()
	heard := newPartsHeard()
	hub := heard.hub
	owner, partner := Person{UserID: 1, Name: "owner"}, Person{UserID: 2, Name: "partner"}
	first, err := hub.Open(t.Context(), owner, 0)
	if err != nil {
		t.Fatal(err)
	}
	for _, person := range []*SignedIn{joiningFrom(partner), nil} {
		made, linkErr := hub.AddLink(t.Context(), first.SessionID, owner.UserID, "a link", testOrigin)
		if linkErr != nil {
			t.Fatal(linkErr)
		}
		if _, joinErr := hub.Join(t.Context(), made.Secret, "a guest", person, Leaving{}); joinErr != nil {
			t.Fatal(joinErr)
		}
	}
	heard.expect(t, "the start and the joins", owner.UserID, partner.UserID)
	second, err := hub.Open(t.Context(), owner, 0)
	if err != nil {
		t.Fatal(err)
	}
	heard.expect(t, "the host starting another session", owner.UserID, partner.UserID)
	made, err := hub.AddLink(t.Context(), second.SessionID, owner.UserID, "a link", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := hub.Join(t.Context(), made.Secret, "a guest", joiningFrom(partner), Leaving{}); err != nil {
		t.Fatal(err)
	}
	heard.expect(t, "the partner's join of the second", partner.UserID)
	heard.clock.Advance(StartingIdleEnd)
	if ended := hub.EndStale(t.Context(), Lifetimes{Idle: StartingIdleEnd}); len(ended) != 1 {
		t.Fatalf("the idle end ended %v; want the second session", ended)
	}
	heard.expect(t, "the idle end", owner.UserID, partner.UserID)
}

// A host who joined their own session by a link holds two parts in it, the host's and the guest's:
// nothing changing, neither is told changed. Keyed by person, the two took turns as theirs by the
// order the members were read in, and the person was told a change no one made.
func TestOnPartChanged_TellsNothingOfAPersonWithTwoPartsThatStayAsTheyAre(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	made, err := stage.hub.AddLink(t.Context(),
		stage.opened.SessionID, stage.owner.UserID, "my phone", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	joinedAsTheirOwnGuest(t, stage.hub, made.Secret, joiningFrom(stage.owner))
	stage.hub.mutex.Lock()
	defer stage.hub.unlockTelling(t.Context())
	for range 64 {
		if changed := stage.hub.partsChanged(); len(changed) != 0 {
			t.Fatalf("the people told their part changed are %v, with nothing changed; want none", changed)
		}
	}
}
