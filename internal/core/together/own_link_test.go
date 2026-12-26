// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"testing"
)

// The host's own account opening their own session's invite link is refused, by the link's check
// before any form and by the join alike, unused or used: it is their own session, not a guest's place
// (D867 §12). Anyone else signed in, or no one, is admitted by it as before.
func TestHub_AHostsOwnLinkIsRefusedAsTheirOwnSession(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	made, err := stage.hub.AddLink(t.Context(), stage.opened.SessionID, stage.owner.UserID, "a cousin", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	host := &SignedIn{Person: stage.owner}
	if standing := stage.hub.StandingOfLink(made.Secret, &host.Person); standing != LinkOwnSession {
		t.Errorf("the host's own link, checked signed in as the host, stands %v; want LinkOwnSession", standing)
	}
	if _, err = stage.hub.Join(t.Context(), made.Secret, "me", host, Leaving{}); !errors.Is(err, ErrOwnSession) {
		t.Errorf("the host joining by their own link = %v; want ErrOwnSession", err)
	}
	cousin := Person{UserID: 2, Name: "cousin"}
	if standing := stage.hub.StandingOfLink(made.Secret, &cousin); standing != LinkAdmitting {
		t.Errorf("the link, checked signed in as another, stands %v; want LinkAdmitting", standing)
	}
	if _, err = stage.hub.Join(t.Context(), made.Secret, "Cousin", &SignedIn{Person: cousin}, Leaving{}); err != nil {
		t.Fatalf("another person joining by the link = %v; want admitted", err)
	}
	if standing := stage.hub.StandingOfLink(made.Secret, &host.Person); standing != LinkOwnSession {
		t.Errorf("the host's own link, used, checked as the host, stands %v; want LinkOwnSession", standing)
	}
	_, err = stage.hub.Join(t.Context(), made.Secret, "", host, Leaving{ShouldMoveHere: true})
	if !errors.Is(err, ErrOwnSession) {
		t.Errorf("the host moving a guest's place to themselves by its link = %v; want ErrOwnSession", err)
	}
}

// A place belongs to whoever opened its link last (D867 §13): one joined signed in, then moved by
// its link to a browser signed in to nothing, is no account's, and its first account no longer
// finds it among its places.
func TestHub_APlaceMovedByItsLinkSignedOutIsNoAccounts(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	made, err := stage.hub.AddLink(t.Context(), stage.opened.SessionID, stage.owner.UserID, "a cousin", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	cousin := Person{UserID: 2, Name: "cousin"}
	if _, err = stage.hub.Join(t.Context(), made.Secret, "Cousin", joiningFrom(cousin), Leaving{}); err != nil {
		t.Fatal(err)
	}
	moved, err := stage.hub.Join(t.Context(), made.Secret, "", nil, Leaving{ShouldMoveHere: true})
	if err != nil {
		t.Fatal(err)
	}
	stage.hub.mutex.Lock()
	defer stage.hub.unlockNothingToTell()
	if person := stage.hub.sessions[moved.SessionID].members[moved.MemberID].person; person != nil {
		t.Errorf("the place moved to a browser signed in to nothing is %v's; want no account's", person.Name)
	}
	if places := stage.hub.placesOf(&cousin, "", 0); len(places) != 0 {
		t.Errorf("the first account's places after the move are %v; want none", places)
	}
}

// joinedAsTheirOwnGuest is a part as a guest, by the link of secret, held by host, who hosts the session,
// from host's device: the two parts of one person a host's join by their own link gave before D867 §12
// refused it. Joined by the link as nobody, then made host's, as that join made it.
func joinedAsTheirOwnGuest(t *testing.T, hub *Hub, secret string, host *SignedIn) Joined {
	t.Helper()
	joined, err := hub.Join(t.Context(), secret, "Phone", nil, Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	hub.mutex.Lock()
	defer hub.unlockTelling(t.Context()) // the person's parts changed, as the join tells
	part := hub.sessions[joined.SessionID].members[joined.MemberID]
	person, device := host.personAndDevice()
	part.person, part.fromDevices = person, devicesOf(device)
	return joined
}
