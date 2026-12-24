// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"slices"
	"testing"
)

// admittedHere is an own session Start opened on device 7, with a guest and a cast from device 8,
// and Host here asked on device 8.
type admittedHere struct {
	ownStage
	started  Opened
	cast     CastOpened
	guestBox *inbox
	hosted   HostedHere
}

// hostHereOnThePhone opens device 7's own session, a guest in it, casts from device 8, and asks
// Host here on device 8.
func hostHereOnThePhone(t *testing.T) admittedHere {
	t.Helper()
	stage := admittedHere{ownStage: ownPlaying(t, 7), guestBox: &inbox{}}
	stage.started = startOn(t, stage.hub, stage.owner, 7)
	var err error
	if stage.cast, err = stage.hub.OpenCast(t.Context(), stage.owner, "", 8, 0); err != nil {
		t.Fatal(err)
	}
	link, err := stage.hub.AddLink(t.Context(), stage.started.SessionID, stage.owner.UserID, "a friend", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	guest, err := stage.hub.Join(t.Context(), link.Secret, "Kim", nil, Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = stage.hub.Attach(t.Context(), Inbound{Credential: guest.MembershipCredential, Role: RoleVideo},
		nil, testTuning, stage.guestBox.send); err != nil {
		t.Fatal(err)
	}
	if stage.hosted, err = stage.hub.HostHere(t.Context(), stage.started.SessionID, stage.owner.UserID, 8,
		"Phone"); err != nil {
		t.Fatal(err)
	}
	return stage
}

// Host here on another device of the host's, into their device's own session opened, admits that
// device and moves nothing (D842 §1): the opening device plays on, told nothing, its credential
// still the host's; no guest hears the host moved; and the asking device's cast comes along into the
// session, its own session suspended.
func TestOwnHostHere_AdmitsTheDeviceIntoTheOpenSessionAndMovesNothing(t *testing.T) {
	t.Parallel()
	stage := hostHereOnThePhone(t)
	opened, cast := stage.started.SessionID, stage.cast.CastID
	if len(stage.hosted.Ended) != 0 || !slices.Equal(stage.hosted.CastsMoved, []int64{cast}) {
		t.Errorf("Host here ended %+v and moved %v; want none ended and cast %d moved",
			stage.hosted.Ended, stage.hosted.CastsMoved, cast)
	}
	if stage.box.count(MessageEnded) != 0 {
		t.Errorf("the opening device's player was told %+v; want it playing on", stage.box.last(MessageEnded))
	}
	for name, credential := range map[string]string{
		"Start's": stage.started.MembershipCredential, "the phone's": stage.hosted.Credential,
	} {
		if sessionID, _, isMember := stage.hub.MemberOf(credential); !isMember || sessionID != opened {
			t.Errorf("%s credential names session %d (%v); want the opened one, %d", name, sessionID, isMember,
				opened)
		}
	}
	if stage.guestBox.count(MessageHostMoved) != 0 {
		t.Error("the guest was told the host moved; want nothing moved")
	}
	if sessionID, _ := stage.hub.CastPart(cast, stage.owner.UserID); sessionID != opened {
		t.Errorf("the phone's cast is in session %d; want the opened one, %d", sessionID, opened)
	}
	if _, err := stage.hub.OpenOwn(t.Context(), stage.owner, 8); !errors.Is(err, ErrOwnSuspended) {
		t.Errorf("the phone's own session asked for = %v; want ErrOwnSuspended", err)
	}
}

// End of the opened session sends home what Host here admitted (D842 §1, D841 §1): the phone's cast
// plays at home again, and the phone's own session is its own, no longer suspended, even once Start
// opens the first device's again.
func TestOwnHostHere_EndSendsTheAdmittedDeviceAndItsCastHome(t *testing.T) {
	t.Parallel()
	stage := hostHereOnThePhone(t)
	if err := stage.hub.End(t.Context(), stage.started.SessionID, stage.owner.UserID); err != nil {
		t.Fatal(err)
	}
	if sessionID, _ := stage.hub.CastPart(stage.cast.CastID, stage.owner.UserID); sessionID != 0 {
		t.Errorf("after End the phone's cast is a part in session %d; want it home", sessionID)
	}
	if _, err := stage.hub.OpenOwn(t.Context(), stage.owner, 8); err != nil {
		t.Errorf("the phone's own session asked for after End = %v; want it back", err)
	}
	// Start again on the opening device: the phone was sent home, so it is no part of it.
	reopened := startOn(t, stage.hub, stage.owner, 7)
	if sessionID, _ := stage.hub.CastPart(stage.cast.CastID, stage.owner.UserID); sessionID != 0 {
		t.Errorf("after Start again the phone's cast is a part in session %d (%d reopened); want it home",
			sessionID, reopened.SessionID)
	}
	if _, err := stage.hub.OpenOwn(t.Context(), stage.owner, 8); err != nil {
		t.Errorf("the phone's own session asked for after Start again = %v; want it its own", err)
	}
}
