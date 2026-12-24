// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
)

// ownOf opens deviceID's own session for person, failing the test on an error.
func ownOf(t *testing.T, hub *Hub, person Person, deviceID int64) Opened {
	t.Helper()
	opened, err := hub.OpenOwn(t.Context(), person, deviceID)
	if err != nil {
		t.Fatal(err)
	}
	return opened
}

// A device's own session is found again by its registered id (D771 §8): a page loaded again, or a
// tab beside it (D829 §3), has the same session, each by a credential of its own that attaches.
func TestOwn_ADeviceFindsItsSessionAgainByItsRegisteredId(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	first := ownOf(t, stage.hub, stage.owner, 7)
	again := ownOf(t, stage.hub, stage.owner, 7)
	if again.SessionID != first.SessionID {
		t.Errorf("the device's second open = session %d; want its first, %d", again.SessionID, first.SessionID)
	}
	if again.MembershipCredential == first.MembershipCredential {
		t.Error("the device's second open had the first's credential; want one of its own")
	}
	signedIn := &SignedIn{Person: stage.owner, DeviceID: 7}
	credentials := map[string]string{"first": first.MembershipCredential, "again": again.MembershipCredential}
	for name, credential := range credentials {
		attached, err := stage.hub.Attach(t.Context(),
			Inbound{Credential: credential, Role: RoleBoth, CanSetRate: true}, signedIn, testTuning, (&inbox{}).send)
		if err != nil || attached.SessionID != first.SessionID {
			t.Errorf("the %s credential attached to %d, %v; want session %d",
				name, attached.SessionID, err, first.SessionID)
		}
	}
	if _, err := stage.hub.OpenOwn(t.Context(), stage.owner, 0); !errors.Is(err, ErrNoOwnDevice) {
		t.Errorf("a device with no registered id: OpenOwn = %v; want ErrNoOwnDevice (D829 §2)", err)
	}
}

// Each device a person controls runs its own session (D771 §1): their TV's and their computer's are
// two, and a device later signed in as someone else has a new one, not the other person's.
func TestOwn_EachDeviceOfAPersonHasItsOwn(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	television := ownOf(t, stage.hub, stage.owner, 7)
	computer := ownOf(t, stage.hub, stage.owner, 8)
	if television.SessionID == computer.SessionID {
		t.Errorf("two devices of one person share session %d; want one each", television.SessionID)
	}
	partner := Person{UserID: 2, Name: "partner"}
	theirs := ownOf(t, stage.hub, partner, 7)
	if theirs.SessionID == television.SessionID {
		t.Error("the device signed in as another person kept the first person's own session")
	}
	if _, isViewer := stage.hub.ViewerOf(television.MembershipCredential); isViewer {
		t.Error("the first person's credential still names a viewer of the device's session")
	}
	if _, _, isMember := stage.hub.MemberOf(television.MembershipCredential); isMember {
		t.Error("the first person's credential still names a member after the device became another's")
	}
}

// A device's own session is no party (isParty): no membership of its person's, no place of theirs,
// and no host's management finds it, so their Watch Together session is had back as before and
// starting one leaves the device's own alone (D829 §11).
func TestOwn_IsNoPlaceOfThePerson(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	own := ownOf(t, stage.hub, stage.owner, 7)
	mine, err := stage.hub.Mine(t.Context(), stage.owner.UserID)
	if err != nil {
		t.Fatal(err)
	}
	for _, each := range mine {
		if each.SessionID == own.SessionID {
			t.Errorf("Mine lists the device's own session %d as a membership", own.SessionID)
		}
	}
	if err = stage.hub.End(t.Context(), own.SessionID, stage.owner.UserID); !errors.Is(err, ErrNoSession) {
		t.Errorf("End of the device's own session = %v; want ErrNoSession, it is no hosted party", err)
	}
	_, err = stage.hub.AddLink(t.Context(), own.SessionID, stage.owner.UserID, "a friend", testOrigin)
	if !errors.Is(err, ErrNoSession) {
		t.Errorf("a link to the device's own session = %v; want ErrNoSession", err)
	}
	if _, err = stage.hub.Open(t.Context(), stage.owner, 0); err != nil {
		t.Fatal(err)
	}
	if again := ownOf(t, stage.hub, stage.owner, 7); again.SessionID != own.SessionID {
		t.Errorf("after a Watch Together start the device's own session is %d; want it kept, %d",
			again.SessionID, own.SessionID)
	}
}

// Opening a device's own session, attaching to it and its ending as another person's change no
// person's part: their pages' Watch Together part stays as it was.
func TestOwn_ChangesNoPartTold(t *testing.T) {
	t.Parallel()
	heard := newPartsHeard()
	owner := Person{UserID: 1, Name: "owner"}
	own := ownOf(t, heard.hub, owner, 7)
	if _, err := heard.hub.Attach(t.Context(),
		Inbound{Credential: own.MembershipCredential, Role: RoleBoth, CanSetRate: true},
		&SignedIn{Person: owner, DeviceID: 7}, testTuning, (&inbox{}).send); err != nil {
		t.Fatal(err)
	}
	ownOf(t, heard.hub, Person{UserID: 2, Name: "partner"}, 7)
	heard.expect(t, "a device's own session opened, attached to and ended")
}

// ownStage is a stage whose device 7 plays a film through its own session, its player attached and
// leading.
type ownStage struct {
	sessionStage
	own    Opened
	player Attachment
	box    *inbox
}

// ownPlaying is an ownStage playing film onFilm, with nothing after film 20 (neighbourOneAlong).
func ownPlaying(t *testing.T, onFilm int64) ownStage {
	t.Helper()
	stage := newStage(t)
	stage.hub.MovesAlongBy(neighbourOneAlong(stage.owner.UserID))
	own := ownOf(t, stage.hub, stage.owner, 7)
	box := &inbox{}
	player, err := stage.hub.Attach(t.Context(), Inbound{
		Credential: own.MembershipCredential, Role: RoleVideo,
		CanSetRate: true,
	}, &SignedIn{Person: stage.owner, DeviceID: 7}, testTuning, box.send)
	if err != nil {
		t.Fatal(err)
	}
	stage.command(t, player, CommandChangeItem, onFilm)
	stage.ready(t, player, false)
	if group := box.last(MessageGroup).Group; group.State != GroupPlaying || group.FileID != onFilm {
		t.Fatalf("the device's own session as its player plays: %+v; want film %d Playing", group, onFilm)
	}
	return ownStage{sessionStage: stage, own: own, player: player, box: box}
}

// A device's own session ends by the idle end alone (D829 §4), as a party does (D346): playing to its
// player keeps it on, and so does any device attached, paused or not (D841 §2); with none, idle for
// the idle end it is ended, said as an own session's (D829 §10); the device opens a new one after.
func TestOwn_EndsByItsIdleEndAloneAndOpensAfresh(t *testing.T) {
	t.Parallel()
	stage := ownPlaying(t, 7)
	lifetimes := Lifetimes{Link: time.Hour, Idle: 6 * time.Hour}
	stage.clock.Advance(7 * time.Hour)
	if ended := stage.hub.EndStale(t.Context(), lifetimes); slices.Contains(ended, stage.own.SessionID) {
		t.Fatalf("the device's own session playing to its player for 7 hours was ended: %v", ended)
	}
	stage.command(t, stage.player, CommandPause, 0)
	stage.clock.Advance(6 * time.Hour)
	if ended := stage.hub.EndStale(t.Context(), lifetimes); slices.Contains(ended, stage.own.SessionID) {
		t.Fatalf("the device's own session paused for 6 hours, its player attached, was ended: %v", ended)
	}
	stage.hub.Detach(t.Context(), stage.player, GoneClosed)
	stage.clock.Advance(6 * time.Hour)
	if ended := stage.hub.EndStale(t.Context(), lifetimes); !slices.Contains(ended, stage.own.SessionID) {
		t.Fatalf("after 6 hours with nothing attached, EndStale ended %v; want the device's own session, %d",
			ended, stage.own.SessionID)
	}
	if line := logLineWith(stage.logs.String(), "logEvent=ownSessionEndedIdle"); !strings.Contains(line,
		"ownSession=true") || !strings.Contains(line, "idleForMs=21600000") {
		t.Errorf("the own session's idle end logged as %q; want it said as an own session's, idle 6 hours\n%s",
			line, stage.logs.String())
	}
	if again := ownOf(t, stage.hub, stage.owner, 7); again.SessionID == stage.own.SessionID {
		t.Errorf("the device after its own session's idle end has session %d again; want a new one", again.SessionID)
	}
}

// A film played to its end through a device's own session is not stopped by the server: what comes
// after it is its page's to choose (D829 §6), though nothing plays after it.
func TestOwn_AFilmPlayedToItsEndIsLeftToItsPage(t *testing.T) {
	t.Parallel()
	stage := ownPlaying(t, 20)
	stage.atTheEnd(t, stage.player)
	if film := stage.filmOn(stage.own.SessionID); film != 20 {
		t.Errorf("the device's own session after its film's end has film %d on; want 20 still on", film)
	}
	if group := stage.box.last(MessageGroup).Group; group.Event == EventStopped {
		t.Errorf("the device was told its own session stopped at its film's end: %+v", group)
	}
}

// A device's own session whose device goes mid-film is held paused where it stood (D829 §5), to play
// on as the device comes back, and is not ended.
func TestOwn_ItsDeviceGoneMidFilmHoldsItPaused(t *testing.T) {
	t.Parallel()
	stage := ownPlaying(t, 7)
	stage.clock.Advance(4 * time.Second)
	heldMs := stage.groupPositionMs(stage.own.SessionID)
	stage.hub.Detach(t.Context(), stage.player, GoneClosed)
	_, _, isMember := stage.hub.MemberOf(stage.own.MembershipCredential)
	if !isMember || stage.filmOn(stage.own.SessionID) != 7 {
		t.Fatalf("after the device went its credential names a member: %v, film %d on; want its own session kept, "+
			"film 7 on", isMember, stage.filmOn(stage.own.SessionID))
	}
	stage.hub.mutex.Lock()
	held := stage.hub.sessions[stage.own.SessionID].group
	stage.hub.mutex.Unlock()
	if held.state != GroupPaused || !held.isHeldPlaying {
		t.Errorf("the device's own session after its device went: %+v; want it held Paused, to play on", held)
	}
	stage.clock.Advance(time.Minute)
	if now := stage.groupPositionMs(stage.own.SessionID); now != heldMs {
		t.Errorf("a minute after its device went the own session is at %d ms; want it held at %d ms", now, heldMs)
	}
}
